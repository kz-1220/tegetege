/** 日付はすべて日本時間の YYYY-MM-DD 文字列で扱う */
export function todayJST(now = new Date()): string {
  return new Date(now.getTime() + 9 * 3600_000).toISOString().slice(0, 10);
}
export function addDays(date: string, days: number): string {
  const d = new Date(date + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
export function weekday(date: string): number {
  return new Date(date + "T00:00:00Z").getUTCDay();
}
export function laterOf(a: string | null, b: string): string {
  return a && a > b ? a : b;
}
const WD = "日月火水木金土";
export function formatJa(date: string | null): string {
  if (!date) return "—";
  const [y, m, d] = date.split("-").map(Number);
  return `${y}/${m}/${d}(${WD[weekday(date)]})`;
}
export function monthKey(date: string): string { return date.slice(0, 7); }
export function addMonths(month: string, n: number): string {
  const [y, m] = month.split("-").map(Number);
  const t = y * 12 + (m - 1) + n;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, "0")}`;
}
