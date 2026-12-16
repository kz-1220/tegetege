"use client";
import { useEffect, useRef, useState } from "react";

export interface SupplyPoint {
  month: string;
  demand: number; // 需要計
  planned: number; // 計画済みの仕込み（完成予定）
  recommended: number; // 推奨仕込み（まだ計画に入っていない）
  closing: number; // 推奨どおり仕込んだ場合の月末在庫
  closingNoRec: number; // 推奨を入れない場合の月末在庫
  safety: number; // 安全在庫
}

const C = { demand: "#257de0", prod: "#f47230", stock: "#00b894", safety: "#8a7f70", short: "#c0392b" };
const n = (v: number) => Math.round(v).toLocaleString("ja-JP");
const KEY = "tt-supply-chart-open";

function scale(min: number, max: number) {
  const span = Math.max(1, max - min), raw = span / 5, p = 10 ** Math.floor(Math.log10(raw)), r = raw / p;
  const step = (r <= 1 ? 1 : r <= 2 ? 2 : r <= 5 ? 5 : 10) * p;
  return { lo: Math.floor(min / step) * step, hi: Math.ceil(max / step) * step, step };
}

/** 需給グラフ：月ごとに 需要（青）と 製造（橙・斜線は推奨）を並べ、月末在庫（緑の線）と安全在庫（点線）を重ねる。単位はすべて720ml換算の本（軸は1本） */
export function SupplyChart({ points, canPlan = true }: { points: SupplyPoint[]; canPlan?: boolean }) {
  const [open, setOpen] = useState(true);
  const [hi, setHi] = useState<number | null>(null);
  const plot = useRef<HTMLDivElement>(null);
  useEffect(() => { try { if (localStorage.getItem(KEY) === "0") setOpen(false); } catch {} }, []);

  const W = 720, H = 300, L = 56, R = 12, T = 14, B = 34;
  const vals = points.flatMap((p) => [p.demand, p.planned + p.recommended, p.closing, p.closingNoRec, p.safety, 0]);
  const { lo, hi: top, step } = scale(Math.min(...vals), Math.max(...vals));
  const y = (v: number) => T + (H - T - B) * (1 - (v - lo) / (top - lo));
  const pw = (W - L - R) / Math.max(1, points.length), bw = Math.min(26, pw * 0.28);
  const cx = (i: number) => L + pw * i + pw / 2;
  const grid = Array.from({ length: Math.round((top - lo) / step) + 1 }, (_, k) => lo + k * step);
  const bar = (x: number, v0: number, v1: number, round: boolean) => {
    const yt = y(v1), yb = y(v0), h = Math.max(0, yb - yt), r = round ? Math.min(4, h / 2, bw / 2) : 0;
    return `M${x},${yb} V${yt + r} Q${x},${yt} ${x + r},${yt} H${x + bw - r} Q${x + bw},${yt} ${x + bw},${yt + r} V${yb} Z`;
  };
  const line = points.map((p, i) => `${i ? "L" : "M"}${cx(i)},${y(p.closing)}`).join(" ");
  const safetyLine = points.map((p, i) => `${i ? "L" : "M"}${L + pw * i + 4},${y(p.safety)} H${L + pw * (i + 1) - 4}`).join(" ");
  const short = points.filter((p) => p.closingNoRec < p.safety);

  return (
    <details className="card supply" open={open}
      onToggle={(e) => { const o = (e.target as HTMLDetailsElement).open; setOpen(o); try { localStorage.setItem(KEY, o ? "1" : "0"); } catch {} }}>
      <summary><b>需給グラフ</b> <span className="small muted">需要に対して仕込みが足りているか、月末の在庫がどうなるか（720ml換算・本）</span></summary>
      <div className="viz" style={{ marginTop: 10 }}>
        <div className="viz-legend">
          <span><i style={{ background: C.demand }} />需要</span>
          <span><i style={{ background: C.prod }} />仕込み完成（計画済み）</span>
          <span><i className="hatch-o" />推奨仕込み（未計画）</span>
          <span><i className="ln" style={{ background: C.stock }} />月末在庫（推奨どおり仕込んだ場合）</span>
          <span><i className="ln dash" />安全在庫</span>
        </div>
        <div className="viz-plot" ref={plot} onPointerLeave={() => setHi(null)}>
          <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="需給グラフ（下の「数値を表で見る」に同じ内容があります）">
            <defs>
              <pattern id="sp-hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                <line x1="0" y1="0" x2="0" y2="6" stroke={C.prod} strokeWidth="1.5" opacity=".55" />
              </pattern>
            </defs>
            {grid.map((v) => (
              <g key={v}>
                <line x1={L} x2={W - R} y1={y(v)} y2={y(v)} className={v === 0 ? "viz-base" : "viz-grid"} />
                <text x={L - 6} y={y(v) + 4} textAnchor="end" className="viz-ax">{n(v)}</text>
              </g>
            ))}
            {points.map((p, i) => {
              const x0 = cx(i) - bw - 1, x1 = cx(i) + 1;
              return (
                <g key={p.month}>
                  {hi === i && <rect x={L + pw * i} y={T} width={pw} height={H - T - B} className="viz-hover" />}
                  {p.demand > 0 && <path d={bar(x0, 0, p.demand, true)} fill={C.demand} />}
                  {p.planned > 0 && <path d={bar(x1, 0, p.planned, !p.recommended)} fill={C.prod} />}
                  {p.recommended > 0 && (
                    <path d={bar(x1, p.planned ? p.planned + (top - lo) * 0.006 : 0, p.planned + p.recommended, true)} fill="url(#sp-hatch)" stroke={C.prod} strokeWidth="1.5" />
                  )}
                  <text x={cx(i)} y={H - B + 16} textAnchor="middle" className="viz-ax">{p.month.slice(5) === "01" ? `${p.month.slice(0, 4)}/1月` : `${Number(p.month.slice(5))}月`}</text>
                </g>
              );
            })}
            <path d={safetyLine} fill="none" stroke={C.safety} strokeWidth="1.5" strokeDasharray="4 3" />
            <path d={line} fill="none" stroke={C.stock} strokeWidth="2" strokeLinejoin="round" />
            {points.map((p, i) => (
              <g key={p.month}>
                <circle cx={cx(i)} cy={y(p.closing)} r={hi === i ? 5.5 : 4} fill={C.stock} stroke="#fffdf8" strokeWidth="2" />
                {p.closingNoRec < p.safety && (
                  <g>
                    <circle cx={cx(i)} cy={y(p.closingNoRec)} r={4} fill="#fffdf8" stroke={C.short} strokeWidth="2" />
                    <text x={cx(i) + 7} y={y(p.closingNoRec) + 4} className="viz-ax" style={{ fill: C.short, fontWeight: 700 }}>不足</text>
                  </g>
                )}
              </g>
            ))}
            {points.map((p, i) => (
              <rect key={p.month} x={L + pw * i} y={T} width={pw} height={H - T - B + 20} fill="transparent" onPointerEnter={() => setHi(i)} onClick={() => setHi(i)} />
            ))}
          </svg>
          {hi !== null && (() => {
            const p = points[hi];
            return (
              <div className="viz-tip" style={{ left: `${Math.min(80, Math.max(20, (cx(hi) / W) * 100))}%` }}>
                <div className="viz-tip-h">{p.month}</div>
                <div className="viz-tip-r"><i style={{ background: C.demand }} /><b>{n(p.demand)}本</b><span>需要</span></div>
                <div className="viz-tip-r"><i style={{ background: C.prod }} /><b>{n(p.planned)}本</b><span>仕込み完成（計画済み）</span></div>
                {p.recommended > 0 && <div className="viz-tip-r"><i style={{ background: C.prod }} /><b>{n(p.recommended)}本</b><span>推奨仕込み（未計画）</span></div>}
                <div className="viz-tip-r"><i style={{ background: C.stock }} /><b>{n(p.closing)}本</b><span>月末在庫{p.recommended ? "（推奨込み）" : ""}</span></div>
                {p.closingNoRec !== p.closing && <div className="viz-tip-r"><i style={{ background: C.short }} /><b>{n(p.closingNoRec)}本</b><span>推奨を入れない場合の月末在庫</span></div>}
                <div className="viz-tip-r"><i style={{ background: C.safety }} /><b>{n(p.safety)}本</b><span>安全在庫</span></div>
              </div>
            );
          })()}
        </div>
        <p className="small" style={{ margin: "6px 0 0" }}>
          {short.length
            ? <><b style={{ color: C.short }}>⚠ 不足の見込み:</b> {short.map((p) => `${p.month}（推奨を入れないと月末 ${n(p.closingNoRec)}本・安全在庫 ${n(p.safety)}本）`).join("、")}。{canPlan ? "下の表の「推奨仕込み」から計画に追加できます。" : ""}</>
            : <span className="muted">6か月先まで、月末在庫は安全在庫を下回らない見込みです。</span>}
        </p>
        <details className="viz-table">
          <summary>数値を表で見る</summary>
          <div className="table-wrap"><table>
            <thead><tr><th>月</th><th className="num">需要</th><th className="num">仕込み完成（計画済み）</th><th className="num">推奨仕込み</th><th className="num">月末在庫（推奨込み）</th><th className="num">推奨なしの月末在庫</th><th className="num">安全在庫</th></tr></thead>
            <tbody>{points.map((p) => (
              <tr key={p.month}><td>{p.month}</td><td className="num">{n(p.demand)}</td><td className="num">{n(p.planned)}</td><td className="num">{p.recommended ? n(p.recommended) : "—"}</td>
                <td className="num">{n(p.closing)}</td><td className="num" style={{ color: p.closingNoRec < p.safety ? C.short : undefined }}>{n(p.closingNoRec)}</td><td className="num">{n(p.safety)}</td></tr>
            ))}</tbody>
          </table></div>
        </details>
      </div>
    </details>
  );
}
