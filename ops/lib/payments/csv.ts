import type { IncomingPayment } from "./matching";

function splitCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = "", q = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (q) {
      if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; } else if (ch === '"') q = false; else cur += ch;
    } else if (ch === '"') q = true; else if (ch === ",") { out.push(cur); cur = ""; } else cur += ch;
  }
  out.push(cur);
  return out.map((s) => s.trim());
}
function toIso(d: string): string {
  const m = d.normalize("NFKC").match(/(\d{4})[\/\-年.]?(\d{1,2})[\/\-月.]?(\d{1,2})/);
  return m ? `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}` : d;
}

/**
 * 銀行の入出金明細CSVを読み込む。見出し行から列を推定する
 * （日付: 日付/取引日/入金日、金額: 入金額/お預り金額/入金/金額、名義: 振込依頼人名/依頼人名/摘要/内容、口座: 口座番号/振込先口座）。
 * 入金額が0・空の行（出金）は除外。
 */
export function parseBankCsv(text: string): IncomingPayment[] {
  const lines = text.replace(/^﻿/, "").split(/\r?\n/).filter((l) => l.trim());
  if (!lines.length) return [];
  const head = splitCsvLine(lines[0]);
  const find = (re: RegExp) => head.findIndex((h) => re.test(h));
  const iDate = find(/日付|取引日|入金日|年月日/);
  const iAmt = find(/入金額|お預り|預入|^入金$|^金額$/);
  const iName = find(/依頼人|振込人|名義|摘要|内容/);
  const iVa = find(/口座番号|振込先口座|バーチャル/);
  const iId = find(/^ID$|取引番号|明細番号/);
  if (iDate < 0 || iAmt < 0 || iName < 0) throw new Error("CSVの見出しに 日付・入金額・振込依頼人名 の列が必要です");
  return lines.slice(1).map((l, n) => {
    const c = splitCsvLine(l);
    const amount = Number((c[iAmt] ?? "").normalize("NFKC").replace(/[,¥円\s]/g, "")) || 0;
    return {
      provider: "csv" as const,
      externalId: iId >= 0 ? c[iId] : `${toIso(c[iDate])}:${n + 1}:${amount}:${c[iName]}`,
      date: toIso(c[iDate] ?? ""),
      amount,
      payerName: c[iName] ?? "",
      virtualAccount: iVa >= 0 && c[iVa] ? c[iVa] : null,
    };
  }).filter((p) => p.amount > 0 && /^\d{4}-\d{2}-\d{2}$/.test(p.date) && !Number.isNaN(Date.parse(p.date + "T00:00:00Z")) && Number(p.date.slice(5, 7)) <= 12 && Number(p.date.slice(8, 10)) <= 31);
}

/** 明細の行数（見出しと空行を除く）。読み飛ばした行数の計算用 */
export function countCsvRows(text: string): number {
  return text.replace(/^\uFEFF/, "").split(/\r?\n/).slice(1).filter((l) => l.trim()).length;
}
