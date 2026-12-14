import type { Tasting, TastingStatus } from "./types";
import type { Store } from "./store/types";
import { push } from "./line";
import { addDays, formatJa, todayJST } from "./dates";
import { notFuture, requireDate } from "./check";
import { stockLevels } from "./stock";
import { AGE_NOTICE } from "./settings";

/** 到着から何日、お客様から連絡がなければフォローを送るか */
export const FOLLOWUP_DAYS = 7;
/** 発送日から到着までの見込み日数（到着日は管理画面で修正できる） */
export const ARRIVAL_DAYS = 2;
/** フォローのLINE（文面はTTの指定どおり。変えないこと） */
export const FOLLOWUP_TEXT =
  "お世話になっております、TTの上田です。この度は試飲をお申し込みいただきありがとうございました。その後、試飲はいただけたでしょうか？お味はいかがだったでしょうか？おすすめの飲み方なども同封させていただきましたが、他に何かご質問があればいつでもお答えしますので、お気軽にLINEしてください。今後ともどうぞよろしくお願いいたします";

const now = () => new Date().toISOString();
const text = (t: string) => ({ type: "text" as const, text: t });
export const followupDue = (t: Pick<Tasting, "arrivalDate">) => (t.arrivalDate ? addDays(t.arrivalDate, FOLLOWUP_DAYS) : null);

export interface TastingInput {
  shopName: string; category: string; contactName: string; phone: string; postalCode: string; prefecture: string; address: string; note: string;
}

/** 試飲の申込を作る（LINEのフォーム・管理画面の両方）。同じLINEの方は見送り以外が1件まで */
export async function createTasting(store: Store, input: TastingInput, opts: { lineUserId: string | null; source: Tasting["source"] }): Promise<Tasting> {
  const s = await store.getSettings();
  if (opts.lineUserId && (await store.listTastings()).some((t) => t.lineUserId === opts.lineUserId && t.status !== "見送り"))
    throw new Error("すでに試飲をお申し込みいただいています。");
  const t: Tasting = {
    id: crypto.randomUUID(), lineUserId: opts.lineUserId, customerId: null, ...input,
    items: s.tastingItems.filter((i) => i.quantity > 0).length ? s.tastingItems.filter((i) => i.quantity > 0) : [{ product: "720", quantity: 1 }],
    status: "申込", source: opts.source, shipDate: null, trackingNo: "", arrivalDate: null, customerMessagedAt: null, followupSentAt: null,
    adminNote: "", createdAt: now(), updatedAt: now(),
  };
  const customer = opts.lineUserId ? await store.getCustomerByLine(opts.lineUserId) : null;
  if (customer) t.customerId = customer.id;
  await store.saveTasting(t);
  return t;
}

async function get(store: Store, id: string) {
  const t = (await store.listTastings()).find((x) => x.id === id);
  if (!t) throw new Error("試飲の申込が見つかりません");
  return t;
}
const setStatus = async (store: Store, t: Tasting, status: TastingStatus, patch: Partial<Tasting> = {}) => {
  const next = { ...t, ...patch, status, updatedAt: now() };
  await store.saveTasting(next);
  return next;
};

/** 承認（発送準備へ） */
export async function approveTasting(store: Store, id: string) {
  const t = await get(store, id);
  if (t.status !== "申込") throw new Error(`「${t.status}」の申込は承認できません`);
  return setStatus(store, t, "発送準備");
}
/** 見送り（お客様へはお知らせしない。必要なら個別に連絡） */
export async function declineTasting(store: Store, id: string, reason: string) {
  const t = await get(store, id);
  if (!["申込", "発送準備"].includes(t.status)) throw new Error(`「${t.status}」の申込は見送りにできません`);
  return setStatus(store, t, "見送り", { adminNote: [t.adminNote, reason && `見送り: ${reason}`].filter(Boolean).join("\n") });
}

/** 発送登録: TT手元在庫から出し（在庫を減らす）、お客様へLINE。到着予定日 = 発送日 + 2日（修正可） */
export async function shipTasting(store: Store, id: string, shipDate: string, trackingNo: string, arrivalDate?: string) {
  const t = await get(store, id);
  if (t.status !== "発送準備") throw new Error("承認済み（発送準備）の申込だけ発送登録できます");
  requireDate(shipDate, "発送日"); notFuture(shipDate, todayJST(), "発送日");
  const arrival = arrivalDate || addDays(shipDate, ARRIVAL_DAYS);
  requireDate(arrival, "到着日");
  if (arrival < shipDate) throw new Error("到着日は発送日以降にしてください");
  const lv = stockLevels(await store.listReceipts(), await store.listOrders());
  for (const i of t.items) {
    if (lv[i.product].available < i.quantity) throw new Error(`TT在庫が足りません（${i.product}ml 利用可能 ${lv[i.product].available}本）。TT在庫に入荷を登録してから発送してください`);
  }
  for (const i of t.items) {
    await store.addReceipt({ id: crypto.randomUUID(), product: i.product, quantity: -i.quantity, receivedOn: shipDate, note: `試飲 ${t.shopName}` });
  }
  const next = await setStatus(store, t, "発送済", { shipDate, trackingNo: trackingNo.trim(), arrivalDate: arrival });
  await push(store, t.lineUserId, [text(`${t.shopName} 様\n試飲用のTEGETEGEを${formatJa(shipDate)}に発送しました。` +
    (next.trackingNo ? `\n伝票番号: ${next.trackingNo}` : "") + `\n到着予定: ${formatJa(arrival)}\nおすすめの飲み方も同封しています。ぜひお試しください。\n${AGE_NOTICE}`)]);
  return next;
}

/** 到着日の修正（実際の到着が分かったとき）。フォロー予定日もずれる */
export async function setArrival(store: Store, id: string, arrivalDate: string) {
  const t = await get(store, id);
  if (t.status !== "発送済") throw new Error("発送済みの申込だけ到着日を変えられます");
  requireDate(arrivalDate, "到着日");
  if (t.shipDate && arrivalDate < t.shipDate) throw new Error("到着日は発送日以降にしてください");
  return setStatus(store, t, "発送済", { arrivalDate });
}

/** お客様からLINEが届いたら記録。到着日以降の連絡ならフォローは不要（「連絡あり」） */
export async function recordCustomerMessage(store: Store, lineUserId: string, at = now()) {
  const day = todayJST();
  for (const t of (await store.listTastings()).filter((x) => x.lineUserId === lineUserId && x.status === "発送済")) {
    if (t.arrivalDate && day >= t.arrivalDate) await setStatus(store, t, "連絡あり", { customerMessagedAt: at });
  }
}

/** フォローを送る（自動・手動共通） */
export async function sendFollowup(store: Store, id: string) {
  const t = await get(store, id);
  if (t.status !== "発送済") throw new Error("発送済み（連絡なし）の申込だけフォローを送れます");
  if (!t.lineUserId) throw new Error("LINE未連携の申込にはLINEを送れません（電話などで連絡してください）");
  await push(store, t.lineUserId, [text(FOLLOWUP_TEXT)]);
  return setStatus(store, t, "フォロー済", { followupSentAt: now() });
}

/** 日次ジョブ: 到着から7日たって連絡のない申込にフォローを送る */
export async function runTastingJobs(store: Store, today = todayJST()) {
  const sent: string[] = [], skipped: string[] = [];
  for (const t of await store.listTastings()) {
    const due = followupDue(t);
    if (t.status !== "発送済" || !due || today < due) continue;
    if (!t.lineUserId) { skipped.push(t.shopName); continue; }
    await sendFollowup(store, t.id);
    sent.push(t.shopName);
  }
  return { followupsSent: sent, followupsSkipped: skipped };
}

/** 取引登録したら、同じLINEの試飲申込に取引先を紐づける */
export async function linkTastingCustomer(store: Store, lineUserId: string, customerId: string) {
  for (const t of (await store.listTastings()).filter((x) => x.lineUserId === lineUserId && !x.customerId)) {
    await store.saveTasting({ ...t, customerId, updatedAt: now() });
  }
}
