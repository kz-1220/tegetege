import { describe, it, expect } from "vitest";
import { MemoryStore } from "@/lib/store/memory";
import { seedData } from "@/lib/store/seed";
import { markShipped, updateOrderDetails } from "@/lib/orders";
import { setBatchStatus } from "@/lib/production-service";
import { extendDeadline } from "@/lib/payments/service";
import { settingsErrors } from "@/lib/settings-check";
import { DEFAULT_SETTINGS } from "@/lib/settings";
import { syncLegacy } from "@/lib/shops";
import { todayJST, addDays } from "@/lib/dates";

const store = () => new MemoryStore(seedData());

describe("サーバー側の入力チェック", () => {
  it("入金済みの注文は数量を変えられない（希望日・メモは可）", async () => {
    const s = store();
    const o = (await s.listOrders()).find((x) => x.paidAt && x.kind === "通常")!;
    await expect(updateOrderDetails(s, o.id, [{ product: "720", quantity: o.items[0].quantity + 6 }], null, "")).rejects.toThrow("入金済み");
    await expect(updateOrderDetails(s, o.id, o.items, o.desiredDate, "メモ")).resolves.toBeTruthy();
  });
  it("発送登録: 伝票番号が空白だけ・未来日はエラー", async () => {
    const s = store();
    const o = (await s.listOrders()).find((x) => x.paidAt && ["入金確認済", "出荷待ち"].includes(x.status))!;
    await expect(markShipped(s, o.id, todayJST(), "   ")).rejects.toThrow("伝票番号");
    await expect(markShipped(s, o.id, addDays(todayJST(), 3), "123")).rejects.toThrow("未来");
  });
  it("振込期限の延長に過去日は入れられない", async () => {
    const s = store();
    const o = (await s.listOrders()).find((x) => !x.paidAt && ["入金待ち", "期限切れ"].includes(x.status))!;
    await expect(extendDeadline(s, o.id, "2020-01-01")).rejects.toThrow("過去");
  });
  it("仕込みの状態は後戻りできない", async () => {
    const s = store();
    const b = (await s.listBatches()).find((x) => x.status === "完成・保管中")!;
    await expect(setBatchStatus(s, b.id, "仕込み中")).rejects.toThrow("戻せません");
  });
  it("設定: 単価0・割引150%・発行事業者名なしはエラー、初期値はOK", () => {
    expect(settingsErrors(DEFAULT_SETTINGS)).toEqual([]);
    const e = settingsErrors({ ...DEFAULT_SETTINGS, priceByProduct: { "720": 0, "1800": 3960 }, discountRate: 1.5, issuerName: "" });
    expect(e.join()).toMatch(/720mlの単価.*割引率.*発行事業者名/);
  });
  it("担当者電話は店舗電話で上書きされない", () => {
    const c = syncLegacy({ ...seedData().customers[0], phone: "090-1111-2222" });
    expect(c.phone).toBe("090-1111-2222");
  });
});
