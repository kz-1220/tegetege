import { describe, it, expect } from "vitest";
import { MemoryStore } from "@/lib/store/memory";
import { seedData } from "@/lib/store/seed";
import { approveTasting, createTasting, declineTasting, FOLLOWUP_TEXT, recordCustomerMessage, runTastingJobs, shipTasting } from "@/lib/tastings";
import { handleText, approveCustomer } from "@/lib/orders";
import { stockLevels } from "@/lib/stock";
import { addDays, todayJST } from "@/lib/dates";

const input = { shopName: "テスト酒場", category: "居酒屋", contactName: "担当", phone: "06-1234-5678", postalCode: "530-0001", prefecture: "大阪府", address: "大阪市北区1-1", note: "" };
const fresh = () => new MemoryStore(seedData());

describe("試飲の流れ（注文・取引登録とは別）", () => {
  it("申込 → 承認 → 発送でTT在庫が減り、到着予定は発送日+2日", async () => {
    const s = fresh();
    const before = stockLevels(await s.listReceipts(), await s.listOrders())["720"].available;
    const t = await createTasting(s, input, { lineUserId: "U-demo-a", source: "LINE" });
    await approveTasting(s, t.id);
    const shipped = await shipTasting(s, t.id, todayJST(), "");
    expect(shipped.status).toBe("発送済");
    expect(shipped.arrivalDate).toBe(addDays(todayJST(), 2));
    expect(stockLevels(await s.listReceipts(), await s.listOrders())["720"].available).toBe(before - 1);
  });
  it("同じLINEからの2回目の申込は断る（見送り後は可）", async () => {
    const s = fresh();
    const t = await createTasting(s, input, { lineUserId: "U-demo-b", source: "LINE" });
    await expect(createTasting(s, input, { lineUserId: "U-demo-b", source: "LINE" })).rejects.toThrow("すでに");
    await declineTasting(s, t.id, "");
    await expect(createTasting(s, input, { lineUserId: "U-demo-b", source: "LINE" })).resolves.toBeTruthy();
  });
  it("到着から7日たって連絡がなければフォローを送る（文面は指定どおり）。7日前は送らない", async () => {
    const s = fresh();
    const t = await createTasting(s, input, { lineUserId: "U-demo-c", source: "LINE" });
    await approveTasting(s, t.id);
    await shipTasting(s, t.id, todayJST(), "", todayJST());
    expect((await runTastingJobs(s, addDays(todayJST(), 6))).followupsSent).not.toContain("テスト酒場");
    expect((await runTastingJobs(s, addDays(todayJST(), 7))).followupsSent).toContain("テスト酒場");
    const after = (await s.listTastings()).find((x) => x.id === t.id)!;
    expect(after.status).toBe("フォロー済");
    expect((await s.listOutbox(5)).some((m) => m.to === "U-demo-c" && m.text === FOLLOWUP_TEXT)).toBe(true);
  });
  it("到着後にお客様からLINEがあれば「連絡あり」になり、フォローは送らない", async () => {
    const s = fresh();
    const t = await createTasting(s, input, { lineUserId: "U-demo-d", source: "LINE" });
    await approveTasting(s, t.id);
    await shipTasting(s, t.id, todayJST(), "", todayJST());
    await recordCustomerMessage(s, "U-demo-d");
    expect((await s.listTastings()).find((x) => x.id === t.id)!.status).toBe("連絡あり");
    expect((await runTastingJobs(s, addDays(todayJST(), 8))).followupsSent).not.toContain("テスト酒場");
  });
  it("LINEで「試飲」と送ると申込フォームが届く。取引承認では試飲は手配されない", async () => {
    const s = fresh();
    await handleText(s, "U-demo-e", "試飲したい", null);
    expect((await s.listOutbox(3))[0].text).toBe("試飲のお申し込み");
    const pending = (await s.listCustomers()).find((c) => !c.approved)!;
    const ordersBefore = (await s.listOrders()).length;
    await approveCustomer(s, pending.id);
    expect((await s.listOrders()).length).toBe(ordersBefore);
  });
});
