import { ActionForm } from "../../action-form";
import { getStore } from "@/lib/store";
import { BATCH_STATUSES } from "@/lib/types";
import { formatJa, todayJST } from "@/lib/dates";
import { currentPlan } from "@/lib/production-service";
import { addMonthsDate, forecastFromPlan, takeBackWarnings } from "@/lib/production";
import { ErrorBox, Sample } from "../../ui";
import { viewerRole } from "@/lib/auth";
import { SupplyChart, type SupplyPoint } from "./supply-chart";
import { createBatchAction, issueProductionOrderAction, setBatchStatusAction, publishForecastAction, setBatchRemainingAction, registerExistingStockAction, kuraAcceptAction } from "../../actions";

const n = (x: number) => Math.round(x).toLocaleString("ja-JP");

export default async function Production({ searchParams }: { searchParams: Promise<{ error?: string; published?: string }> }) {
  const sp = await searchParams;
  const admin = (await viewerRole()) === "admin";
  const today = todayJST();
  const { rows, batches, settings: s, orders, ttOnHand } = await currentPlan(getStore(), today);
  const warnings = takeBackWarnings(batches, today, s);
  const short = rows.filter((r) => r.shortfall > 0);
  const fc = forecastFromPlan(rows, orders);
  const sent = s.forecastPublishedAt ? await getStore().getForecast() : [];
  // 送付済みの月は送った値、まだの月は計算値を初期値にする
  // グラフ用：推奨を入れた場合／入れない場合の月末在庫（推奨は以後の月にも積み上がる）
  let recSoFar = 0;
  const points: SupplyPoint[] = rows.map((r) => {
    const rec = r.recommendation?.bottles ?? 0;
    const p = { month: r.month, demand: r.demand, planned: r.added, recommended: rec, closing: r.closing + rec, closingNoRec: r.closing - recSoFar, safety: r.safety };
    recSoFar += rec;
    return p;
  });
  const q = (m: string, p: "720" | "1800") => (sent.find((f) => f.month === m && f.product === p) ?? fc.find((f) => f.month === m && f.product === p))?.quantity ?? 0;
  return (
    <>
      <h1>仕込み計画（OEM）</h1>
      {!admin && <p className="small muted" style={{ marginTop: -8 }}>需要の見通しと仕込み（原酒）の予定です。仕込み発注の受諾、仕込みの状態（仕込み中・完成）、原酒の残量の修正ができます。瓶詰めは <a href="/admin/stock">在庫</a> で記録してください。</p>}
      <ErrorBox error={sp.error} />
      <SupplyChart points={points} canPlan={admin} />
      {sp.published && <div className="notice">6か月予測を確定しました。仕込み計画の画面で酒造にも表示されます。</div>}
      {(warnings.length > 0 || short.length > 0) && (
        <div className="card" style={{ borderColor: "var(--red)" }}>
          <b style={{ color: "var(--red)" }}>警告</b>
          {short.length > 0 && <div className="small">・{short[0].month} に在庫不足の見込み（不足 {n(short[0].shortfall)}本）。{short[0].recommendation?.urgent ? "リードタイム内に間に合いません。至急ご検討ください。" : `${formatJa(short[0].recommendation!.startBy)} までに仕込みを開始してください。`}</div>}
          {warnings.map((w) => (
            <div className="small" key={w.batch.id}>・{w.batch.batchNo} の引取期限 {formatJa(w.batch.takeBackDeadline)}（{w.overdue ? "期限超過" : `あと${w.daysLeft}日`}）に残量 {n(w.batch.remaining)}本</div>
          ))}
        </div>
      )}

      {(() => {
        const stocked = batches.filter((b) => b.status === "完成・保管中" && b.remaining > 0).sort((a, b) => (a.takeBackDeadline ?? "").localeCompare(b.takeBackDeadline ?? ""));
        const total = stocked.reduce((a, b) => a + b.remaining, 0);
        const inProgress = batches.filter((b) => ["計画中", "酒造へ発注済", "仕込み中"].includes(b.status));
        return (
          <div className="card">
            <h2 style={{ marginTop: 0 }}>原酒の残量（蔵で保管中）</h2>
            <div style={{ display: "flex", gap: 24, flexWrap: "wrap", alignItems: "baseline" }}>
              <div><span style={{ fontSize: 28, fontWeight: 700 }}>{n(total)}</span> 本 <span className="small muted">（720ml換算・約{n(total * 0.72)}L）</span></div>
              <div className="small muted">仕込み中・発注済み: {n(inProgress.reduce((a, b) => a + b.bottles, 0))}本（{inProgress.length}件） ／ 瓶詰め済み: {n(ttOnHand)}本（<a href="/admin/stock">在庫</a>）</div>
            </div>
            {stocked.length ? (
              <div className="table-wrap" style={{ marginTop: 8 }}><table>
                <thead><tr><th>番号</th><th>完成日</th><th className="num">残量</th><th>引取期限</th></tr></thead>
                <tbody>{stocked.map((b) => <tr key={b.id}><td>{b.batchNo}</td><td>{formatJa(b.completedOn)}</td><td className="num"><b>{n(b.remaining)}</b> / {n(b.bottles)}</td><td>{formatJa(b.takeBackDeadline)}</td></tr>)}</tbody>
              </table></div>
            ) : <p className="small">まだ原酒の登録がありません。すでに蔵にある原酒は、下の「蔵にある原酒を登録」から入れてください。仕込みを発注した分は、完成したときに「完成・保管中」にすると残量になります。</p>}
            <p className="small muted" style={{ marginBottom: 0 }}>残量は、瓶詰め・酒造からの出荷や移動（瓶詰め在庫が足りない分）で自動で減ります。実際とずれたら、下の仕込みの表の「残量を修正」で直せます。</p>
            {admin && <details style={{ marginTop: 8 }}>
              <summary><b>蔵にある原酒を登録</b> <span className="small muted">（仕込み発注を通していない分・システムを使い始める前からある分）</span></summary>
              <ActionForm action={registerExistingStockAction} style={{ marginTop: 8 }} confirm="蔵にある原酒として登録します。よろしいですか？（作業ログに残ります）">
                <div className="inline">
                  <label>完成日<input type="date" name="completedOn" max={today} required /></label>
                  <label>仕込んだ本数（720ml換算）<input type="number" name="bottles" min={1} max={1000000} required style={{ width: 130 }} /></label>
                  <label>今の残量（空欄なら同じ）<input type="number" name="remaining" min={0} max={1000000} style={{ width: 130 }} /></label>
                  <label>メモ<input name="note" placeholder="例: 2026年仕込み分" style={{ width: 200 }} /></label>
                  <button>登録</button>
                </div>
                <p className="small muted" style={{ margin: "4px 0 0" }}>引取期限は完成日から{s.takeBackMonths}か月で自動計算します。</p>
              </ActionForm>
            </details>}
          </div>
        );
      })()}

      <h2>需給見通し（720ml換算・本）</h2>
      <p className="small muted">
        見込み需要 = 承認済み取引先の月間取引予定数 × 実現率 {Math.round(s.realisationRate * 100)}% ／ 安全在庫 確定需要の{Math.round(s.safetyRate * 100)}%{s.safetyStock ? `＋${n(s.safetyStock)}本` : ""} ／
        仕込みリードタイム {s.productionLeadMonths}か月 ／ 最小ロット {n(s.minBatchBottles)}本 ／ 現在の供給: 完成原酒 {n(batches.filter((b) => b.status === "完成・保管中").reduce((a, b) => a + b.remaining, 0))}本 + 瓶詰め済み {n(ttOnHand)}本{admin && <> ／ <a href="/admin/settings">前提の数字を設定で変更</a></>}
      </p>
      <div className="table-wrap"><table>
        <thead><tr><th>月</th><th className="num">確定需要</th><th className="num">見込み需要</th><th className="num">需要計</th><th className="num">月初残</th><th className="num">完成予定</th><th className="num">月末残</th><th className="num">不足</th><th>推奨仕込み</th></tr></thead>
        <tbody>{rows.map((r) => (
          <tr key={r.month}>
            <td>{r.month}</td><td className="num">{n(r.confirmed)}</td><td className="num">{n(r.expected)}</td><td className="num"><b>{n(r.demand)}</b></td>
            <td className="num">{n(r.opening)}</td><td className="num">{r.added ? "+" + n(r.added) : "—"}</td>
            <td className="num" style={{ color: r.closing < r.safety ? "var(--red)" : undefined }}>{n(r.closing)}</td>
            <td className="num" style={{ color: r.shortfall ? "var(--red)" : undefined }}>{r.shortfall ? n(r.shortfall) : "—"}</td>
            <td>{r.recommendation ? (!admin ? <span className="small">{n(r.recommendation.bottles)}本（{r.month}初めに完成）</span> : 
              <ActionForm action={createBatchAction} className="inline">
                <input type="hidden" name="completionDate" value={`${r.month}-01`} />
                <input type="hidden" name="note" value={`${r.month}の不足に対する推奨`} />
                <input type="number" name="bottles" defaultValue={r.recommendation.bottles} min={s.minBatchBottles} style={{ width: 90 }} />
                <span className="small">{r.month}初めに完成 {r.recommendation.urgent ? <b style={{ color: "var(--red)" }}>（仕込み開始が間に合わない）</b> : `（${formatJa(r.recommendation.startBy)}までに仕込み開始）`}</span>
                <button className="secondary">計画に追加</button>
              </ActionForm>
            ) : "—"}</td>
          </tr>
        ))}</tbody>
      </table></div>

      <h2>仕込み（バッチ）</h2>
      <div className="table-wrap"><table>
        <thead><tr><th>番号</th><th>完成（予定）</th><th>仕込み予定</th><th className="num">数量</th><th className="num">残量</th><th>引取期限</th><th>状態</th><th>酒造</th><th>操作</th></tr></thead>
        <tbody>{batches.sort((a, b) => (a.completedOn ?? a.expectedCompletion).localeCompare(b.completedOn ?? b.expectedCompletion)).map((b) => (
          <tr key={b.id}>
            <td>{b.batchNo} <Sample on={b.sample} /></td>
            <td>{formatJa(b.completedOn ?? b.expectedCompletion)}{!b.completedOn && <span className="small muted">（予定）</span>}</td><td>{formatJa(b.plannedDate)}</td>
            <td className="num">{n(b.bottles)}<div className="small muted">{n(b.bottles * 0.72)}L</div></td><td className="num">{b.status === "完成・保管中" || b.status === "引取完了" ? n(b.remaining) : "—"}</td>
            <td>{formatJa(b.takeBackDeadline)}</td><td><span className="badge">{b.status}</span></td>
            <td className="small">{b.orderIssuedAt ? (b.kuraAcceptedAt ? `受諾 ${formatJa(b.kuraAcceptedAt.slice(0, 10))}` : "受諾待ち") : "—"}</td>
            <td>
              {!admin && b.orderIssuedAt && !b.kuraAcceptedAt && (
                <ActionForm action={kuraAcceptAction} style={{ display: "inline" }} confirm={`${b.batchNo}（${n(b.bottles)}本）の仕込み発注を受諾します。よろしいですか？`}><input type="hidden" name="id" value={b.id} /><button>受諾する</button></ActionForm>
              )}
              {b.status === "計画中" ? (!admin ? <span className="small muted">TTで計画中</span> :
                <ActionForm action={issueProductionOrderAction} style={{ display: "inline" }}><input type="hidden" name="id" value={b.id} /><button>仕込み発注</button></ActionForm>
              ) : (
                b.status === "引取完了" ? <span className="small muted">完了</span> : (
                <ActionForm action={setBatchStatusAction} className="inline" confirm="仕込みの状態を進めます。前の状態には戻せません。よろしいですか？">
                  <input type="hidden" name="id" value={b.id} />
                  <select name="status" defaultValue="" required><option value="" disabled>次の状態</option>{BATCH_STATUSES.filter((x) => BATCH_STATUSES.indexOf(x) > BATCH_STATUSES.indexOf(b.status)).map((x) => <option key={x}>{x}</option>)}</select>
                  {BATCH_STATUSES.indexOf(b.status) < BATCH_STATUSES.indexOf("完成・保管中") && (
                    <label className="small">完成日（「完成・保管中」にする場合）<input type="date" name="date" defaultValue={today} max={today} style={{ width: 140 }} /></label>
                  )}
                  <button className="secondary">更新</button>
                </ActionForm>)
              )}
              {b.orderIssuedAt && <> <a className="small" href={`/print/production/${b.id}`} target="_blank">書面</a></>}
              {(b.status === "完成・保管中" || b.status === "引取完了") && (
                <details style={{ marginTop: 4 }}>
                  <summary className="small">残量を修正</summary>
                  <ActionForm action={setBatchRemainingAction} confirm={`${b.batchNo} の原酒の残量を修正します。よろしいですか？（作業ログに残ります）`} style={{ marginTop: 4 }}>
                    <input type="hidden" name="id" value={b.id} />
                    <div className="inline">
                      <label>残量（720ml換算・本）<input type="number" name="remaining" defaultValue={b.remaining} min={0} max={b.bottles} required style={{ width: 110 }} /></label>
                      <label>理由<input name="reason" placeholder="例: 12/20 棚卸し" required style={{ width: 200 }} /></label>
                      <button className="secondary">修正</button>
                    </div>
                    <p className="small muted" style={{ margin: "4px 0 0" }}>0本にすると「引取完了」、0本から増やすと「完成・保管中」に戻ります。仕込んだ本数（{n(b.bottles)}本）までです。</p>
                  </ActionForm>
                </details>
              )}
            </td>
          </tr>
        ))}</tbody>
      </table></div>
      {admin && <ActionForm action={createBatchAction} className="inline card" style={{ marginTop: 12 }}>
        <b>仕込みを手動で追加</b>
        <label>完成予定日<input type="date" name="completionDate" defaultValue={addMonthsDate(today, s.productionLeadMonths)} min={today} required /></label>
        <span className="small muted">仕込み予定日は完成予定日の{s.productionLeadMonths}か月前で自動計算</span>
        <label>数量（720ml換算）<input type="number" name="bottles" defaultValue={s.minBatchBottles || ""} min={Math.max(1, s.minBatchBottles)} max={1000000} required style={{ width: 100 }} /></label>
        <textarea name="note" rows={1} placeholder="メモ" /><button className="secondary">追加</button>
      </ActionForm>}

      {admin ? <>
      <h2>6か月予測（酒造へ毎月末送付）</h2>
      <p className="small muted">送付済みの月は送った値、まだの月は計算値を初期値にしています。修正して確定すると酒造にも表示されます。{s.forecastPublishedAt && `前回確定: ${formatJa(s.forecastPublishedAt.slice(0, 10))}`} <a href="/print/forecast" target="_blank">印刷・PDF</a></p>
      <ActionForm action={publishForecastAction}>
        <div className="table-wrap"><table>
          <thead><tr><th>商品</th>{rows.map((r) => <th key={r.month} className="num">{r.month}</th>)}</tr></thead>
          <tbody>{(["720", "1800"] as const).map((p) => (
            <tr key={p}><td>{p === "720" ? "720ml（本）" : "1,800ml（本）"}</td>{rows.map((r) => (
              <td key={r.month} className="num"><input type="number" min={0} name={`fc:${r.month}:${p}`} defaultValue={q(r.month, p)} style={{ width: 80, textAlign: "right" }} /></td>
            ))}</tr>
          ))}</tbody>
        </table></div>
        <p><button>予測を確定して酒造へ送付</button></p>
      </ActionForm>
      </> : <>
        <h2>6か月予測（TTから送付）</h2>
        {s.forecastPublishedAt ? (
          <div className="table-wrap"><table>
            <thead><tr><th>商品</th>{rows.map((r) => <th key={r.month} className="num">{r.month}</th>)}</tr></thead>
            <tbody>{(["720", "1800"] as const).map((p) => (
              <tr key={p}><td>{p === "720" ? "720ml（本）" : "1,800ml（本）"}</td>{rows.map((r) => <td key={r.month} className="num">{sent.find((f) => f.month === r.month && f.product === p)?.quantity ?? 0}</td>)}</tr>
            ))}</tbody>
          </table></div>
        ) : <p className="muted">まだ届いていません。</p>}
        {s.forecastPublishedAt && <p className="small muted">送付日 {formatJa(s.forecastPublishedAt.slice(0, 10))} ／ <a href="/print/forecast" target="_blank">印刷・PDF</a></p>}
      </>}
    </>
  );
}
