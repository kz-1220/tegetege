import { describe, it, expect, vi, afterEach } from "vitest";
import { MemoryStore } from "@/lib/store/memory";
import { seedData } from "@/lib/store/seed";
import { draftReply, sendReply, templateReply, REPLY_SIGNATURE } from "@/lib/inquiry-reply";
import type { Inquiry } from "@/lib/types";

const q: Inquiry = { id: "q1", createdAt: "2026-12-16T01:00:00Z", category: "卸・お取引のご相談", name: "山田", company: "居酒屋テスト", email: "a@example.com",
  phone: "", message: "卸をお願いします", status: "新規", spamReason: "", ipHash: "", userAgent: "", mailed: true, adminNote: "" };
const who = { actor: "テスト", role: "admin" };
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe("お問い合わせへの返信", () => {
  it("AIのキーがないときは種類に合わせたひな形（卸価格は書かない）", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    const d = await draftReply(q);
    expect(d.by).toBe("template");
    expect(d.text).toContain("居酒屋テスト");
    expect(d.text).toContain("カタログ");
    expect(d.text).not.toMatch(/円/);
  });
  it("［　］の空欄が残っていると送らない", async () => {
    vi.stubEnv("RESEND_API_KEY", "x");
    const s = new MemoryStore(seedData()); await s.saveInquiry(q);
    await expect(sendReply(s, q, templateReply(q), who)).rejects.toThrow("空欄");
  });
  it("送信：info@ から、info@ にBCC・返信先 info@、署名と引用付き。対応済みになり記録が残る", async () => {
    vi.stubEnv("RESEND_API_KEY", "x");
    const calls: { body: string }[] = [];
    vi.stubGlobal("fetch", vi.fn(async (_u: string, init: { body: string }) => { calls.push(init); return new Response("{}", { status: 200 }); }));
    const s = new MemoryStore(seedData()); await s.saveInquiry({ ...q, replyDraft: "下書き" });
    await sendReply(s, q, "山田様\nカタログをお送りします。", who);
    const sent = JSON.parse(calls[0].body);
    expect(sent.from).toContain("info@tegetege.co.jp");
    expect(sent.to).toEqual(["a@example.com"]);
    expect(sent.bcc).toEqual(["info@tegetege.co.jp"]);
    expect(sent.reply_to).toBe("info@tegetege.co.jp");
    expect(sent.text).toContain(REPLY_SIGNATURE);
    expect(sent.text).toContain("> 卸をお願いします");
    const saved = (await s.listInquiries()).find((x) => x.id === "q1")!;
    expect(saved.status).toBe("対応済み");
    expect(saved.repliedAt).toBeTruthy();
    expect(saved.replyDraft).toBe("");
    expect((await s.listAudit(10)).some((a) => a.action === "お問い合わせに返信")).toBe(true);
    await expect(sendReply(s, saved, "もう一度", who)).rejects.toThrow("すでに返信");
  });
  it("送信に失敗したら対応済みにしない（ドメイン未認証は分かる言葉で）", async () => {
    vi.stubEnv("RESEND_API_KEY", "x");
    vi.stubGlobal("fetch", vi.fn(async () => new Response('{"message":"The tegetege.co.jp domain is not verified"}', { status: 403 })));
    const s = new MemoryStore(seedData()); await s.saveInquiry(q);
    await expect(sendReply(s, q, "本文", who)).rejects.toThrow("ドメイン");
    expect((await s.listInquiries()).find((x) => x.id === "q1")!.status).toBe("新規");
  });
});
