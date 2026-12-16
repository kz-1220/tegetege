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

/** 1週間すぎても次に進んでいない申込のアラート（なければ null） */
export const ALERT_DAYS = 7;
export function tastingAlert(t: Tasting, today = todayJST()): string | null {
  const since = (d: string | null | undefined) => (d ? Math.floor((Date.parse(today + "T00:00:00Z") - Date.parse(d.slice(0, 10) + "T00:00:00Z")) / 86400000) : 0);
  if (t.status === "申込" && since(t.createdAt) >= ALERT_DAYS) return `申込から${since(t.createdAt)}日、未対応です。承認か見送りを決めてください`;
  if (t.status === "発送準備" && since(t.updatedAt) >= ALERT_DAYS) return `承認から${since(t.updatedAt)}日、まだ発送していません`;
  const due = followupDue(t);
  if (t.status === "発送済" && due && today >= due)
    return t.lineUserId ? "到着から1週間すぎましたが、フォローのLINEが送られていません。「フォローを今すぐ送る」を押してください"
      : `到着から${since(t.arrivalDate)}日。LINEがないため自動フォローは送れません。電話などで連絡し「フォロー済にする」を押してください`;
  return null;
}

/** 手動登録・日付修正の追加項目（過去の申込を後から入れる場合） */
export interface TastingDates { createdOn?: string; shipDate?: string; arrivalDate?: string; deductStock?: boolean }

/** 試飲の申込を作る（LINEのフォーム・管理画面の両方）。同じLINEの方は見送り以外が1件まで */
export async function createTasting(store: Store, input: TastingInput, opts: { lineUserId: string | null; source: Tasting["source"] } & TastingDates): Promise<Tasting> {
  const s = await store.getSettings();
  if (opts.lineUserId && (await store.listTastings()).some((t) => t.lineUserId === opts.lineUserId && t.status !== "見送り"))
    throw new Error("すでに試飲をお申し込みいただいています。");
  const t: Tasting = {
    id: crypto.randomUUID(), lineUserId: opts.lineUserId, customerId: null, ...input,
    items: s.tastingItems.filter((i) => i.quantity > 0).length ? s.tastingItems.filter((i) => i.quantity > 0) : [{ product: "720", quantity: 1 }],
    status: "申込", source: opts.source, shipDate: null, trackingNo: "", arrivalDate: null, customerMessagedAt: null, followupSentAt: null,
    adminNote: "", createdAt: now(), updatedAt: now(),
  };
  const today = todayJST();
  if (opts.createdOn) {
    requireDate(opts.createdOn, "申込日"); notFuture(opts.createdOn, today, "申込日");
    t.createdAt = t.updatedAt = `${opts.createdOn}T09:00:00+09:00`;
  }
  const customer = opts.lineUserId ? await store.getCustomerByLine(opts.lineUserId) : null;
  if (customer) t.customerId = customer.id;
  if (opts.shipDate) {
    // すでに発送済みの試飲を後から登録する場合
    requireDate(opts.shipDate, "発送日"); notFuture(opts.shipDate, today, "発送日");
    if (opts.createdOn && opts.shipDate < opts.createdOn) throw new Error("発送日は申込日以降にしてください");
    const arrival = opts.arrivalDate || addDays(opts.shipDate, ARRIVAL_DAYS);
    requireDate(arrival, "到着日");
    if (arrival < opts.shipDate) throw new Error("到着日は発送日以降にしてください");
    if (opts.deductStock) await deduct(store, t, opts.shipDate);
    Object.assign(t, { status: "発送済", shipDate: opts.shipDate, arrivalDate: arrival });
  } else if (opts.arrivalDate) throw new Error("到着日を入れる場合は発送日も入れてください");
  await store.saveTasting(t);
  return t;
}

/** TT手元在庫から試飲の本数を出庫（足りなければエラー） */
async function deduct(store: Store, t: Tasting, day: string) {
  // 大阪 → 福岡 の順に、全部を出せる倉庫から出す
  const [receipts, orders] = await Promise.all([store.listReceipts(), store.listOrders()]);
  const fits = (loc: "大阪" | "福岡") => { const lv = stockLevels(receipts, orders, loc); return t.items.every((i) => lv[i.product].available >= i.quantity); };
  const loc = fits("大阪") ? "大阪" : fits("福岡") ? "福岡" : null;
  if (!loc) throw new Error("福岡・大阪のどちらの倉庫にも試飲の本数がありません。在庫の画面で入荷を記録してから発送してください");
  for (const i of t.items) {
    await store.addReceipt({ id: crypto.randomUUID(), location: loc, product: i.product, quantity: -i.quantity, receivedOn: day, note: `試飲 ${t.shopName}` });
  }
}

/** 発送日・到着日の修正（発送済み以降） */
export async function setTastingDates(store: Store, id: string, shipDate: string, arrivalDate: string) {
  const t = await get(store, id);
  if (!t.shipDate) throw new Error("発送前の申込は、発送登録で日付を入れてください");
  requireDate(shipDate, "発送日"); notFuture(shipDate, todayJST(), "発送日");
  requireDate(arrivalDate, "到着日");
  if (arrivalDate < shipDate) throw new Error("到着日は発送日以降にしてください");
  const next = { ...t, shipDate, arrivalDate, updatedAt: now() };
  await store.saveTasting(next);
  return next;
}

/** 電話などでフォローした（LINEなしの申込など）。アラートを消す */
export async function markFollowedUp(store: Store, id: string, note: string) {
  const t = await get(store, id);
  if (t.status !== "発送済") throw new Error("発送済み（フォロー待ち）の申込だけフォロー済にできます");
  return setStatus(store, t, "フォロー済", { followupSentAt: now(), adminNote: [t.adminNote, note && `フォロー: ${note}`].filter(Boolean).join("\n") });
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
  await deduct(store, t, shipDate);
  const next = await setStatus(store, t, "発送済", { shipDate, trackingNo: trackingNo.trim(), arrivalDate: arrival });
  await push(store, t.lineUserId, [text(`${t.shopName} 様\n試飲用のTEGETEGEを${formatJa(shipDate)}に発送しました。` +
    (next.trackingNo ? `\n伝票番号: ${next.trackingNo}` : "") + `\n到着予定: ${formatJa(arrival)}\nおすすめの飲み方も同封しています。ぜひお試しください。\n${AGE_NOTICE}`)]);
  return next;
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
