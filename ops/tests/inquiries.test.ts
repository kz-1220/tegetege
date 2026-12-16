import { describe, it, expect } from "vitest";
import { MemoryStore } from "@/lib/store/memory";
import { seedData } from "@/lib/store/seed";
import { receiveInquiry, type InquiryInput } from "@/lib/inquiries";

const base: InquiryInput = { category: "商品について", name: "山田", company: "", email: "a@example.com", phone: "", message: "TEGETEGEはどこで買えますか？",
  agree: true, website: "", elapsedMs: 20000, ip: "1.2.3.4", userAgent: "test" };
const last = async (s: MemoryStore) => (await s.listInquiries(1))[0];

describe("お問い合わせ", () => {
  it("通常のお問い合わせは「新規」で保存し、info@ 宛のメールを送る（送信記録に残る）", async () => {
    const s = new MemoryStore(seedData());
    expect(await receiveInquiry(s, base)).toEqual({ ok: true });
    expect(await last(s)).toMatchObject({ status: "新規", spamReason: "" });
    expect((await s.listOutbox(3)).some((m) => m.kind === "mail" && m.to === "info@tegetege.co.jp")).toBe(true);
  });
  it("入力不足はエラーを返す", async () => {
    const r = await receiveInquiry(new MemoryStore(seedData()), { ...base, name: "", email: "x", agree: false });
    expect(r.ok).toBe(false);
  });
  it.each([
    ["隠し項目", { website: "http://spam" }, "自動送信"],
    ["速すぎる", { elapsedMs: 1200 }, "速すぎる"],
    ["有償記事", { category: "取材・メディア掲載", message: "弊社メディアで特集記事の掲載プランのご案内です。掲載料は10万円" }, "有償記事"],
    ["営業", { message: "突然のご連絡失礼します。SEO対策と集客のご提案させてください" }, "営業"],
    ["日本語なし", { message: "Hello, we offer cheap backlinks" }, "日本語"],
  ])("迷惑・営業（%s）は「営業・迷惑」で保存し、メールは送らない", async (_n, patch, reason) => {
    const s = new MemoryStore(seedData());
    expect((await receiveInquiry(s, { ...base, ...patch })).ok).toBe(true);
    const q = await last(s);
    expect(q.status).toBe("営業・迷惑");
    expect(q.spamReason).toContain(reason);
    expect((await s.listOutbox(3)).some((m) => m.kind === "mail")).toBe(false);
  });
  it("同じ送信元から1時間に4回目以降は迷惑扱い", async () => {
    const s = new MemoryStore(seedData());
    for (let i = 0; i < 3; i++) await receiveInquiry(s, base);
    await receiveInquiry(s, base);
    // 同じミリ秒に保存されると並び順が決まらないため、件数で確かめる
    const all = await s.listInquiries();
    expect(all.filter((x) => x.spamReason.includes("複数回")).length).toBe(1);
  });
});
