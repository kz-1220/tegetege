"use client";
import { useEffect, useRef, useState } from "react";

export type Unit = "yen" | "本" | "件";
const fmt = (v: number, u: Unit) => (u === "yen" ? `¥${Math.round(v).toLocaleString("ja-JP")}` : `${v.toLocaleString("ja-JP")}${u}`);
const short = (v: number, u: Unit) =>
  u === "yen" ? (v >= 10000 ? `${(v / 10000).toLocaleString("ja-JP", { maximumFractionDigits: 1 })}万` : `${v.toLocaleString("ja-JP")}`) : v.toLocaleString("ja-JP");

/** 目盛り：0 から始まる、きりのよい間隔 */
function ticks(max: number) {
  if (max <= 0) return { top: 4, step: 1 };
  const raw = max / 4, p = 10 ** Math.floor(Math.log10(raw)), n = raw / p;
  const step = (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p;
  return { top: Math.ceil(max / step) * step, step };
}

export interface Series { key: string; label: string; color: string; values: number[] }

/** 縦棒（積み上げ）。forecastFrom 以降の列は「予測」として枠線＋斜線で描く */
export function ColumnChart({ categories, series, unit, forecastFrom, height = 260 }: {
  categories: string[]; series: Series[]; unit: Unit; forecastFrom?: number; height?: number;
}) {
  const [hi, setHi] = useState<number | null>(null);
  // スマホで横スクロールになるときは、最新の月（右端）が見える位置から始める
  const plot = useRef<HTMLDivElement>(null);
  useEffect(() => { const el = plot.current; if (el) el.scrollLeft = el.scrollWidth; }, []);
  const W = 720, H = height, L = 52, R = 8, T = 12, B = 34;
  const totals = categories.map((_, i) => series.reduce((a, s) => a + (s.values[i] ?? 0), 0));
  const { top, step } = ticks(Math.max(...totals));
  const pw = (W - L - R) / categories.length, bw = Math.min(40, pw * 0.6);
  const y = (v: number) => T + (H - T - B) * (1 - v / top);
  const isFc = (i: number) => forecastFrom !== undefined && i >= forecastFrom;
  const gridVals = Array.from({ length: Math.round(top / step) + 1 }, (_, k) => k * step);
  return (
    <div className="viz">
      {(series.length > 1 || forecastFrom !== undefined) && (
        <div className="viz-legend">
          {series.length > 1 && series.map((s) => <span key={s.key}><i style={{ background: s.color }} />{s.label}</span>)}
          {forecastFrom !== undefined && <span><i className="fc" />予測（仕込み計画の値）</span>}
        </div>
      )}
      <div className="viz-plot" ref={plot} onPointerLeave={() => setHi(null)}>
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="グラフ（下の「数値を表で見る」に同じ内容があります）">
          <defs>
            <pattern id="fc-hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <line x1="0" y1="0" x2="0" y2="6" stroke="currentColor" strokeWidth="1.5" opacity=".35" />
            </pattern>
          </defs>
          {gridVals.map((v) => (
            <g key={v}>
              <line x1={L} x2={W - R} y1={y(v)} y2={y(v)} className={v === 0 ? "viz-base" : "viz-grid"} />
              <text x={L - 6} y={y(v) + 4} textAnchor="end" className="viz-ax">{short(v, unit)}</text>
            </g>
          ))}
          {forecastFrom !== undefined && forecastFrom < categories.length && (
            <line x1={L + pw * forecastFrom} x2={L + pw * forecastFrom} y1={T} y2={H - B} className="viz-div" />
          )}
          {categories.map((c, i) => {
            const cx = L + pw * i + pw / 2;
            let acc = 0;
            return (
              <g key={c}>
                {hi === i && <rect x={L + pw * i} y={T} width={pw} height={H - T - B} className="viz-hover" />}
                {series.map((s, si) => {
                  const v = s.values[i] ?? 0;
                  if (!v) return null;
                  const y0 = y(acc), y1 = y(acc + v);
                  acc += v;
                  const h = Math.max(1, y0 - y1 - (si > 0 ? 2 : 0));
                  const topSeg = series.slice(si + 1).every((t) => !(t.values[i] ?? 0));
                  const r = topSeg ? Math.min(4, h / 2, bw / 2) : 0;
                  const x0 = cx - bw / 2, yb = y0 - (si > 0 ? 2 : 0);
                  const d = `M${x0},${yb} V${y1 + r} Q${x0},${y1} ${x0 + r},${y1} H${x0 + bw - r} Q${x0 + bw},${y1} ${x0 + bw},${y1 + r} V${yb} Z`;
                  return isFc(i) ? (
                    <g key={s.key} style={{ color: s.color }}>
                      <path d={d} fill="url(#fc-hatch)" />
                      <path d={d} fill="none" stroke={s.color} strokeWidth="1.5" />
                    </g>
                  ) : <path key={s.key} d={d} fill={s.color} />;
                })}
                <text x={cx} y={H - B + 16} textAnchor="middle" className="viz-ax">{c}</text>
                <rect x={L + pw * i} y={T} width={pw} height={H - T - B + 20} fill="transparent"
                  onPointerEnter={() => setHi(i)} onClick={() => setHi(i)} />
              </g>
            );
          })}
        </svg>
        {hi !== null && (
          <div className="viz-tip" style={{ left: `${((L + pw * hi + pw / 2) / W) * 100}%` }}>
            <div className="viz-tip-h">{categories[hi]}{isFc(hi) ? "（予測）" : ""}</div>
            {series.map((s) => (
              <div key={s.key} className="viz-tip-r"><i style={{ background: s.color }} /><b>{fmt(s.values[hi] ?? 0, unit)}</b><span>{s.label}</span></div>
            ))}
            {series.length > 1 && <div className="viz-tip-r tot"><b>{fmt(totals[hi], unit)}</b><span>合計</span></div>}
          </div>
        )}
      </div>
      <details className="viz-table">
        <summary>数値を表で見る</summary>
        <div className="table-wrap"><table>
          <thead><tr><th></th>{series.map((s) => <th key={s.key} className="num">{s.label}</th>)}{series.length > 1 && <th className="num">合計</th>}</tr></thead>
          <tbody>{categories.map((c, i) => (
            <tr key={c}><td>{c}{isFc(i) ? "（予測）" : ""}</td>{series.map((s) => <td key={s.key} className="num">{fmt(s.values[i] ?? 0, unit)}</td>)}
              {series.length > 1 && <td className="num">{fmt(totals[i], unit)}</td>}</tr>
          ))}</tbody>
        </table></div>
      </details>
    </div>
  );
}

/** 横棒（ランキング・内訳）。値は棒の右に直接表示 */
export function BarList({ rows, unit, color, empty = "まだデータがありません" }: {
  rows: { label: string; value: number; href?: string; note?: string }[]; unit: Unit; color: string; empty?: string;
}) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  if (!rows.length) return <p className="muted small">{empty}</p>;
  return (
    <div className="barlist">
      {rows.map((r) => (
        <div key={r.label} className="barlist-row" title={`${r.label}: ${fmt(r.value, unit)}`}>
          <div className="barlist-lb">{r.href ? <a href={r.href}>{r.label}</a> : r.label}{r.note && <small> {r.note}</small>}</div>
          <div className="barlist-track">
            {r.value > 0 && <span style={{ width: `calc((100% - 90px) * ${r.value / max})`, background: color }} />}
            <b>{fmt(r.value, unit)}</b>
          </div>
        </div>
      ))}
    </div>
  );
}
