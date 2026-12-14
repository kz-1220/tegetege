import type { Batch, Customer, Order, OrderItem, Settings } from "./types";
import { EQ720 } from "./types";
import { addMonths } from "./dates";

export const eq720 = (items: OrderItem[]) => items.reduce((a, i) => a + i.quantity * EQ720[i.product], 0);

/** 月の加算（YYYY-MM-DD、月末は丸める） */
export function addMonthsDate(date: string, n: number): string {
  const [y, m, d] = date.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1 + n, 1));
  const last = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 0)).getUTCDate();
  t.setUTCDate(Math.min(d, last));
  return t.toISOString().slice(0, 10);
}

const DEMAND_STATUSES = ["要確認", "入金待ち", "入金確認済", "出荷待ち"];

export interface PlanRow {
  month: string;
  confirmed: number;
  expected: number;
  demand: number;
  added: number; // この月に完成予定のバッチ
  opening: number;
  closing: number; // 推奨仕込みを含まない月末残
  safety: number;
  shortfall: number;
  recommendation: { bottles: number; startBy: string; urgent: boolean } | null;
}

export interface PlanInput {
  today: string;
  orders: Order[];
  customers: Customer[];
  batches: Batch[];
  ttOnHand: number; // TT在庫（手元・720ml換算）
  settings: Settings;
}

/**
 * 今月から6か月の需給と仕込み推奨。
 * 需要 = 確定需要（承認済み〜出荷待ちの注文、お届け予定月）＋ 見込み需要（承認済み顧客の月間取引予定数 × 実現率）
 * 供給 = 完成・保管中の残量 ＋ TT手元在庫 ＋ 仕込み中/発注済/計画中のバッチ（完成予定月に加算）
 * 安全在庫 = その月の確定需要 × 安全在庫率 ＋ 固定の安全在庫。月末残が安全在庫を下回る月に不足。推奨量 = max(最小ロット, 不足量)、仕込み開始 = 不足月の初日 − リードタイム。
 * 推奨した仕込みは以後の月の供給に含めて計算する（二重に推奨しない）。
 */
export function planProduction(p: PlanInput, months = 6): PlanRow[] {
  const s = p.settings;
  const thisMonth = p.today.slice(0, 7);
  const expected = Math.round(p.customers.filter((c) => c.approved).reduce((a, c) => a + (c.monthlyVolume || 0), 0) * s.realisationRate);
  let balance = p.ttOnHand + p.batches.filter((b) => b.status === "完成・保管中").reduce((a, b) => a + b.remaining, 0);
  const rows: PlanRow[] = [];
  for (let i = 0; i < months; i++) {
    const month = addMonths(thisMonth, i);
    const confirmed = Math.round(p.orders
      .filter((o) => DEMAND_STATUSES.includes(o.status) && (o.estimatedDate ?? "").slice(0, 7) === month)
      .reduce((a, o) => a + eq720(o.items), 0));
    // 期限前（今月）の確定需要が過去日付のものも今月に含める
    const overdue = i === 0 ? Math.round(p.orders
      .filter((o) => DEMAND_STATUSES.includes(o.status) && (o.estimatedDate ?? "9999").slice(0, 7) < month)
      .reduce((a, o) => a + eq720(o.items), 0)) : 0;
    const added = p.batches
      .filter((b) => ["計画中", "酒造へ発注済", "仕込み中"].includes(b.status) && b.expectedCompletion.slice(0, 7) === month)
      .reduce((a, b) => a + b.bottles, 0)
      + (i === 0 ? p.batches.filter((b) => ["計画中", "酒造へ発注済", "仕込み中"].includes(b.status) && b.expectedCompletion.slice(0, 7) < month).reduce((a, b) => a + b.bottles, 0) : 0);
    const demand = confirmed + overdue + expected;
    const opening = balance;
    const closing = opening + added - demand;
    const safety = (s.safetyStock || 0) + Math.ceil((confirmed + overdue) * (s.safetyRate || 0));
    const shortfall = Math.max(0, safety - closing);
    let recommendation: PlanRow["recommendation"] = null;
    if (shortfall > 0) {
      const bottles = Math.max(s.minBatchBottles, Math.ceil(shortfall));
      const startBy = addMonths(month, -s.productionLeadMonths) + "-01";
      recommendation = { bottles, startBy, urgent: startBy < p.today };
      balance = closing + bottles;
    } else balance = closing;
    rows.push({ month, confirmed: confirmed + overdue, expected, demand, added, opening, closing, safety, shortfall, recommendation });
  }
  return rows;
}

/**
 * 原酒の払い出し（FIFO: 引取期限の早いバッチから）。足りない分は shortfall で返す
 */
export function consumeBatches(batches: Batch[], qty: number): { batches: Batch[]; taken: { batchId: string; qty: number }[]; shortfall: number } {
  let left = qty;
  const taken: { batchId: string; qty: number }[] = [];
  const order = batches
    .filter((b) => b.status === "完成・保管中" && b.remaining > 0)
    .sort((a, b) => (a.takeBackDeadline ?? "9999").localeCompare(b.takeBackDeadline ?? "9999"));
  const updated = new Map<string, Batch>();
  for (const b of order) {
    if (left <= 0) break;
    const q = Math.min(b.remaining, left);
    left -= q;
    taken.push({ batchId: b.id, qty: q });
    const remaining = b.remaining - q;
    updated.set(b.id, { ...b, remaining, status: remaining === 0 ? "引取完了" : b.status });
  }
  return { batches: batches.map((b) => updated.get(b.id) ?? b), taken, shortfall: left };
}

export interface TakeBackWarning { batch: Batch; daysLeft: number; overdue: boolean }
/** 引取期限が近い（または過ぎた）残量ありのバッチ */
export function takeBackWarnings(batches: Batch[], today: string, s: Settings): TakeBackWarning[] {
  const day = (d: string) => new Date(d + "T00:00:00Z").getTime() / 86400000;
  return batches
    .filter((b) => b.status === "完成・保管中" && b.remaining > 0 && b.takeBackDeadline)
    .map((b) => ({ batch: b, daysLeft: Math.round(day(b.takeBackDeadline!) - day(today)), overdue: b.takeBackDeadline! < today }))
    .filter((w) => w.daysLeft <= s.takeBackWarnDays)
    .sort((a, b) => a.daysLeft - b.daysLeft);
}

/** 6か月予測の初期値（計画から）: 720ml = 確定720 + 見込み + 安全在庫の補充分、1,800ml = 確定1,800 */
export function forecastFromPlan(rows: PlanRow[], orders: Order[]) {
  return rows.flatMap((r) => {
    const inMonth = orders.filter((o) => DEMAND_STATUSES.includes(o.status) && (o.estimatedDate ?? "").slice(0, 7) === r.month);
    const q1800 = inMonth.reduce((a, o) => a + o.items.filter((i) => i.product === "1800").reduce((b, i) => b + i.quantity, 0), 0);
    const q720 = Math.max(0, Math.round(r.demand - q1800 * EQ720["1800"]));
    return [{ month: r.month, product: "720" as const, quantity: q720 }, { month: r.month, product: "1800" as const, quantity: q1800 }];
  });
}
