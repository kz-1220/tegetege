import type { Customer, Order } from "../types";

export interface IncomingPayment {
  provider: "manual" | "csv" | "gmo_aozora" | "stripe_bank_transfer";
  externalId: string | null;
  date: string;
  amount: number;
  payerName: string;
  virtualAccount: string | null;
}

export type MatchResult =
  | { kind: "matched"; orderIds: string[]; note: string }
  | { kind: "review"; reason: string; candidateOrderIds: string[] };

const SMALL: Record<string, string> = { ァ: "ア", ィ: "イ", ゥ: "ウ", ェ: "エ", ォ: "オ", ャ: "ヤ", ュ: "ユ", ョ: "ヨ", ッ: "ツ", ヮ: "ワ" };
/** 振込依頼人名の正規化: 半角→全角、ひらがな→カタカナ、小書き→大書き、空白・記号・長音除去 */
export function normalizeKana(s: string): string {
  return s.normalize("NFKC")
    .replace(/[ぁ-ゖ]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 0x60))
    .replace(/[ァィゥェォャュョッヮ]/g, (c) => SMALL[c])
    .replace(/[\s　()（）.,、。ー\-‐－・]/g, "")
    .toUpperCase();
}
export function refsIn(payerName: string): string[] {
  return [...payerName.normalize("NFKC").matchAll(/(?<!\d)(\d{4})(?!\d)/g)].map((m) => m[1]);
}
export const remaining = (o: Order) => o.total - o.paidAmount;
export const isUnpaid = (o: Order) => !o.paidAt && ["入金待ち", "期限切れ", "要確認"].includes(o.status);

/**
 * 入金1件を注文に照合する（純粋関数）。
 * 1. バーチャル口座 → その顧客の古い未入金注文から順に、合計が金額と一致する分を消込
 * 2. 依頼人名の照合番号 + カナ名義 + 金額一致
 * 3. 照合番号なし: カナ名義が一致する顧客の未入金注文のうち、金額が一致するものが1件だけなら消込
 * 一部入金・過入金・不一致は要確認へ
 */
export function matchPayment(p: IncomingPayment, orders: Order[], customers: Customer[]): MatchResult {
  const unpaid = orders.filter(isUnpaid).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const name = normalizeKana(p.payerName);

  if (p.virtualAccount) {
    const c = customers.find((x) => x.virtualAccount === p.virtualAccount);
    if (!c) return { kind: "review", reason: "バーチャル口座に該当する顧客がいません", candidateOrderIds: [] };
    const mine = unpaid.filter((o) => o.customerId === c.id);
    let sum = 0;
    const ids: string[] = [];
    for (const o of mine) {
      sum += remaining(o);
      ids.push(o.id);
      if (sum === p.amount) return { kind: "matched", orderIds: [...ids], note: `口座 ${p.virtualAccount}` };
      if (sum > p.amount) break;
    }
    if (!mine.length) return { kind: "review", reason: "未入金の注文がありません（過入金）", candidateOrderIds: [] };
    const total = mine.reduce((a, o) => a + remaining(o), 0);
    return {
      kind: "review",
      reason: p.amount < remaining(mine[0]) ? "一部入金" : p.amount > total ? "過入金" : "金額が注文の組合せと一致しません",
      candidateOrderIds: mine.map((o) => o.id),
    };
  }

  const nameOk = (o: Order) => {
    const k = normalizeKana(customers.find((c) => c.id === o.customerId)?.kanaName ?? "");
    return !!k && name.includes(k);
  };
  const refs = refsIn(p.payerName);
  const byRef = orders.filter((o) => refs.includes(o.payRef));
  if (byRef.length) {
    const o = byRef[0];
    if (!isUnpaid(o)) return { kind: "review", reason: `照合番号 ${o.payRef} の注文は入金済みです（二重入金の可能性）`, candidateOrderIds: [o.id] };
    if (!nameOk(o)) return { kind: "review", reason: "照合番号は一致、振込名義が登録カナと不一致", candidateOrderIds: [o.id] };
    if (p.amount === remaining(o)) return { kind: "matched", orderIds: [o.id], note: `照合番号 ${o.payRef}・名義・金額一致` };
    return { kind: "review", reason: p.amount < remaining(o) ? "一部入金" : "過入金", candidateOrderIds: [o.id] };
  }

  const cands = unpaid.filter(nameOk);
  const exact = cands.filter((o) => remaining(o) === p.amount);
  if (exact.length === 1) return { kind: "matched", orderIds: [exact[0].id], note: "名義・金額一致（照合番号なし）" };
  if (cands.length) return { kind: "review", reason: exact.length > 1 ? "同額の未入金注文が複数あります" : "名義は一致、金額不一致（一部入金・過入金）", candidateOrderIds: cands.map((o) => o.id) };
  return { kind: "review", reason: "照合番号・名義とも一致しません", candidateOrderIds: [] };
}
