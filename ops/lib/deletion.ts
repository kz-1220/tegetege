import type { Store } from "./store/types";
import { audit } from "./audit";

type Who = { actor: string; role: string };

/** 注文の削除。出荷指示も消える。削除前の内容は作業ログに丸ごと残す */
export async function deleteOrder(store: Store, id: string, who: Who) {
  const o = await store.getOrder(id);
  if (!o) throw new Error("注文が見つかりません（すでに削除されています）");
  const si = await store.getInstructionByOrder(id);
  const c = await store.getCustomer(o.customerId);
  await store.deleteOrder(id);
  await audit(store, { ...who, action: "注文の削除", summary: `${o.orderNo} ${c?.storeName ?? ""}（${o.status}・${o.total.toLocaleString()}円）を削除`, detail: { order: o, instruction: si } });
  return o;
}

/** 取引先の削除。注文がある取引先は消せない（先に注文を削除）。店舗も消える */
export async function deleteCustomer(store: Store, id: string, who: Who) {
  const c = await store.getCustomer(id);
  if (!c) throw new Error("取引先が見つかりません（すでに削除されています）");
  const n = (await store.listOrders()).filter((o) => o.customerId === id).length;
  if (n) throw new Error(`この取引先には注文が ${n} 件あります。先に注文を削除してから取引先を削除してください`);
  await store.deleteCustomer(id);
  await audit(store, { ...who, action: "取引先の削除", summary: `${c.storeName}（店舗${c.shops.length}件）を削除`, detail: { customer: c } });
  return c;
}

/** 試飲の削除（発送済みでもTT在庫の出庫記録は残る） */
export async function deleteTasting(store: Store, id: string, who: Who) {
  const t = (await store.listTastings()).find((x) => x.id === id);
  if (!t) throw new Error("試飲の申込が見つかりません（すでに削除されています）");
  await store.deleteTasting(id);
  await audit(store, { ...who, action: "試飲の削除", summary: `${t.shopName}（${t.status}）を削除`, detail: { tasting: t } });
  return t;
}
