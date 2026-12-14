/** 入力チェックの共通部品（サーバー側。ブラウザのチェックは迂回できるため必ずここで確認） */
export const isIsoDate = (d: string | null | undefined): d is string => !!d && /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(d + "T00:00:00Z"));
export function requireDate(d: string | null | undefined, label: string): string {
  if (!isIsoDate(d)) throw new Error(`${label}を正しく入力してください`);
  return d;
}
export function notFuture(d: string, today: string, label: string) {
  if (d > today) throw new Error(`${label}に未来の日付は入れられません`);
}
export function notPast(d: string, today: string, label: string) {
  if (d < today) throw new Error(`${label}に過去の日付は入れられません`);
}
/** 整数で min〜max（範囲外・小数・文字はエラー） */
export function intIn(v: number, min: number, max: number, label: string): number {
  if (!Number.isInteger(v) || v < min || v > max) throw new Error(`${label}は${min.toLocaleString()}〜${max.toLocaleString()}の整数で入力してください`);
  return v;
}
/** 1商品あたりの数量の上限（桁違いの入力を防ぐ） */
export const MAX_QTY = 9999;
