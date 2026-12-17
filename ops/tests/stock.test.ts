import { describe, it, expect } from "vitest";
import { stockLevels, fitsInStock } from "@/lib/stock";
import { confirmOutcome, handleText, handlePostback, sendShippingQuote } from "@/lib/orders";
import { MemoryStore } from "@/lib/store/memory";
import { seedData } from "@/lib/store/seed";
import type { Order, StockReceipt } from "@/lib/types";

const receipts: StockReceipt[] = [{ id: "r", product: "720", quantity: 30, receivedOn: "2026-12-01", note: "" }];
const ord = (q: number, status: Order["status"], reserved = true) =>
  ({ id: Math.random() + "", items: [{ product: "720", quantity: q }], status, stockReserved: reserved } as Order);

describe("在庫引当", () => {
  it("入荷 − 引当 = 利用可能、未出荷分は reserved", () => {
    const l = stockLevels(receipts, [ord(6, "入金待ち"), ord(6, "発送済み"), ord(6, "キャンセル"), ord(6, "期限切れ", false), ord(6, "承認待ち", false)]);
    expect(l["720"]).toEqual({ received: 30, allocated: 12, reserved: 6, available: 18 });
  });
  it("承認時: 在庫内ならTTは引当して入金待ち、超過なら要確認、酒造は引当なしで入金待ち", () => {
    const l = stockLevels(receipts, []);
    expect(fitsInStock([{ product: "720", quantity: 30 }], l)).toBe(true);
    expect(confirmOutcome("TT", [{ product: "720", quantity: 30 }], l)).toEqual({ status: "入金待ち", reserve: true });
    expect(confirmOutcome("TT", [{ product: "720", quantity: 31 }], l)).toEqual({ status: "要確認", reserve: false });
    expect(confirmOutcome("TT", [{ product: "1800", quantity: 1 }], l).status).toBe("要確認");
    expect(confirmOutcome("KURA", [{ product: "720", quantity: 99 }], l)).toEqual({ status: "入金待ち", reserve: false });
  });
  it("LINE注文→承認で在庫が引き当てられ、請求（振込先・期限）が返信される", async () => {
    const store = new MemoryStore(seedData("2026-12-08"));
    const before = stockLevels(await store.listReceipts(), await store.listOrders())["720"].available;
    const o = (await handleText(store, "U-sample-c1", "720を6本、来週金曜着で", null, { bypassSalesGate: true })) as Order;
    expect(o.status).toBe("承認待ち");
    expect(o.route).toBe("TT");
    await handlePostback(store, "U-sample-c1", `action=approve&order=${o.id}`, null, { bypassSalesGate: true });
    // 30本未満は送料見積り待ち → 管理者が送料を入力 → お店が承諾
    expect((await store.getOrder(o.id))?.status).toBe("送料見積り待ち");
    await sendShippingQuote(store, o.id, 1000);
    await handlePostback(store, "U-sample-c1", `action=accept_quote&order=${o.id}`, null, { bypassSalesGate: true });
    const after = await store.getOrder(o.id);
    expect(after?.status).toBe("入金待ち");
    expect(after?.stockReserved).toBe(true);
    expect(stockLevels(await store.listReceipts(), await store.listOrders())["720"].available).toBe(before - 6);
    const msg = (await store.listOutbox())[0].text;
    expect(msg).toContain("ご請求額");
    expect(msg).toContain("お振込期限");
    expect(msg).toContain(after!.payRef);
  });
  it("販売停止中は注文を作らない", async () => {
    const store = new MemoryStore(seedData("2026-12-08"));
    const n = (await store.listOrders()).length;
    await handleText(store, "U-sample-c1", "720を6本", null);
    expect((await store.listOrders()).length).toBe(n);
    expect((await store.listOutbox())[0].text).toContain("2027年4月");
  });
});
