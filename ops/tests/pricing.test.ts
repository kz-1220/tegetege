import { describe, it, expect } from "vitest";
import { computePricing, needsShippingQuote } from "@/lib/pricing";
import { paymentSchedule } from "@/lib/routing";
import { DEFAULT_SETTINGS as S } from "@/lib/settings";

describe("価格・割引・送料・消費税", () => {
  it("6本: 割引なし・送料は見積り前は0（商品代金のみ）、見積り後は見積り額", () => {
    expect(computePricing([{ product: "720", quantity: 6 }], "TT", S)).toMatchObject({ shippingFee: 0, taxable: 11880, total: 13068 });
    const p = computePricing([{ product: "720", quantity: 6 }], "TT", S, 1000);
    expect(p).toMatchObject({ subtotal: 11880, discount: 0, shippingFee: 1000, taxable: 12880, tax: 1288, total: 14168 });
  });
  it("12本（2ケース）は割引なし（割引は30本＝5ケース以上）、税は請求書ごとに切り捨て", () => {
    const p = computePricing([{ product: "720", quantity: 12 }], "TT", S, 1000);
    expect(p).toMatchObject({ subtotal: 23760, discount: 0, shippingFee: 1000, taxable: 24760, tax: 2476, total: 27236 });
  });
  it("割引の条件は設定で変えられる（2ケース以上の設定なら12本で10%引き）", () => {
    const p = computePricing([{ product: "720", quantity: 12 }], "TT", { ...S, discountMinCases: 2 }, 1000);
    expect(p).toMatchObject({ subtotal: 23760, discount: 2376, shippingFee: 1000, taxable: 22384, tax: 2238, total: 24622 });
  });
  it("29本は割引なし、30本で10%引き", () => {
    expect(computePricing([{ product: "720", quantity: 29 }], "TT", S).discount).toBe(0);
    expect(computePricing([{ product: "720", quantity: 30 }], "TT", S).discount).toBe(5940);
  });
  it("11本は割引なし", () => {
    expect(computePricing([{ product: "720", quantity: 11 }], "TT", S).discount).toBe(0);
  });
  it("30本（5ケース）以上で送料無料", () => {
    const p = computePricing([{ product: "720", quantity: 30 }], "KURA", S);
    expect(p).toMatchObject({ subtotal: 59400, discount: 5940, shippingFee: 0, tax: 5346, total: 58806 });
    expect(computePricing([{ product: "720", quantity: 30 }], "KURA", S, 5000).shippingFee).toBe(0); // 30本以上は見積り額があっても無料
    expect(computePricing([{ product: "720", quantity: 29 }], "KURA", S).shippingFee).toBe(0); // 未見積り
    expect(computePricing([{ product: "720", quantity: 29 }], "KURA", S, 3500).shippingFee).toBe(3500);
    expect(needsShippingQuote([{ product: "720", quantity: 29 }], S)).toBe(true);
    expect(needsShippingQuote([{ product: "720", quantity: 30 }], S)).toBe(false);
  });
  it("1,800mlはケース換算で数える（720ml 6本 + 1,800ml 6本 = 2ケース → 割引）", () => {
    const p = computePricing([{ product: "720", quantity: 6 }, { product: "1800", quantity: 6 }], "TT", { ...S, discountMinCases: 2 });
    expect(p.subtotal).toBe(11880 + 23760);
    expect(p.discount).toBe(3564);
  });
  it("消費税の端数は切り捨て（1回だけ）", () => {
    const s = { ...S, priceByProduct: { "720": 1999, "1800": 3960 } };
    const p = computePricing([{ product: "720", quantity: 1 }], "TT", s, 1000);
    expect(p.taxable).toBe(2999);
    expect(p.tax).toBe(299);
    expect(p.total).toBe(3298);
  });
});

describe("振込期限", () => {
  const T = "2026-12-08";
  it("期限 = 希望配送日の7日前", () => {
    expect(paymentSchedule("TT", T, "2026-12-25", S)).toEqual({ delivery: "2026-12-25", deadline: "2026-12-18", adjusted: false });
  });
  it("希望日が7日以内なら最短お届けを今日+7日に繰り下げ", () => {
    expect(paymentSchedule("TT", T, "2026-12-10", S)).toEqual({ delivery: "2026-12-15", deadline: "2026-12-08", adjusted: true });
  });
  it("希望日なし: ルートのリードタイムでお届け日を決める", () => {
    expect(paymentSchedule("KURA", T, null, S)).toEqual({ delivery: "2026-12-29", deadline: "2026-12-22", adjusted: false });
    expect(paymentSchedule("TT", T, null, S)).toMatchObject({ delivery: "2026-12-15", adjusted: false });
  });
});
