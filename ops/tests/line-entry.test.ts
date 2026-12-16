import { describe, it, expect } from "vitest";
import { MemoryStore } from "@/lib/store/memory";
import { seedData } from "@/lib/store/seed";
import { createOrderByCustomer, GREETING, handleFollow, handleText } from "@/lib/orders";
import { myToken, readMyToken } from "@/lib/regtoken";

const fresh = async (salesEnabled = false) => {
  const s = new MemoryStore(seedData());
  await s.saveSettings({ ...(await s.getSettings()), salesEnabled });
  return s;
};
const last = async (s: MemoryStore) => (await s.listOutbox(1))[0];

describe("LINEの入口（一般のお客様と事業者）", () => {
  it("友だち追加であいさつ（事業者は「事業者の方」から申し込み）", async () => {
    const s = await fresh();
    await handleFollow(s, "U-demo-new", null);
    expect((await last(s)).text).toBe(GREETING);
    expect(GREETING).toContain("事業者の方");
  });
  it("未登録の方の自由なメッセージには自動返信しない。「事業者の方」で取引登録の案内", async () => {
    const s = await fresh();
    const before = (await s.listOutbox(100)).length;
    await handleText(s, "U-demo-consumer", "どこで買えますか？", null);
    expect((await s.listOutbox(100)).length).toBe(before);
    await handleText(s, "U-demo-consumer", "事業者の方", null);
    expect((await last(s)).text).toBe("お取引登録のお願い");
  });
  it("取引承認済みの方は「注文履歴」でマイページのリンク", async () => {
    const s = await fresh();
    const c = (await s.listCustomers()).find((x) => x.approved && x.lineUserId)!;
    await handleText(s, c.lineUserId!, "注文履歴", null);
    expect((await last(s)).text).toBe("注文履歴");
  });
});

describe("マイページ", () => {
  it("リンクは30日で切れ、改ざんは通らない", () => {
    const t = myToken("U-demo-a");
    expect(readMyToken(t)).toBe("U-demo-a");
    expect(readMyToken(myToken("U-demo-a", Date.now() - 31 * 86400000))).toBeNull();
    expect(readMyToken(t.replace(/.$/, (c) => (c === "A" ? "B" : "A")))).toBeNull();
  });
  it("販売受付オフの間は注文できない。オンなら注文でき、マイページからの注文として残る", async () => {
    const off = await fresh(false);
    const c = (await off.listCustomers()).find((x) => x.approved && x.lineUserId)!;
    const p = { shopId: c.shops[0].id, items: [{ product: "720" as const, quantity: 6 }], desiredDate: null, note: "店の裏口へ" };
    await expect(createOrderByCustomer(off, c.lineUserId!, p)).rejects.toThrow("2027年4月");
    const on = await fresh(true);
    const o = await createOrderByCustomer(on, c.lineUserId!, p);
    expect(o.sourceText).toBe("（マイページから注文）");
    expect(o.adminNote).toContain("店の裏口へ");
    expect((await on.listAudit())[0].action).toBe("マイページから注文");
  });
});

describe("「事業者の方」は一度登録したら返信しない", () => {
  it("審査中・承認済みの方が押しても何も送らない", async () => {
    const s = await fresh();
    for (const c of (await s.listCustomers()).filter((x) => x.lineUserId).slice(0, 2)) {
      const before = (await s.listOutbox(100)).length;
      await handleText(s, c.lineUserId!, "事業者の方", null);
      expect((await s.listOutbox(100)).length).toBe(before);
    }
  });
});
