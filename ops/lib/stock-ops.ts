import type { ProductCode, StockReceipt } from "./types";
import { EQ720, PRODUCTS } from "./types";
import type { Store } from "./store/types";
import { stockLevels } from "./stock";
import { todayJST } from "./dates";
import { audit } from "./audit";
import { consumeForBottling } from "./production-service";

type Who = { actor: string; role: string };
const label = (r: StockReceipt) => `${r.receivedOn} ${PRODUCTS[r.product]} ${r.quantity}本${r.note ? `（${r.note.split("\n")[0]}）` : ""}`;

/** 変更後のTT在庫がマイナスにならないか（引当・出荷済みの注文を含めて） */
async function assertNotNegative(store: Store, receipts: StockReceipt[]) {
  const lv = stockLevels(receipts, await store.listOrders());
  for (const p of ["720", "1800"] as ProductCode[]) {
    if (lv[p].available < 0) throw new Error(`この変更をすると ${PRODUCTS[p]} の利用可能な在庫が ${lv[p].available}本 になります（注文の引当・出荷済みより少なくなるため変更できません）`);
  }
}

/** 入荷履歴1件の修正。入荷本数を増やした分は原酒（仕込み）から払い出す */
export async function editReceipt(store: Store, id: string, patch: { product: ProductCode; quantity: number; receivedOn: string; note: string }, who: Who) {
  const all = await store.listReceipts();
  const before = all.find((r) => r.id === id);
  if (!before) throw new Error("入荷履歴が見つかりません（削除された可能性があります）");
  if (!["720", "1800"].includes(patch.product)) throw new Error("商品を選んでください");
  if (!Number.isInteger(patch.quantity) || patch.quantity === 0 || Math.abs(patch.quantity) > 100000) throw new Error("本数は 0 以外の整数（-100,000〜100,000）で入力してください");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(patch.receivedOn) || patch.receivedOn > todayJST()) throw new Error("入荷日は今日以前の日付を入れてください");
  const after: StockReceipt = { ...before, ...patch };
  await assertNotNegative(store, all.map((r) => (r.id === id ? after : r)));
  await store.updateReceipt(after);
  // 入荷（プラス）が増えた分は、瓶詰め分として原酒から払い出す。減らした分は原酒へは自動で戻さない
  const eq = (r: StockReceipt) => (r.quantity > 0 ? r.quantity * EQ720[r.product] : 0);
  const delta = eq(after) - eq(before);
  if (delta > 0) await consumeForBottling(store, delta, `入荷修正 ${label(after)}`);
  await audit(store, { ...who, action: "TT在庫の入荷履歴を修正", summary: `${label(before)} → ${label(after)}`, detail: { before, after } });
  return { after, returnedToBatch: delta < 0 ? -delta : 0 };
}

/** 入荷履歴1件の削除（内容は作業ログに残す） */
export async function deleteReceipt(store: Store, id: string, who: Who) {
  const all = await store.listReceipts();
  const r = all.find((x) => x.id === id);
  if (!r) throw new Error("入荷履歴が見つかりません（すでに削除されています）");
  await assertNotNegative(store, all.filter((x) => x.id !== id));
  await store.deleteReceipt(id);
  await audit(store, { ...who, action: "TT在庫の入荷履歴を削除", summary: `${label(r)} を削除`, detail: { receipt: r } });
  return r;
}
