import { requireRole } from "@/lib/auth";
import { getStore } from "@/lib/store";

/** 作業ログ: 誰が・いつ・何をしたか（管理画面（管理者・酒造）・お客様・自動処理） */
export default async function Logs({ searchParams }: { searchParams: Promise<{ q?: string; who?: string }> }) {
  await requireRole("admin"); // 管理者だけの画面（酒造のアカウントは「酒造と共有」の画面へ）
  const { q = "", who = "" } = await searchParams;
  const all = await getStore().listAudit(1000);
  const actors = [...new Set(all.map((e) => e.actor))].filter(Boolean);
  const shown = all.filter((e) => (!who || e.actor === who) && (!q || `${e.action} ${e.summary} ${JSON.stringify(e.detail ?? "")}`.includes(q)));
  const fmt = (iso: string) => new Date(iso).toLocaleString("ja-JP", { timeZone: "Asia/Tokyo", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" });
  return (
    <>
      <h1>作業ログ</h1>
      <p className="small muted">管理画面での操作（管理者・酒造）、お客様のLINEでの操作（注文・承認・申込）、毎朝の自動処理を記録しています。削除したデータは「詳細」に削除前の内容が残っています。新しい順に最大1,000件。</p>
      <form className="inline" style={{ marginBottom: 8 }}>
        <input name="q" defaultValue={q} placeholder="注文番号・店名・操作名で検索" style={{ width: 260 }} />
        <select name="who" defaultValue={who}><option value="">すべての人</option>{actors.map((a) => <option key={a}>{a}</option>)}</select>
        <button className="secondary">絞り込む</button>{(q || who) && <a className="small" href="/admin/logs">クリア</a>}
      </form>
      <div className="table-wrap"><table>
        <thead><tr><th>日時</th><th>誰が</th><th>操作</th><th>内容</th><th>詳細</th></tr></thead>
        <tbody>{shown.map((e) => (
          <tr key={e.id}>
            <td className="small" style={{ whiteSpace: "nowrap" }}>{fmt(e.at)}</td>
            <td className="small">{e.actor}{e.role && e.role !== "demo" && <span className="muted">（{e.role === "admin" ? "管理者" : e.role === "kura" ? "酒造" : e.role}）</span>}</td>
            <td><b className="small">{e.action}</b></td>
            <td className="small" style={{ color: e.summary.startsWith("失敗") ? "var(--red)" : undefined }}>{e.summary}</td>
            <td className="small">{e.detail ? <details><summary>表示</summary><pre style={{ whiteSpace: "pre-wrap", fontSize: 11, maxWidth: 420, maxHeight: 300, overflow: "auto" }}>{JSON.stringify(e.detail, null, 2)}</pre></details> : "—"}</td>
          </tr>
        ))}{!shown.length && <tr><td colSpan={5} className="muted">まだ記録がありません</td></tr>}</tbody>
      </table></div>
    </>
  );
}
