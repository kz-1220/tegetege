import type { Order, ProductCode, StockReceipt, OrderItem, StockLocation, StockTransfer, TTLocation } from "./types";
import { EQ720, TT_LOCATIONS } from "./types";
import { prefectureOf } from "./routing";

export interface StockLevel { received: number; allocated: number; reserved: number; available: number }

const RESERVING = new Set(["要確認", "入金待ち", "入金確認済", "出荷待ち"]);
/** 場所の指定。"TT" は福岡＋大阪の合計（TTの倉庫全体） */
export type LocationScope = StockLocation | "TT";

export const locOf = (r: StockReceipt): StockLocation => r.location ?? "大阪";
/** TT直送の注文の出荷元。未設定の古い注文は大阪 */
export const shipFromOf = (o: Pick<Order, "shipFrom">): TTLocation => o.shipFrom ?? "大阪";
const inScope = (l: StockLocation, scope: LocationScope) => (scope === "TT" ? (TT_LOCATIONS as StockLocation[]).includes(l) : l === scope);

/** 九州・沖縄・山口は福岡、それ以外は大阪（TT直送の出荷元の初期値。注文ごとに変更できる） */
const WEST = ["福岡県", "佐賀県", "長崎県", "熊本県", "大分県", "宮崎県", "鹿児島県", "沖縄県", "山口県"];
export function defaultShipFrom(address: string): TTLocation {
  const p = prefectureOf(address);
  return p && WEST.includes(p) ? "福岡" : "大阪";
}

/**
 * 記録の合計 − 注文の引当 = 利用可能。発送済み・納品済みの引当は出庫済みとして引き続き差し引く。
 * reserved は未出荷の引当分。注文の引当はTT直送（出荷元＝福岡・大阪）だけ。
 */
export function stockLevels(receipts: StockReceipt[], orders: Order[], scope: LocationScope = "TT"): Record<ProductCode, StockLevel> {
  const out = {} as Record<ProductCode, StockLevel>;
  for (const p of ["720", "1800"] as ProductCode[]) {
    const received = receipts.filter((r) => r.product === p && inScope(locOf(r), scope)).reduce((s, r) => s + r.quantity, 0);
    let allocated = 0, reserved = 0;
    for (const o of orders) {
      if (!o.stockReserved || o.status === "キャンセル" || !inScope(shipFromOf(o), scope)) continue;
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

/** 場所ごとの手元の本数（引当中を含む＝棚にある本数）と、移動中の本数 */
export function onHandByLocation(receipts: StockReceipt[], orders: Order[], transfers: StockTransfer[] = []) {
  const at = (l: StockLocation) => {
    const lv = stockLevels(receipts, orders, l);
    return { "720": lv["720"].available + lv["720"].reserved, "1800": lv["1800"].available + lv["1800"].reserved, levels: lv };
  };
  const inTransit = { "720": 0, "1800": 0 } as Record<ProductCode, number>;
  for (const t of transfers) if (t.status === "発送済み") for (const i of t.items) inTransit[i.product] += i.quantity;
  return { 酒造: at("酒造"), 福岡: at("福岡"), 大阪: at("大阪"), inTransit };
}

/** 瓶詰め済みの在庫の合計（720ml換算）。仕込み計画の供給に使う */
export function bottledEq720(receipts: StockReceipt[], orders: Order[], transfers: StockTransfer[] = []) {
  const h = onHandByLocation(receipts, orders, transfers);
  const eq = (x: Record<ProductCode, number>) => x["720"] * EQ720["720"] + x["1800"] * EQ720["1800"];
  return eq(h.酒造) + eq(h.福岡) + eq(h.大阪) + eq(h.inTransit);
}
