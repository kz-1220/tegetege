import { describe, it, expect } from "vitest";
import { monthlyCsv, monthlyRows, exportKeyOk } from "@/lib/export";
import type { Order } from "@/lib/types";

const o = (paidAt: string | null, items: Order["items"], subtotal: number, discount: number, extra: Partial<Order> = {}) =>
  ({ paidAt, items, subtotal, discount, shippingFee: 1000, tax: 999, total: subtotal - discount + 1000, status: "入金確認済", kind: "通常", ...extra } as Order);

describe("月次実績CSV", () => {
  it("入金月（日本時間）で集計し、720ml換算・税抜割引後・送料除外", () => {
    const rows = monthlyRows([
      o("2027-03-01T10:00:00+09:00", [{ product: "720", quantity: 12 }], 23760, 2376),
      o("2027-03-31T15:30:00Z", [{ product: "1800", quantity: 1 }], 3960, 0, { status: "発送済み" }), // JST 4/1
      o("2027-02-28T16:00:00Z", [{ product: "1800", quantity: 1 }, { product: "720", quantity: 6 }], 15840, 0, { status: "納品済み" }), // JST 3/1
    ]);
    expect(rows).toEqual([
      { month: "2027/03", units: 21, salesExTax: 37224, orders: 2 },
      { month: "2027/04", units: 3, salesExTax: 3960, orders: 1 },
    ]);
  });
  it("試飲・キャンセル・期限切れ・未入金は除外", () => {
    const rows = monthlyRows([
      o("2027-03-01T10:00:00+09:00", [{ product: "720", quantity: 1 }], 0, 0, { kind: "試飲", total: 0 }),
      o("2027-03-01T10:00:00+09:00", [{ product: "720", quantity: 6 }], 11880, 0, { status: "キャンセル" }),
      o("2027-03-01T10:00:00+09:00", [{ product: "720", quantity: 6 }], 11880, 0, { status: "期限切れ" }),
      o(null, [{ product: "720", quantity: 6 }], 11880, 0, { status: "入金待ち" }),
    ]);
    expect(rows).toEqual([]);
  });
  it("CSV形式（見出し・整数・カンマなし）", () => {
    expect(monthlyCsv([o("2027-03-05T10:00:00+09:00", [{ product: "720", quantity: 60 }], 118800, 11880)]))
      .toBe("month,units,sales_ex_tax,orders\n2027/03,60,106920,1\n");
    expect(monthlyCsv([])).toBe("month,units,sales_ex_tax,orders\n");
  });
  it("キーの照合", () => {
    expect(exportKeyOk("secret-key", "secret-key")).toBe(true);
    expect(exportKeyOk("secret-kez", "secret-key")).toBe(false);
    expect(exportKeyOk("short", "secret-key")).toBe(false);
    expect(exportKeyOk(null, "secret-key")).toBe(false);
    expect(exportKeyOk("", undefined)).toBe(false);
    expect(exportKeyOk("x", undefined)).toBe(false);
  });
});
