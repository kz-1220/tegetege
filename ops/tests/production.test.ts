import { describe, it, expect } from "vitest";
import { planProduction, consumeBatches, takeBackWarnings, addMonthsDate } from "@/lib/production";
import { DEFAULT_SETTINGS, DEMO_PRODUCTION_SETTINGS } from "@/lib/settings";
const S = { ...DEFAULT_SETTINGS, ...DEMO_PRODUCTION_SETTINGS };
import type { Batch, Customer, Order } from "@/lib/types";

const T = "2026-12-08";
const batch = (id: string, status: Batch["status"], remaining: number, takeBackDeadline: string | null, expectedCompletion = "2026-01-01", bottles = 1000): Batch =>
  ({ id, batchNo: id, plannedDate: "2026-01-01", expectedCompletion, bottles, status, completedOn: null, takeBackDeadline, remaining, orderIssuedAt: null, kuraAcceptedAt: null, note: "" });
const order = (q: number, month: string, status: Order["status"] = "入金待ち", product: "720" | "1800" = "720") =>
  ({ status, estimatedDate: `${month}-15`, items: [{ product, quantity: q }] } as Order);
const cust = (monthlyVolume: number, approved = true) => ({ approved, monthlyVolume } as Customer);

describe("需給計算と仕込み推奨", () => {
  it("確定需要＋見込み需要（実現率）と月末残", () => {
    const rows = planProduction({
      today: T, settings: S, ttOnHand: 100,
      orders: [order(60, "2026-12"), order(6, "2027-01", "入金確認済", "1800"), order(99, "2026-12", "キャンセル")],
      customers: [cust(100), cust(40), cust(500, false)],
      batches: [batch("b1", "完成・保管中", 1000, "2027-06-01")],
    });
    expect(rows).toHaveLength(6);
    expect(rows[0]).toMatchObject({ month: "2026-12", confirmed: 60, expected: 70, demand: 130, opening: 1100, closing: 970, shortfall: 0, recommendation: null });
    expect(rows[1]).toMatchObject({ month: "2027-01", confirmed: 15, demand: 85, opening: 970, closing: 885 });
  });
  it("不足月に最小ロット以上を推奨し、開始はリードタイム前。推奨分は以後の供給に含める", () => {
    const rows = planProduction({
      today: T, settings: S, ttOnHand: 0, orders: [],
      customers: [cust(400)], // 見込み 200/月
      batches: [batch("b1", "完成・保管中", 700, "2027-12-01")],
    });
    // 700 → 12月 500, 1月 300, 2月 100（安全在庫120未満）
    expect(rows[2]).toMatchObject({ month: "2027-02", closing: 100, shortfall: 20 });
    expect(rows[2].recommendation).toEqual({ bottles: 1000, startBy: "2026-11-01", urgent: true });
    expect(rows.filter((r) => r.recommendation)).toHaveLength(1); // 1000本で残り期間を賄える
    expect(rows[3].opening).toBe(1100);
  });
  it("リードタイムに間に合う不足は開始月を返す・不足量が最小ロットを超えればその量", () => {
    const rows = planProduction({
      today: T, settings: { ...S, minBatchBottles: 100, safetyStock: 0 }, ttOnHand: 0, orders: [order(2500, "2027-05")],
      customers: [], batches: [batch("b1", "完成・保管中", 1000, "2027-12-01")],
    });
    const r = rows.find((x) => x.month === "2027-05")!;
    expect(r.shortfall).toBe(1500);
    expect(r.recommendation).toEqual({ bottles: 1500, startBy: "2027-02-01", urgent: false });
  });
  it("安全在庫 = 確定需要 × 安全在庫率（本番の初期値は20%・他の前提は0）", () => {
    const rows = planProduction({
      today: T, settings: DEFAULT_SETTINGS, ttOnHand: 0, orders: [order(500, "2027-05")],
      customers: [], batches: [batch("b1", "完成・保管中", 500, "2027-12-01")],
    });
    const r = rows.find((x) => x.month === "2027-05")!;
    expect(r).toMatchObject({ demand: 500, closing: 0, safety: 100, shortfall: 100 });
    expect(r.recommendation?.bottles).toBe(100);
    expect(rows.filter((x) => x.month !== "2027-05").every((x) => x.shortfall === 0 && x.expected === 0)).toBe(true);
  });
  it("仕込み中のバッチは完成予定月に供給される", () => {
    const rows = planProduction({
      today: T, settings: S, ttOnHand: 0, orders: [], customers: [],
      batches: [batch("b1", "仕込み中", 0, null, "2027-02-10", 1000)],
    });
    expect(rows[2]).toMatchObject({ month: "2027-02", added: 1000, opening: 1000, closing: 2000 });
    expect(rows[0].recommendation?.bottles).toBe(1000); // 12月は 0 < 安全在庫
  });
});

describe("原酒の払い出し・引取期限", () => {
  it("引取期限の早いバッチから払い出す（FIFO）、空になれば引取完了", () => {
    const r = consumeBatches([
      batch("late", "完成・保管中", 500, "2027-12-01"),
      batch("early", "完成・保管中", 300, "2027-03-01"),
      batch("wip", "仕込み中", 0, null),
    ], 400);
    expect(r.taken).toEqual([{ batchId: "early", qty: 300 }, { batchId: "late", qty: 100 }]);
    expect(r.batches.find((b) => b.id === "early")).toMatchObject({ remaining: 0, status: "引取完了" });
    expect(r.batches.find((b) => b.id === "late")!.remaining).toBe(400);
    expect(r.shortfall).toBe(0);
    expect(consumeBatches([batch("x", "完成・保管中", 10, "2027-01-01")], 25).shortfall).toBe(15);
  });
  it("引取期限が近い残量ありのバッチを警告（期限超過も）", () => {
    const w = takeBackWarnings([
      batch("soon", "完成・保管中", 100, "2027-01-20"),
      batch("over", "完成・保管中", 50, "2026-12-01"),
      batch("far", "完成・保管中", 100, "2027-09-01"),
      batch("empty", "完成・保管中", 0, "2027-01-01"),
    ], T, S);
    expect(w.map((x) => x.batch.id)).toEqual(["over", "soon"]);
    expect(w[0].overdue).toBe(true);
    expect(w[1].daysLeft).toBe(43);
  });
  it("引取期限 = 完成 + 12か月（月末補正）", () => {
    expect(addMonthsDate("2026-12-08", 12)).toBe("2027-12-08");
    expect(addMonthsDate("2027-01-31", 1)).toBe("2027-02-28");
  });
});
