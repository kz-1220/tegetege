import type { OrderItem, ProductCode, Route, Settings } from "./types";

/** ケース換算（各商品の1ケース本数で割る）。割引・送料無料・振り分けの判定はすべてこれで数える */
export function totalCases(items: OrderItem[], s: Settings): number {
  return items.reduce((sum, i) => sum + i.quantity / s.bottlesPerCase[i.product], 0);
}

export interface PriceLine { product: ProductCode; quantity: number; unitPrice: number; amount: number }
export interface Pricing {
  lines: PriceLine[];
  subtotal: number; // 税抜・割引前
  discount: number;
  shippingFee: number;
  taxable: number; // 10%対象（税抜）
  tax: number;
  total: number;
}

/**
 * 価格計算（税抜で積み上げ、消費税は請求書1枚につき税率ごとに1回、円未満切り捨て）。
 * - 割引: ケース換算で discountMinCases 以上なら商品代金を discountRate 引き（円未満切り捨て）
 * - 送料: 1配送 freeShippingMinCases（5ケース＝30本）以上は無料（当社負担）。
 *   それ未満は実費見積り（管理者が入力した shippingQuote）。未見積りの間は 0 として商品代金だけを出す
 */
export function computePricing(items: OrderItem[], route: Route, s: Settings, shippingQuote: number | null = null): Pricing {
  const lines = items.map((i) => ({ ...i, unitPrice: s.priceByProduct[i.product], amount: i.quantity * s.priceByProduct[i.product] }));
  const subtotal = lines.reduce((a, l) => a + l.amount, 0);
  const cases = totalCases(items, s);
  const eps = 1e-9;
  const discount = cases + eps >= s.discountMinCases ? Math.floor(subtotal * s.discountRate) : 0;
  void route;
  const shippingFee = cases + eps >= s.freeShippingMinCases || !items.length ? 0 : Math.max(0, shippingQuote ?? 0);
  const taxable = subtotal - discount + shippingFee;
  const tax = Math.floor(taxable * s.taxRate + eps);
  return { lines, subtotal, discount, shippingFee, taxable, tax, total: taxable + tax };
}

export const withTax = (n: number, s: Settings) => Math.floor(n * (1 + s.taxRate) + 1e-9);
export function yen(n: number): string { return "¥" + n.toLocaleString("ja-JP"); }

/** 送料の見積りが必要か（1配送30本＝freeShippingMinCases ケース未満） */
export function needsShippingQuote(items: OrderItem[], s: Settings): boolean {
  return items.length > 0 && totalCases(items, s) + 1e-9 < s.freeShippingMinCases;
}
