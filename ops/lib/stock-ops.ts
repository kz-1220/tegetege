import type { ProductCode, StockReceipt } from "./types";
import { EQ720, PRODUCTS } from "./types";
import type { Store } from "./store/types";
import { stockLevels } from "./stock";
import { todayJST } from "./dates";
import { audit } from "./audit";
import { consumeForBottling } from "./production-service";

type Who = { actor: string; role: string };
const label = (r: StockReceipt) => `${r.receivedOn} ${r.location ?? "大阪"} ${PRODUCTS[r.product]} ${r.quantity}本${r.note ? `（${r.note.split("\n")[0]}）` : ""}`;

/** 変更後のTT在庫がマイナスにならないか（引当・出荷済みの注文を含めて） */
async function assertNotNegative(store: Store, receipts: StockReceipt[]) {
  const orders = await store.listOrders();
  for (const loc of STOCK_LOCATIONS) {
    const lv = stockLevels(receipts, orders, loc);
    for (const p of ["720", "1800"] as ProductCode[]) {
      if (lv[p].available < 0) throw new Error(`この変更をすると${loc}の ${PRODUCTS[p]} の在庫が ${lv[p].available}本 になります（注文の引当・出荷済みより少なくなるため変更できません）`);
    }
  }
}

/** 入荷履歴1件の修正。入荷本数を増やした分は原酒（仕込み）から払い出す */
export async function editReceipt(store: Store, id: string, patch: { product: ProductCode; quantity: number; receivedOn: string; note: string; location?: StockLocation }, who: Who) {
  const all = await store.listReceipts();
  const before = all.find((r) => r.id === id);
  if (!before) throw new Error("入荷履歴が見つかりません（削除された可能性があります）");
  if (!["720", "1800"].includes(patch.product)) throw new Error("商品を選んでください");
  if (!Number.isInteger(patch.quantity) || patch.quantity === 0 || Math.abs(patch.quantity) > 100000) throw new Error("本数は 0 以外の整数（-100,000〜100,000）で入力してください");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(patch.receivedOn) || patch.receivedOn > todayJST()) throw new Error("入荷日は今日以前の日付を入れてください");
  if (before.transferId) throw new Error("移動で作られた記録は直接直せません。移動の記録を確認してください");
  if (patch.location && !STOCK_LOCATIONS.includes(patch.location)) throw new Error("場所を選んでください");
  const after: StockReceipt = { ...before, ...patch, location: patch.location ?? locOf(before) };
  await assertNotNegative(store, all.map((r) => (r.id === id ? after : r)));
  await store.updateReceipt(after);
  // 入荷（プラス）が増えた分は、瓶詰め分として原酒から払い出す。減らした分は原酒へは自動で戻さない
  const eq = (r: StockReceipt) => (r.quantity > 0 ? r.quantity * EQ720[r.product] : 0);
  const delta = eq(after) - eq(before);
  if (delta > 0) await consumeForBottling(store, delta, `入荷修正 ${label(after)}`);
  await audit(store, { ...who, action: "在庫の記録を修正", summary: `${label(before)} → ${label(after)}`, detail: { before, after } });
  return { after, returnedToBatch: delta < 0 ? -delta : 0 };
}

/** 入荷履歴1件の削除（内容は作業ログに残す） */
export async function deleteReceipt(store: Store, id: string, who: Who) {
  const all = await store.listReceipts();
  const r = all.find((x) => x.id === id);
  if (!r) throw new Error("入荷履歴が見つかりません（すでに削除されています）");
  if (r.transferId) throw new Error("移動で作られた記録は削除できません");
  await assertNotNegative(store, all.filter((x) => x.id !== id));
  await store.deleteReceipt(id);
  await audit(store, { ...who, action: "在庫の記録を削除", summary: `${label(r)} を削除`, detail: { receipt: r } });
  return r;
}

// ---- 場所別の在庫（酒造・福岡・大阪）と移動 ----
import type { OrderItem, StockLocation, StockTransfer } from "./types";
import { STOCK_LOCATIONS } from "./types";
import { locOf } from "./stock";

const itemsLabel = (items: OrderItem[]) => items.filter((i) => i.quantity > 0).map((i) => `${PRODUCTS[i.product]} ${i.quantity}本`).join("・");
const cleanItems = (items: OrderItem[]) => {
  const out = items.filter((i) => (i.product === "720" || i.product === "1800") && Number.isInteger(i.quantity) && i.quantity > 0);
  if (!out.length) throw new Error("本数を入れてください");
  if (out.some((i) => i.quantity > 100000)) throw new Error("本数は 100,000 本までです");
  return out;
};
const checkDay = (d: string, what: string, allowFuture = false) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) throw new Error(`${what}を入れてください`);
  if (!allowFuture && d > todayJST()) throw new Error(`${what}は今日以前の日付を入れてください`);
};

/** その場所から出せる本数があるか（注文の引当分は使えない） */
async function assertAvailable(store: Store, loc: StockLocation, items: OrderItem[]) {
  const lv = stockLevels(await store.listReceipts(), await store.listOrders(), loc);
  for (const i of items) if (lv[i.product].available < i.quantity) throw new Error(`${loc}の ${PRODUCTS[i.product]} が足りません（出せる在庫 ${lv[i.product].available}本）`);
}

/**
 * 酒造から瓶を出す（直送の出荷・倉庫への移動）。瓶詰め済みの在庫から先に使い、
 * 足りない分はその場で瓶詰めしたもの＝原酒から払い出す。
 */
export async function takeFromKura(store: Store, items: OrderItem[], label: string, day: string, transferId: string | null = null) {
  const lv = stockLevels(await store.listReceipts(), await store.listOrders(), "酒造");
  let fromRaw = 0;
  for (const i of items) {
    const take = Math.max(0, Math.min(lv[i.product].available, i.quantity));
    if (take) await store.addReceipt({ id: crypto.randomUUID(), location: "酒造", transferId, product: i.product, quantity: -take, receivedOn: day, note: label });
    fromRaw += (i.quantity - take) * EQ720[i.product];
  }
  if (fromRaw > 0) await consumeForBottling(store, fromRaw, label);
}

/**
 * 在庫の記録（画面の「記録する」）。
 * - 酒造でプラス：瓶詰め（原酒から払い出す）
 * - 福岡・大阪でプラス：酒造から届いた入荷（酒造の瓶詰め在庫 → 足りなければ原酒から）
 * - 「棚卸しの調整」またはマイナス：その場所の本数だけを直す
 */
export async function recordStock(store: Store, p: { location: StockLocation; product: ProductCode; quantity: number; day: string; note: string; adjust: boolean }, who: Who) {
  if (!STOCK_LOCATIONS.includes(p.location)) throw new Error("場所を選んでください");
  if (!["720", "1800"].includes(p.product)) throw new Error("商品を選んでください");
  if (!Number.isInteger(p.quantity) || p.quantity === 0 || Math.abs(p.quantity) > 100000) throw new Error("本数は 0 以外の整数（-100,000〜100,000）で入力してください");
  checkDay(p.day, "日付");
  const adjust = p.adjust || p.quantity < 0;
  if (p.quantity < 0) await assertAvailable(store, p.location, [{ product: p.product, quantity: -p.quantity }]);
  const kind = adjust ? "棚卸しの調整" : p.location === "酒造" ? "瓶詰め" : "入荷（酒造から）";
  const note = p.note || kind;
  if (!adjust && p.location !== "酒造") await takeFromKura(store, [{ product: p.product, quantity: p.quantity }], `${p.location}へ入荷 ${note}`, p.day);
  await store.addReceipt({ id: crypto.randomUUID(), location: p.location, product: p.product, quantity: p.quantity, receivedOn: p.day, note: adjust && !p.note ? "棚卸しの調整" : note });
  if (!adjust && p.location === "酒造") await consumeForBottling(store, p.quantity * EQ720[p.product], `瓶詰め ${note}`);
  await audit(store, { ...who, action: `在庫の記録（${kind}）`, summary: `${p.location} ${PRODUCTS[p.product]} ${p.quantity > 0 ? "+" : ""}${p.quantity}本（${p.day}）`, detail: p });
  return kind;
}

/** 移動の予定を登録 */
export async function createTransfer(store: Store, t: { from: StockLocation; to: StockLocation; items: OrderItem[]; plannedDate: string; arrivalDate: string | null; note: string }, who: Who) {
  if (!STOCK_LOCATIONS.includes(t.from) || !STOCK_LOCATIONS.includes(t.to)) throw new Error("移動元・移動先を選んでください");
  if (t.from === t.to) throw new Error("移動元と移動先が同じです");
  if (t.to === "酒造") throw new Error("酒造への移動（戻し）は登録できません。棚卸しの調整で直してください");
  const items = cleanItems(t.items);
  checkDay(t.plannedDate, "発送予定日", true);
  if (t.arrivalDate) { checkDay(t.arrivalDate, "到着予定日", true); if (t.arrivalDate < t.plannedDate) throw new Error("到着予定日は発送予定日以降にしてください"); }
  const rec: StockTransfer = { id: crypto.randomUUID(), from: t.from, to: t.to, items, plannedDate: t.plannedDate, arrivalDate: t.arrivalDate, status: "予定", shippedOn: null, arrivedOn: null, note: t.note, createdAt: new Date().toISOString() };
  await store.saveTransfer(rec);
  await audit(store, { ...who, action: "在庫の移動を予定", summary: `${t.from}→${t.to} ${itemsLabel(items)}（発送予定 ${t.plannedDate}）`, detail: rec });
  return rec;
}

const findTransfer = async (store: Store, id: string) => {
  const t = (await store.listTransfers()).find((x) => x.id === id);
  if (!t) throw new Error("移動の記録が見つかりません");
  return t;
};

/** 発送：移動元から本数を減らす（酒造からなら瓶詰め在庫→原酒の順） */
export async function shipTransfer(store: Store, id: string, day: string, who: Who) {
  const t = await findTransfer(store, id);
  if (t.status !== "予定") throw new Error(`この移動はすでに「${t.status}」です`);
  checkDay(day, "発送日");
  const label = `移動 ${t.from}→${t.to}`;
  if (t.from === "酒造") await takeFromKura(store, t.items, label, day, t.id);
  else {
    await assertAvailable(store, t.from, t.items);
    for (const i of t.items) await store.addReceipt({ id: crypto.randomUUID(), location: t.from, transferId: t.id, product: i.product, quantity: -i.quantity, receivedOn: day, note: label });
  }
  await store.saveTransfer({ ...t, status: "発送済み", shippedOn: day });
  await audit(store, { ...who, action: "在庫の移動を発送", summary: `${label} ${itemsLabel(t.items)}（${day}）`, detail: { transferId: t.id } });
}

/** 到着：移動先に本数を足す */
export async function arriveTransfer(store: Store, id: string, day: string, who: Who) {
  const t = await findTransfer(store, id);
  if (t.status !== "発送済み") throw new Error(t.status === "予定" ? "先に「発送済み」にしてください" : `この移動はすでに「${t.status}」です`);
  checkDay(day, "到着日");
  if (t.shippedOn && day < t.shippedOn) throw new Error("到着日は発送日以降にしてください");
  for (const i of t.items) await store.addReceipt({ id: crypto.randomUUID(), location: t.to, transferId: t.id, product: i.product, quantity: i.quantity, receivedOn: day, note: `移動 ${t.from}→${t.to}` });
  await store.saveTransfer({ ...t, status: "到着", arrivedOn: day });
  await audit(store, { ...who, action: "在庫の移動が到着", summary: `${t.from}→${t.to} ${itemsLabel(t.items)}（${day}）`, detail: { transferId: t.id } });
}

/** 予定の取り消し（発送前のみ） */
export async function cancelTransfer(store: Store, id: string, who: Who) {
  const t = await findTransfer(store, id);
  if (t.status !== "予定") throw new Error("発送前の予定だけ取り消せます");
  await store.saveTransfer({ ...t, status: "キャンセル" });
  await audit(store, { ...who, action: "在庫の移動を取り消し", summary: `${t.from}→${t.to} ${itemsLabel(t.items)}`, detail: t });
}

/** 棚卸し：その場所の「正しい本数」を入れると、今の本数との差を調整として記録する（原酒は動かない） */
export async function setCount(store: Store, p: { location: StockLocation; product: ProductCode; count: number; day: string; note: string }, who: Who) {
  if (!STOCK_LOCATIONS.includes(p.location)) throw new Error("場所を選んでください");
  if (!["720", "1800"].includes(p.product)) throw new Error("商品を選んでください");
  if (!Number.isInteger(p.count) || p.count < 0 || p.count > 1000000) throw new Error("本数は 0 以上の整数で入れてください");
  checkDay(p.day, "日付");
  const lv = stockLevels(await store.listReceipts(), await store.listOrders(), p.location)[p.product];
  const now = lv.available + lv.reserved;
  if (p.count < lv.reserved) throw new Error(`${p.location}には発送前の注文の引当が ${lv.reserved}本 あるため、それより少なくはできません`);
  const delta = p.count - now;
  if (delta === 0) throw new Error(`${p.location}の ${PRODUCTS[p.product]} はすでに ${now}本 です`);
  await store.addReceipt({ id: crypto.randomUUID(), location: p.location, product: p.product, quantity: delta, receivedOn: p.day, note: `棚卸し ${now}本→${p.count}本${p.note ? `（${p.note}）` : ""}` });
  await audit(store, { ...who, action: "在庫の記録（棚卸し）", summary: `${p.location} ${PRODUCTS[p.product]} ${now}本→${p.count}本（${p.day}）`, detail: p });
  return { before: now, after: p.count };
}
