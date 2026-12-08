import type { OrderItem, Route, Settings } from "./types";

export function totalCases(items: OrderItem[], s: Settings): number {
  return items.reduce((sum, i) => sum + i.quantity / s.bottlesPerCase[i.product], 0);
}
export function subtotalOf(items: OrderItem[], s: Settings): number {
  return items.reduce((sum, i) => sum + i.quantity * s.priceByProduct[i.product], 0);
}
export function shippingFeeOf(items: OrderItem[], route: Route, s: Settings): number {
  if (subtotalOf(items, s) >= s.freeShippingThreshold) return 0;
  if (route === "TT") return s.ttShippingFee;
  return Math.ceil(totalCases(items, s)) * s.kuraShippingFeePerCase;
}
export function yen(n: number): string { return "¥" + n.toLocaleString("ja-JP"); }
