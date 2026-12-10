import { timingSafeEqual, createHash } from "node:crypto";
import type { Order } from "./types";
import { EQ720, PAID_STATUSES } from "./types";

/** 実績に含める注文: 入金確認済以降・試飲（0円）以外・キャンセル/期限切れ以外・入金日あり */
export const countsAsSale = (o: Order) =>
  !!o.paidAt && PAID_STATUSES.includes(o.status) && o.kind !== "試飲" && o.total > 0;

/** 入金日（日本時間）の YYYY/MM */
export function paidMonthJST(paidAt: string): string {
  const d = new Date(new Date(paidAt).getTime() + 9 * 3600_000);
  return `${d.getUTCFullYear()}/${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

export interface MonthRow { month: string; units: number; salesExTax: number; orders: number }

/**
 * 月次実績（入金月ベース）。units は720ml換算本数（容量比: 1,800ml = 2.5本、仕込み計画と同じ）を月ごとに合計して四捨五入。
 * sales_ex_tax = 商品代金（税抜）− 割引。送料・消費税は含めない。
 */
export function monthlyRows(orders: Order[]): MonthRow[] {
  const m = new Map<string, { units: number; sales: number; orders: number }>();
  for (const o of orders.filter(countsAsSale)) {
    const k = paidMonthJST(o.paidAt!);
    const r = m.get(k) ?? { units: 0, sales: 0, orders: 0 };
    r.units += o.items.reduce((a, i) => a + i.quantity * EQ720[i.product], 0);
    r.sales += o.subtotal - o.discount;
    r.orders += 1;
    m.set(k, r);
  }
  return [...m].sort(([a], [b]) => a.localeCompare(b))
    .map(([month, r]) => ({ month, units: Math.round(r.units), salesExTax: Math.round(r.sales), orders: r.orders }));
}

export function monthlyCsv(orders: Order[]): string {
  return ["month,units,sales_ex_tax,orders", ...monthlyRows(orders).map((r) => `${r.month},${r.units},${r.salesExTax},${r.orders}`)].join("\n") + "\n";
}

/** キーの定数時間比較（長さの違いも漏らさないようハッシュ同士を比較） */
export function exportKeyOk(provided: string | null, expected: string | undefined): boolean {
  if (!expected || !provided) return false;
  const h = (s: string) => createHash("sha256").update(s).digest();
  return timingSafeEqual(h(provided), h(expected));
}
