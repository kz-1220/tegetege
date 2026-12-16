import { requireRole } from "@/lib/auth";
import { ActionForm } from "../../action-form";
import { getStore, isDemoMode } from "@/lib/store";
import { formatJa, todayJST } from "@/lib/dates";
import { yen } from "@/lib/pricing";
import { providerOf } from "@/lib/payments/provider";
import { sampleBankCsv } from "@/lib/store/seed";
import { StatusBadge, Sample, ErrorBox } from "../../ui";
import { normalizeKana } from "@/lib/payments/matching";
import { markPaidRowAction, uploadCsvAction, applyTxAction, dismissTxAction, runJobsAction } from "../../actions";

export default async function Payments({ searchParams }: { searchParams: Promise<{ error?: string; imported?: string; jobs?: string; q?: string; n?: string; matched?: string; dup?: string; skip?: string; reminded?: string; expired?: string; followups?: string }> }) {
  await requireRole("admin"); // 管理者だけの画面（酒造のアカウントは「酒造と共有」の画面へ）
  const sp = await searchParams;
  const store = getStore();
  const [orders, customers, txs, s, outbox] = await Promise.all([
    store.listOrders(), store.listCustomers(), store.listTransactions(), store.getSettings(), store.listOutbox(100),
  ]);
  const cname = new Map(customers.map((c) => [c.id, c]));
  const oname = new Map(orders.map((o) => [o.id, o]));
  const unpaid = orders.filter((o) => !o.paidAt && ["入金待ち", "期限切れ", "要確認"].includes(o.status))
    .sort((a, b) => (a.paymentDeadline ?? "").localeCompare(b.paymentDeadline ?? ""));
  const q = (sp.q ?? "").trim();
  const qk = normalizeKana(q), qn = Number(q.normalize("NFKC").replace(/[,¥円\s]/g, ""));
  const shown = !q ? unpaid : unpaid.filter((o) => {
    const c = cname.get(o.customerId);
    return (qn && (o.total === qn || o.total - o.paidAmount === qn)) || o.payRef === q || o.orderNo.includes(q)
      || (qk && (normalizeKana(c?.kanaName ?? "").includes(qk) || normalizeKana(c?.storeName ?? "").includes(qk) || (c?.storeName ?? "").includes(q)));
  });
  const review = txs.filter((t) => t.status === "要確認");
  const recent = txs.filter((t) => t.status !== "要確認").slice(0, 20);
  const today = todayJST();
  const adminNotices = outbox.filter((m) => m.kind === "admin").slice(0, 5);
  return (
    <>
      <h1>入金・消込</h1>
      <ErrorBox error={sp.error} />
      <p className="small muted">現在の方式: <b>{providerOf(s).label}</b>（設定で変更）</p>
      {sp.imported && <div className="notice">取り込みました：新しい入金 {sp.n ?? 0}件（うち自動で照合 {sp.matched ?? 0}件）／ 取り込み済みのため除外 {sp.dup ?? 0}件 ／ 読み飛ばした行 {sp.skip ?? 0}件{Number(sp.skip) > 0 && "（入金額が0・不正、または日付が読めない行）"}。照合済みの注文は「入金確認済」になり、出荷が解放されています。</div>}
      {sp.jobs && <div className="notice">日次ジョブを実行しました：リマインド {sp.reminded ?? 0}件 ／ 期限切れ {sp.expired ?? 0}件 ／ 試飲のフォロー {sp.followups ?? 0}件。</div>}
      {adminNotices.length > 0 && (
        <div className="card"><b>管理者通知</b>{adminNotices.map((m) => <div key={m.id} className="small">・{m.text}</div>)}</div>
      )}
      <div className="grid cols-2">
        <ActionForm action={uploadCsvAction} className="card" encType="multipart/form-data">
          <h2 style={{ marginTop: 0 }}>入出金明細CSVを取り込む</h2>
          <div className="field"><input type="file" name="file" accept=".csv,text/csv" /></div>
          <div className="field"><label>またはCSVを貼り付け（見出し: 取引日, 入金額, 振込依頼人名, 口座番号）</label>
            <textarea name="csv" rows={7} defaultValue={isDemoMode() ? sampleBankCsv(orders, customers, today) : ""} style={{ fontFamily: "monospace", fontSize: 12 }} />
          </div>
          <button>取り込んで自動照合</button> {isDemoMode() && <span className="small muted">デモ: サンプル明細を入れてあります</span>}
        </ActionForm>
        <div className="card">
          <h2 style={{ marginTop: 0 }}>要確認の入金（{review.length}件）</h2>
          {review.length ? review.map((t) => (
            <div key={t.id} style={{ borderBottom: "1px solid var(--line)", padding: "8px 0" }}>
              <div><b>{yen(t.amount)}</b> {t.payerName} <span className="small muted">{formatJa(t.date)} {t.virtualAccount && `口座 ${t.virtualAccount}`}</span> <Sample on={t.sample} /></div>
              <div className="small" style={{ color: "var(--red)" }}>{t.reason}</div>
              <ActionForm action={applyTxAction} className="inline" style={{ marginTop: 4 }}>
                <input type="hidden" name="txId" value={t.id} />
                {unpaid.length ? <>
                  <select name="orderId" defaultValue={t.matchedOrderIds[0]}>
                    {unpaid.map((o) => <option key={o.id} value={o.id}>{o.orderNo} {cname.get(o.customerId)?.storeName} 残{yen(o.total - o.paidAmount)}</option>)}
                  </select>
                  <button className="secondary">この注文に充当</button>
                </> : <span className="small muted">充当できる未入金の注文がありません</span>}
              </ActionForm>
              <ActionForm action={dismissTxAction} className="inline" style={{ marginTop: 4 }}>
                <input type="hidden" name="txId" value={t.id} /><textarea name="note" rows={1} placeholder="対応メモ（返金済み等）" />
                <button className="secondary">対応済みにする</button>
              </ActionForm>
            </div>
          )) : <p className="muted">ありません</p>}
        </div>
      </div>

      <h2>入金待ちの注文（{unpaid.length}件）</h2>
      <form className="inline" style={{ marginBottom: 8 }}>
        <input name="q" defaultValue={q} placeholder="振込名義・金額・照合番号で検索" style={{ width: 280 }} />
        <button className="secondary">検索</button>{q && <a href="/admin/payments" className="small">クリア</a>}
      </form>
      <div className="table-wrap"><table>
        <thead><tr><th>注文</th><th>店舗（振込名義）</th><th>照合番号</th><th className="num">請求額</th><th className="num">入金済</th><th>振込期限</th><th>状態</th><th></th></tr></thead>
        <tbody>{shown.map((o) => {
          const c = cname.get(o.customerId);
          const late = o.paymentDeadline && o.paymentDeadline < today;
          return (
            <tr key={o.id}>
              <td><a href={`/admin/orders/${o.id}`}>{o.orderNo}</a> <Sample on={o.sample} /></td>
              <td>{c?.storeName}<br /><span className="small muted">{c?.kanaName}{c?.virtualAccount && ` ／ 口座 ${c.virtualAccount}`}</span></td>
              <td>{o.payRef}</td><td className="num">{yen(o.total)}</td><td className="num">{yen(o.paidAmount)}</td>
              <td style={{ color: late ? "var(--red)" : undefined }}>{formatJa(o.paymentDeadline)}</td>
              <td><StatusBadge s={o.status} /></td>
              <td><ActionForm action={markPaidRowAction} confirm={`${o.orderNo}（${c?.storeName ?? ""}）を請求額 ${yen(o.total)} の入金確認済みにします。${o.paidAmount ? `いま記録されている一部入金 ${yen(o.paidAmount)} は請求額で上書きされます。` : ""}出荷の手配が始まります。よろしいですか？`}><input type="hidden" name="id" value={o.id} /><button>入金確認</button></ActionForm></td>
            </tr>
          );
        })}{!shown.length && <tr><td colSpan={8} className="muted">ありません</td></tr>}</tbody>
      </table></div>

      <h2>取り込み済みの入金</h2>
      <div className="table-wrap"><table>
        <thead><tr><th>日付</th><th className="num">金額</th><th>振込依頼人名</th><th>方式</th><th>結果</th><th>消込先</th></tr></thead>
        <tbody>{recent.map((t) => (
          <tr key={t.id}><td>{formatJa(t.date)}</td><td className="num">{yen(t.amount)}</td><td>{t.payerName}</td><td className="small">{t.provider}</td>
            <td><span className={`badge b-${t.status}`}>{t.status}</span> <span className="small muted">{t.reason}</span></td>
            <td>{t.matchedOrderIds.map((id) => <a key={id} href={`/admin/orders/${id}`} style={{ marginRight: 6 }}>{oname.get(id)?.orderNo}</a>)}</td></tr>
        ))}{!recent.length && <tr><td colSpan={6} className="muted">まだありません</td></tr>}</tbody>
      </table></div>

      <ActionForm action={runJobsAction} className="card" style={{ marginTop: 16 }} confirm="今日の日付で、振込のリマインド・期限切れ処理と、試飲のフォロー（到着から7日・連絡なし）を実行します。対象のお客様にLINEが届きます。よろしいですか？">
        <b>日次ジョブ（通常は毎朝 9:00 に自動実行）</b>
        <div className="inline" style={{ marginTop: 6 }}>
          {isDemoMode() && <label>基準日（デモのみ）<input type="date" name="today" defaultValue={today} /></label>}
          <button className="secondary">リマインド・期限切れ・試飲フォローを今すぐ実行</button>
        </div>
      </ActionForm>
    </>
  );
}
