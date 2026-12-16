import { describe, it, expect } from "vitest";
import { MemoryStore } from "@/lib/store/memory";
import { seedData } from "@/lib/store/seed";
import { deleteCustomer, deleteOrder, deleteTasting } from "@/lib/deletion";

const who = { actor: "admin@example.com", role: "admin" };

describe("削除と作業ログ", () => {
  it("注文を削除すると出荷指示も消え、削除前の内容が作業ログに残る", async () => {
    const s = new MemoryStore(seedData());
    const si = (await s.listInstructions())[0];
    await deleteOrder(s, si.orderId, who);
    expect(await s.getOrder(si.orderId)).toBeNull();
    expect(await s.getInstructionByOrder(si.orderId)).toBeNull();
    const log = (await s.listAudit())[0];
    expect(log).toMatchObject({ actor: "admin@example.com", action: "注文の削除" });
    expect(JSON.stringify(log.detail)).toContain(si.orderId);
  });
  it("注文がある取引先は削除できない。注文がなければ削除でき、ログに残る", async () => {
    const s = new MemoryStore(seedData());
    const withOrders = (await s.listOrders())[0].customerId;
    await expect(deleteCustomer(s, withOrders, who)).rejects.toThrow("先に注文を削除");
    for (const o of (await s.listOrders()).filter((x) => x.customerId === withOrders)) await deleteOrder(s, o.id, who);
    await deleteCustomer(s, withOrders, who);
    expect(await s.getCustomer(withOrders)).toBeNull();
    expect((await s.listAudit())[0].action).toBe("取引先の削除");
  });
  it("試飲の申込を削除できる", async () => {
    const s = new MemoryStore(seedData());
    const t = (await s.listTastings())[0];
    await deleteTasting(s, t.id, who);
    expect((await s.listTastings()).find((x) => x.id === t.id)).toBeUndefined();
  });
});

describe("入荷履歴の修正・削除", () => {
  it("本数・日付・メモを修正でき、作業ログに前後の内容が残る", async () => {
    const { editReceipt } = await import("@/lib/stock-ops");
    const s = new MemoryStore(seedData());
    const r = (await s.listReceipts())[0];
    await editReceipt(s, r.id, { product: r.product, quantity: r.quantity + 6, receivedOn: r.receivedOn, note: "修正\n2行目" }, who);
    expect((await s.listReceipts()).find((x) => x.id === r.id)).toMatchObject({ quantity: r.quantity + 6, note: "修正\n2行目" });
    expect((await s.listAudit())[0].action).toBe("TT在庫の入荷履歴を修正");
  });
  it("在庫が引当・出荷済みより少なくなる修正・削除はできない。未来の日付も不可", async () => {
    const { editReceipt, deleteReceipt } = await import("@/lib/stock-ops");
    const s = new MemoryStore(seedData());
    const r = (await s.listReceipts()).find((x) => x.product === "720")!;
    await expect(editReceipt(s, r.id, { product: "720", quantity: 1, receivedOn: r.receivedOn, note: "" }, who)).rejects.toThrow("利用可能な在庫");
    await expect(deleteReceipt(s, r.id, who)).rejects.toThrow("利用可能な在庫");
    await expect(editReceipt(s, r.id, { product: "720", quantity: r.quantity, receivedOn: "2099-01-01", note: "" }, who)).rejects.toThrow("今日以前");
  });
});
