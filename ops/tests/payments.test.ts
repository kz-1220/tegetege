import { describe, it, expect } from "vitest";
import { matchPayment, normalizeKana, type IncomingPayment } from "@/lib/payments/matching";
import { parseBankCsv } from "@/lib/payments/csv";
import { applyIncoming, runPaymentJobs } from "@/lib/payments/service";
import { handleText, handlePostback, kuraVisibleInstructions } from "@/lib/orders";
import { MemoryStore } from "@/lib/store/memory";
import { seedData } from "@/lib/store/seed";
import type { Customer, Order } from "@/lib/types";

const cust = (id: string, kanaName: string, virtualAccount: string | null = null) => ({ id, kanaName, virtualAccount } as Customer);
const order = (id: string, customerId: string, total: number, payRef: string, createdAt: string, extra: Partial<Order> = {}) =>
  ({ id, customerId, total, payRef, createdAt, paidAmount: 0, paidAt: null, status: "入金待ち", orderNo: id, ...extra } as Order);
const pay = (amount: number, payerName: string, virtualAccount: string | null = null): IncomingPayment =>
  ({ provider: "csv", externalId: null, date: "2026-12-08", amount, payerName, virtualAccount });

const customers = [cust("a", "タナカショクドウ"), cust("b", "スズキヤ", "3001002")];
const orders = [
  order("o1", "a", 14168, "1023", "2026-12-01"),
  order("o2", "a", 24622, "1024", "2026-12-02"),
  order("o3", "b", 10000, "1030", "2026-12-01"),
  order("o4", "b", 20000, "1031", "2026-12-03"),
];

describe("入金照合", () => {
  it("カナ正規化（半角・小書き・空白）", () => {
    expect(normalizeKana("ﾀﾅｶ ｼｮｸﾄﾞｳ")).toBe("タナカシヨクドウ");
    expect(normalizeKana("タナカショクドウ")).toBe(normalizeKana("ﾀﾅｶｼｮｸﾄﾞｳ"));
  });
  it("照合番号 + 名義 + 金額一致で消込", () => {
    expect(matchPayment(pay(14168, "1023 ﾀﾅｶｼｮｸﾄﾞｳ"), orders, customers)).toMatchObject({ kind: "matched", orderIds: ["o1"] });
  });
  it("照合番号なしでも名義一致・同額が1件なら消込", () => {
    expect(matchPayment(pay(24622, "タナカショクドウ"), orders, customers)).toMatchObject({ kind: "matched", orderIds: ["o2"] });
  });
  it("名義不一致は要確認", () => {
    expect(matchPayment(pay(14168, "1023 ヤマダ"), orders, customers)).toMatchObject({ kind: "review" });
  });
  it("一部入金・過入金は要確認", () => {
    expect(matchPayment(pay(10000, "1023 タナカショクドウ"), orders, customers)).toMatchObject({ kind: "review", reason: "一部入金" });
    expect(matchPayment(pay(20000, "1023 タナカショクドウ"), orders, customers)).toMatchObject({ kind: "review", reason: "過入金" });
  });
  it("バーチャル口座: 古い未入金から順に、合計一致分を消込", () => {
    expect(matchPayment(pay(10000, "スズキヤ", "3001002"), orders, customers)).toMatchObject({ kind: "matched", orderIds: ["o3"] });
    expect(matchPayment(pay(30000, "スズキヤ", "3001002"), orders, customers)).toMatchObject({ kind: "matched", orderIds: ["o3", "o4"] });
    expect(matchPayment(pay(5000, "スズキヤ", "3001002"), orders, customers)).toMatchObject({ kind: "review", reason: "一部入金" });
    expect(matchPayment(pay(40000, "スズキヤ", "3001002"), orders, customers)).toMatchObject({ kind: "review", reason: "過入金" });
    expect(matchPayment(pay(10000, "?", "9999999"), orders, customers)).toMatchObject({ kind: "review" });
  });
  it("入金済みの照合番号は二重入金として要確認", () => {
    const paid = orders.map((o) => (o.id === "o1" ? { ...o, paidAt: "x", status: "入金確認済" as const } : o));
    expect(matchPayment(pay(14168, "1023 タナカショクドウ"), paid, customers)).toMatchObject({ kind: "review" });
  });
  it("CSV（見出し推定・出金行除外・全角数字）", () => {
    const rows = parseBankCsv("取引日,入金額,出金額,振込依頼人名\n2026/12/08,\"14,168\",,1023 ﾀﾅｶｼｮｸﾄﾞｳ\n2026/12/08,,330,手数料\n");
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ date: "2026-12-08", amount: 14168, payerName: "1023 ﾀﾅｶｼｮｸﾄﾞｳ" });
  });
});

describe("出荷の解放・日次ジョブ", () => {
  it("酒造の出荷指示は入金確認まで酒造ポータルに出ない", async () => {
    const store = new MemoryStore(seedData("2026-12-08"));
    const o = (await handleText(store, "U-sample-c4", "720を5ケース、来週金曜着で", null, { bypassSalesGate: true })) as Order;
    expect(o.route).toBe("KURA");
    await handlePostback(store, "U-sample-c4", `action=approve&order=${o.id}`, null, { bypassSalesGate: true });
    const billed = (await store.getOrder(o.id))!;
    expect(billed.status).toBe("入金待ち");
    expect((await kuraVisibleInstructions(store)).some((i) => i.orderId === o.id)).toBe(false);
    const [tx] = await applyIncoming(store, [pay(billed.total, `${billed.payRef} ｷﾖｳﾉｻｶﾊﾞﾕﾙﾘ`)]);
    expect(tx.status).toBe("照合済み");
    expect((await store.getOrder(o.id))!.status).toBe("入金確認済");
    expect((await kuraVisibleInstructions(store)).some((i) => i.orderId === o.id)).toBe(true);
  });
  it("同じ明細は二重に取り込まない", async () => {
    const store = new MemoryStore(seedData("2026-12-08"));
    const p = { ...pay(12345, "ヤマダ"), externalId: "row-1" };
    await applyIncoming(store, [p]);
    await applyIncoming(store, [p]);
    expect((await store.listTransactions())).toHaveLength(1);
  });
  it("期限2日前にリマインド、期限後は期限切れ・引当解除・管理者通知", async () => {
    const store = new MemoryStore(seedData("2026-12-08"));
    const target = (await store.listOrders()).find((o) => o.status === "入金待ち" && o.route === "TT")!;
    expect(target.stockReserved).toBe(true);
    const dl = target.paymentDeadline!;
    const minus = (d: string, n: number) => { const x = new Date(d + "T00:00:00Z"); x.setUTCDate(x.getUTCDate() - n); return x.toISOString().slice(0, 10); };
    expect((await runPaymentJobs(store, minus(dl, 3))).reminded).not.toContain(target.orderNo);
    expect((await runPaymentJobs(store, minus(dl, 2))).reminded).toContain(target.orderNo);
    expect((await runPaymentJobs(store, minus(dl, 1))).reminded).not.toContain(target.orderNo); // 1回だけ
    expect((await runPaymentJobs(store, dl)).expired).not.toContain(target.orderNo);
    const r = await runPaymentJobs(store, minus(dl, -1));
    expect(r.expired).toContain(target.orderNo);
    const after = (await store.getOrder(target.id))!;
    expect(after.status).toBe("期限切れ");
    expect(after.stockReserved).toBe(false);
    expect((await store.listOutbox()).some((m) => m.kind === "admin" && m.text.includes(target.orderNo))).toBe(true);
  });
});
