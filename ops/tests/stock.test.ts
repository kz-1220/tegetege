import { describe, it, expect } from "vitest";
import { stockLevels, fitsInStock } from "@/lib/stock";
import { confirmOutcome, handleText, handlePostback } from "@/lib/orders";
import { MemoryStore } from "@/lib/store/memory";
import { seedData } from "@/lib/store/seed";
import type { Order, StockReceipt } from "@/lib/types";

const receipts: StockReceipt[] = [{ id: "r", product: "720", quantity: 30, receivedOn: "2026-12-01", note: "" }];
const ord = (q: number, status: Order["status"], reserved = true) =>
  ({ id: Math.random() + "", items: [{ product: "720", quantity: q }], status, stockReserved: reserved } as Order);

describe("在庫引当", () => {
  it("入荷 − 引当 = 利用可能、未出荷分は reserved", () => {
    const l = stockLevels(receipts, [ord(6, "確定"), ord(6, "発送済み"), ord(6, "キャンセル"), ord(6, "承認待ち", false)]);
    expect(l["720"]).toEqual({ received: 30, allocated: 12, reserved: 6, available: 18 });
  });
  it("在庫内なら確定・引当、超過なら要確認、酒造は出荷待ち", () => {
    const l = stockLevels(receipts, []);
    expect(fitsInStock([{ product: "720", quantity: 30 }], l)).toBe(true);
    expect(confirmOutcome("TT", [{ product: "720", quantity: 30 }], l)).toEqual({ status: "確定", reserve: true });
    expect(confirmOutcome("TT", [{ product: "720", quantity: 31 }], l)).toEqual({ status: "要確認", reserve: false });
    expect(confirmOutcome("TT", [{ product: "1800", quantity: 1 }], l).status).toBe("要確認");
    expect(confirmOutcome("KURA", [{ product: "720", quantity: 99 }], l)).toEqual({ status: "出荷待ち", reserve: false });
  });
  it("LINE注文→承認で在庫が引き当てられる（デモストア）", async () => {
    const store = new MemoryStore(seedData("2026-12-08"));
    const before = stockLevels(await store.listReceipts(), await store.listOrders())["720"].available;
    const o = (await handleText(store, "U-sample-c1", "720を6本", null, { bypassSalesGate: true })) as Order;
    expect(o.status).toBe("承認待ち");
    expect(o.route).toBe("TT");
    await handlePostback(store, "U-sample-c1", `action=approve&order=${o.id}`, null, { bypassSalesGate: true });
    const after = await store.getOrder(o.id);
    expect(after?.status).toBe("確定");
    expect(stockLevels(await store.listReceipts(), await store.listOrders())["720"].available).toBe(before - 6);
  });
  it("販売停止中は注文を作らない", async () => {
    const store = new MemoryStore(seedData("2026-12-08"));
    const n = (await store.listOrders()).length;
    await handleText(store, "U-sample-c1", "720を6本", null);
    expect((await store.listOrders()).length).toBe(n);
    expect((await store.listOutbox())[0].text).toContain("2027年3月");
  });
});
