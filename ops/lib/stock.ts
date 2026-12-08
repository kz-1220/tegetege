import type { Order, ProductCode, StockReceipt, OrderItem } from "./types";

export interface StockLevel { received: number; allocated: number; reserved: number; available: number }

const RESERVING = new Set(["要確認", "入金待ち", "入金確認済", "出荷待ち"]);
/**
 * 入荷 − 引当 = 利用可能。発送済み・納品済みの引当は出庫済みとして引き続き差し引く。
 * reserved は未出荷の引当分。
 */
export function stockLevels(receipts: StockReceipt[], orders: Order[]): Record<ProductCode, StockLevel> {
  const out = {} as Record<ProductCode, StockLevel>;
  for (const p of ["720", "1800"] as ProductCode[]) {
    const received = receipts.filter((r) => r.product === p).reduce((s, r) => s + r.quantity, 0);
    let allocated = 0, reserved = 0;
    for (const o of orders) {
      if (!o.stockReserved || o.status === "キャンセル") continue;
      const q = o.items.filter((i) => i.product === p).reduce((s, i) => s + i.quantity, 0);
      allocated += q;
      if (RESERVING.has(o.status)) reserved += q;
    }
    out[p] = { received, allocated, reserved, available: received - allocated };
  }
  return out;
}

export function fitsInStock(items: OrderItem[], levels: Record<ProductCode, StockLevel>): boolean {
  const need: Partial<Record<ProductCode, number>> = {};
  for (const i of items) need[i.product] = (need[i.product] ?? 0) + i.quantity;
  return (Object.keys(need) as ProductCode[]).every((p) => (need[p] ?? 0) <= levels[p].available);
}
