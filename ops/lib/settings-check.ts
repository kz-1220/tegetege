import type { Settings } from "./types";
import { PREFECTURES } from "./registration";

/** 設定の検証。問題をすべて返す（空配列ならOK） */
export function settingsErrors(s: Settings): string[] {
  const e: string[] = [];
  const int = (v: number, min: number, max: number, label: string) => {
    if (!Number.isInteger(v) || v < min || v > max) e.push(`${label}は${min.toLocaleString()}〜${max.toLocaleString()}の整数で入力してください`);
  };
  const pct = (v: number, min: number, max: number, label: string) => {
    if (!Number.isFinite(v) || v < min / 100 || v > max / 100) e.push(`${label}は${min}〜${max}%で入力してください`);
  };
  int(s.priceByProduct["720"], 1, 1_000_000, "720mlの単価");
  int(s.priceByProduct["1800"], 1, 1_000_000, "1,800mlの単価");
  int(s.bottlesPerCase["720"], 1, 100, "720mlの1ケースの本数");
  int(s.bottlesPerCase["1800"], 1, 100, "1,800mlの1ケースの本数");
  pct(s.taxRate, 0, 30, "消費税率");
  int(s.discountMinCases, 0, 1000, "割引の条件（ケース数）");
  pct(s.discountRate, 0, 50, "割引率");
  int(s.ttShippingFee, 0, 100_000, "TT直送の送料");
  int(s.kuraShippingFeePerCase, 0, 100_000, "酒造直送の送料（1ケース）");
  int(s.freeShippingMinCases, 0, 1000, "送料無料の条件（ケース数）");
  int(s.paymentLeadDays, 0, 60, "振込期限（お届けの何日前）");
  int(s.reminderDaysBefore, 0, 30, "リマインド（期限の何日前）");
  int(s.ttMaxCases, 0, 1000, "TT直送の上限（ケース）");
  int(s.ttLeadDays, 0, 60, "TT直送のリードタイム");
  int(s.kuraLeadDays, 0, 120, "酒造直送のリードタイム");
  pct(s.realisationRate, 0, 100, "月間予定の実現率");
  int(s.safetyStock, 0, 1_000_000, "安全在庫の固定分");
  pct(s.safetyRate, 0, 300, "安全在庫（確定需要に上乗せ）");
  int(s.productionLeadMonths, 0, 24, "仕込みリードタイム");
  int(s.minBatchBottles, 0, 1_000_000, "最小ロット");
  int(s.takeBackMonths, 1, 60, "引取期限");
  int(s.takeBackWarnDays, 0, 365, "引取期限の警告");
  s.tastingItems.forEach((t) => int(t.quantity, 0, 24, `試飲の本数（${t.product}ml）`));
  if (s.tastingEnabled && !s.tastingItems.some((t) => t.quantity > 0)) e.push("試飲を受け付ける場合は、試飲の本数を1本以上にしてください");
  if (!s.issuerName.trim()) e.push("発行事業者名（請求書）を入力してください");
  if (!s.bankAccountText.trim()) e.push("振込先を入力してください");
  const reg = s.invoiceRegNo.normalize("NFKC").replace(/[\s\-]/g, "");
  if (!/^T\d{13}$/.test(reg) && !s.invoiceRegNo.startsWith("T［")) e.push("インボイス登録番号は「T＋13桁の数字」で入力してください（未取得の間は初期値の T［ ］のまま）");
  const badPref = s.ttPrefectures.filter((p) => !PREFECTURES.includes(p));
  if (badPref.length) e.push(`TT直送の対象都道府県に正しくない名前があります: ${badPref.join("、")}（例: 大阪府）`);
  if (s.termsUrl && !/^(\/|https:\/\/)/.test(s.termsUrl)) e.push("取引条件ページURLは / から始まるパスか https:// のURLで入力してください");
  return e;
}
