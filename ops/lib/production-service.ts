import type { Batch, BatchStatus, ForecastRow } from "./types";
import type { Store } from "./store/types";
import { addMonthsDate, consumeBatches, planProduction } from "./production";
import { stockLevels } from "./stock";
import { EQ720 } from "./types";
import { todayJST } from "./dates";
import { intIn, notPast, notFuture, requireDate } from "./check";
import { notifyAdmin } from "./orders";

export async function currentPlan(store: Store, today = todayJST()) {
  const [orders, customers, batches, receipts, settings] = await Promise.all([
    store.listOrders(), store.listCustomers(), store.listBatches(), store.listReceipts(), store.getSettings(),
  ]);
  const lv = stockLevels(receipts, orders);
  const ttOnHand = (lv["720"].available + lv["720"].reserved) * EQ720["720"] + (lv["1800"].available + lv["1800"].reserved) * EQ720["1800"];
  return { rows: planProduction({ today, orders, customers, batches, ttOnHand, settings }), batches, settings, orders, ttOnHand };
}

async function nextBatchNo(store: Store, today: string) {
  const y = today.slice(0, 4);
  const n = (await store.listBatches()).filter((b) => b.batchNo.startsWith(`B-${y}-`)).length + 1;
  return `B-${y}-${String(n).padStart(2, "0")}`;
}

/** 仕込みを追加。完成予定日を指定し、仕込み予定日 = 完成予定日 − リードタイム */
export async function createBatch(store: Store, completionDate: string, bottles: number, note = "") {
  const s = await store.getSettings();
  requireDate(completionDate, "完成予定日"); notPast(completionDate, todayJST(), "完成予定日");
  intIn(bottles, 1, 1_000_000, "数量");
  const plannedDate = addMonthsDate(completionDate, -s.productionLeadMonths);
  if (!(bottles > 0)) throw new Error("数量を入力してください");
  if (bottles < s.minBatchBottles) throw new Error(`最小ロットは ${s.minBatchBottles} 本です`);
  const b: Batch = {
    id: crypto.randomUUID(), batchNo: await nextBatchNo(store, todayJST()), plannedDate,
    expectedCompletion: completionDate, bottles, status: "計画中",
    completedOn: null, takeBackDeadline: null, remaining: 0, orderIssuedAt: null, kuraAcceptedAt: null, note,
  };
  await store.saveBatch(b);
  return b;
}

/** 仕込み発注（書面）を発行 → 酒造ポータルに表示 */
export async function issueProductionOrder(store: Store, id: string) {
  const b = (await store.listBatches()).find((x) => x.id === id);
  if (!b || b.status !== "計画中") throw new Error("計画中の仕込みのみ発注できます");
  const next = { ...b, status: "酒造へ発注済" as BatchStatus, orderIssuedAt: new Date().toISOString() };
  await store.saveBatch(next);
  return next;
}

export async function setBatchStatus(store: Store, id: string, status: BatchStatus, date?: string) {
  const s = await store.getSettings();
  const b = (await store.listBatches()).find((x) => x.id === id);
  if (!b) throw new Error("仕込みが見つかりません");
  const order = ["計画中", "酒造へ発注済", "仕込み中", "完成・保管中", "引取完了"];
  if (!order.includes(status)) throw new Error("状態を選んでください");
  if (order.indexOf(status) < order.indexOf(b.status)) throw new Error(`「${b.status}」から「${status}」には戻せません（残量や引取期限が合わなくなるため）`);
  if (status === b.status) return;
  let next: Batch = { ...b, status };
  if (status === "完成・保管中" && b.status !== "完成・保管中") {
    const done = date || todayJST();
    requireDate(done, "完成日"); notFuture(done, todayJST(), "完成日");
    next = { ...next, completedOn: done, takeBackDeadline: addMonthsDate(done, s.takeBackMonths), remaining: b.bottles };
  }
  await store.saveBatch(next);
}

export async function kuraAcceptBatch(store: Store, id: string) {
  const b = (await store.listBatches()).find((x) => x.id === id);
  if (!b || b.status === "計画中") throw new Error("この仕込み発注は受諾できません");
  if (!b.kuraAcceptedAt) await store.saveBatch({ ...b, kuraAcceptedAt: new Date().toISOString() });
}

/** 瓶詰め出荷（酒造直送の発送・TTへの入荷）で原酒を引取期限の早い順に払い出す */
export async function consumeForBottling(store: Store, bottles720eq: number, label: string) {
  if (bottles720eq <= 0) return;
  const r = consumeBatches(await store.listBatches(), bottles720eq);
  for (const t of r.taken) {
    const b = r.batches.find((x) => x.id === t.batchId)!;
    await store.saveBatch(b);
  }
  if (r.shortfall > 0) await notifyAdmin(store, `${label}: 原酒の残量が ${r.shortfall} 本分不足しています（仕込み計画を確認してください）`);
}

export async function publishForecast(store: Store, rows: ForecastRow[]) {
  await store.saveForecast(rows);
  const s = await store.getSettings();
  await store.saveSettings({ ...s, forecastPublishedAt: new Date().toISOString() });
}

/** 原酒の残量を直接修正（棚卸しなどで実際とずれたとき）。0本なら引取完了、0本から戻したら完成・保管中に。作業ログに残す */
export async function setBatchRemaining(store: Store, id: string, remaining: number, reason: string, who: { actor: string; role: string }) {
  const b = (await store.listBatches()).find((x) => x.id === id);
  if (!b) throw new Error("仕込みが見つかりません");
  if (!["完成・保管中", "引取完了"].includes(b.status)) throw new Error("完成した仕込み（完成・保管中・引取完了）だけ残量を修正できます");
  intIn(remaining, 0, b.bottles, "残量");
  if (!reason.trim()) throw new Error("修正の理由を入力してください（例: 12/20 棚卸し）");
  const next: Batch = { ...b, remaining, status: remaining === 0 ? "引取完了" : "完成・保管中" };
  await store.saveBatch(next);
  const { audit } = await import("./audit");
  await audit(store, { ...who, action: "原酒の残量を修正", summary: `${b.batchNo}: ${b.remaining}本 → ${remaining}本（${reason.trim()}）`, detail: { before: b, after: next, reason } });
  return next;
}

/** すでに蔵にある原酒を、完成済みの仕込みとして登録（仕込み発注を経ていない在庫・システム導入前の分など） */
export async function registerExistingStock(store: Store, p: { completedOn: string; bottles: number; remaining: number; note: string }, who: { actor: string; role: string }) {
  const s = await store.getSettings();
  requireDate(p.completedOn, "完成日"); notFuture(p.completedOn, todayJST(), "完成日");
  intIn(p.bottles, 1, 1_000_000, "仕込んだ本数");
  intIn(p.remaining, 0, p.bottles, "今の残量");
  const b: Batch = {
    id: crypto.randomUUID(), batchNo: await nextBatchNo(store, todayJST()), plannedDate: p.completedOn, expectedCompletion: p.completedOn,
    bottles: p.bottles, status: p.remaining === 0 ? "引取完了" : "完成・保管中", completedOn: p.completedOn,
    takeBackDeadline: addMonthsDate(p.completedOn, s.takeBackMonths), remaining: p.remaining, orderIssuedAt: null, kuraAcceptedAt: null,
    note: p.note || "蔵にある原酒を登録",
  };
  await store.saveBatch(b);
  const { audit } = await import("./audit");
  await audit(store, { ...who, action: "蔵にある原酒を登録", summary: `${b.batchNo}: 完成 ${p.completedOn}・${p.bottles}本（残量 ${p.remaining}本）`, detail: { batch: b } });
  return b;
}
