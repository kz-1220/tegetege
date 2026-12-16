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
