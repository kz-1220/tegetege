import type { BankTransaction, Order } from "../types";
import type { Store } from "../store/types";
import { matchPayment, remaining, type IncomingPayment } from "./matching";
import { markPaid, notifyAdmin } from "../orders";
import { push } from "../line";
import { addDays, formatJa, todayJST } from "../dates";
import { notPast, requireDate } from "../check";
import { yen } from "../pricing";
import { fitsInStock, stockLevels, shipFromOf } from "../stock";
import { assertTransition } from "../status";

const now = () => new Date().toISOString();

/** 入金を取り込み、自動照合して消込。同じ provider+externalId は二重に取り込まない */
export async function applyIncoming(store: Store, incoming: IncomingPayment[], opts: { sample?: boolean } = {}) {
  const results: BankTransaction[] = [];
  for (const p of incoming) {
    const existing = (await store.listTransactions()).find((t) => t.provider === p.provider && p.externalId && t.externalId === p.externalId);
    if (existing) { results.push(existing); continue; }
    const [orders, customers] = await Promise.all([store.listOrders(), store.listCustomers()]);
    const m = matchPayment(p, orders, customers);
    const tx: BankTransaction = {
      id: crypto.randomUUID(), provider: p.provider, externalId: p.externalId, date: p.date, amount: p.amount,
      payerName: p.payerName, virtualAccount: p.virtualAccount,
      status: m.kind === "matched" ? "照合済み" : "要確認",
      reason: m.kind === "matched" ? m.note : m.reason,
      matchedOrderIds: m.kind === "matched" ? m.orderIds : m.candidateOrderIds,
      sample: opts.sample, createdAt: now(),
    };
    await store.saveTransaction(tx);
    if (m.kind === "matched") {
      for (const id of m.orderIds) {
        const o = orders.find((x) => x.id === id)!;
        await markPaid(store, id, remaining(o) + o.paidAmount, `${p.provider} ${p.date} ${p.payerName}`);
      }
    } else {
      await notifyAdmin(store, `入金の照合ができませんでした（${p.date} ${yen(p.amount)} ${p.payerName}）: ${m.reason}`);
    }
    results.push(tx);
  }
  return results;
}

/** 要確認の入金を管理者が注文に充当。合計が請求額に達したら入金確認済 */
export async function applyTransactionToOrder(store: Store, txId: string, orderId: string) {
  const tx = (await store.listTransactions()).find((t) => t.id === txId);
  const o = await store.getOrder(orderId);
  if (!tx || tx.status !== "要確認") throw new Error("要確認の入金ではありません");
  if (!o || o.paidAt) throw new Error("未入金の注文を選んでください");
  const paid = o.paidAmount + tx.amount;
  if (paid >= o.total) {
    await markPaid(store, o.id, paid, `管理者が充当 ${tx.date} ${tx.payerName}`);
    if (paid > o.total) await notifyAdmin(store, `${o.orderNo} は ${yen(paid - o.total)} の過入金です。返金または次回充当してください。`);
  } else {
    await store.saveOrder({ ...o, paidAmount: paid, updatedAt: now(), adminNote: `${o.adminNote} / 一部入金 ${yen(tx.amount)}` });
  }
  await store.saveTransaction({ ...tx, status: "対応済み", matchedOrderIds: [o.id], reason: `${tx.reason} → ${o.orderNo} に充当` });
}

export async function dismissTransaction(store: Store, txId: string, note: string) {
  const tx = (await store.listTransactions()).find((t) => t.id === txId);
  if (tx) await store.saveTransaction({ ...tx, status: "対応済み", reason: `${tx.reason} → ${note || "対応済み"}` });
}

/**
 * 日次ジョブ: 振込期限の reminderDaysBefore 日前にリマインド、期限を過ぎた未入金は期限切れ（引当解除・管理者通知）
 */
export async function runPaymentJobs(store: Store, today: string) {
  const s = await store.getSettings();
  const orders = await store.listOrders();
  const reminded: string[] = [], expired: string[] = [];
  for (const o of orders) {
    if (o.status !== "入金待ち" || !o.paymentDeadline || o.paidAt) continue;
    const c = await store.getCustomer(o.customerId);
    if (today > o.paymentDeadline) {
      await store.saveOrder({ ...o, status: "期限切れ", stockReserved: false, updatedAt: now() });
      await push(store, c?.lineUserId ?? null, [{ type: "text", text:
        `ご注文（${o.orderNo}）はお振込期限（${formatJa(o.paymentDeadline)}）を過ぎたため、在庫の確保を解除しました。ご希望の場合はこのLINEでお知らせください。` }]);
      await notifyAdmin(store, `${o.orderNo}（${c?.storeName ?? ""}）が振込期限切れになりました。必要なら期限を延長してください。`);
      expired.push(o.orderNo);
    } else if (!o.reminderSentAt && today >= addDays(o.paymentDeadline, -s.reminderDaysBefore)) {
      await store.saveOrder({ ...o, reminderSentAt: now() });
      await push(store, c?.lineUserId ?? null, [{ type: "text", text:
        `【お振込のお願い】ご注文（${o.orderNo}）のお振込期限は ${formatJa(o.paymentDeadline)} です。\nご請求額 ${yen(o.total)}\n振込依頼人名の前に照合番号「${o.payRef}」を付けてください。\n行き違いでお振込済みの場合はご容赦ください。` }]);
      reminded.push(o.orderNo);
    }
  }
  return { reminded, expired };
}

/** 振込期限の延長（期限切れなら入金待ちに戻し、TTは在庫を再引当） */
export async function extendDeadline(store: Store, id: string, deadline: string) {
  const o = await store.getOrder(id);
  if (!o || o.paidAt) throw new Error("未入金の注文のみ延長できます");
  requireDate(deadline, "振込期限"); notPast(deadline, todayJST(), "振込期限");
  let next: Order = { ...o, paymentDeadline: deadline, reminderSentAt: null, updatedAt: now() };
  if (o.status === "期限切れ") {
    assertTransition(o.status, "入金待ち");
    next.status = "入金待ち";
    if (o.route === "TT") {
      const lv = stockLevels(await store.listReceipts(), (await store.listOrders()).filter((x) => x.id !== id), shipFromOf(o));
      if (fitsInStock(o.items, lv)) next.stockReserved = true; else next.status = "要確認";
    }
  }
  if (next.estimatedDate && next.estimatedDate < addDays(deadline, 1)) next.estimatedDate = addDays(deadline, (await store.getSettings()).paymentLeadDays);
  await store.saveOrder(next);
  const c = await store.getCustomer(o.customerId);
  await push(store, c?.lineUserId ?? null, [{ type: "text", text: `ご注文（${o.orderNo}）のお振込期限を ${formatJa(deadline)} に変更しました。ご請求額 ${yen(o.total)}` }]);
  return next;
}
