import { ActionForm } from "../../action-form";
import { getStore } from "@/lib/store";
import { INQUIRY_CATEGORIES } from "@/lib/types";
import { inquiryTo } from "@/lib/inquiries";
import { ErrorBox } from "../../ui";
import { AutoSubmitSelect } from "../../auto-submit";
import { setInquiryStatusAction, deleteInquiryAction } from "../../actions";

const fmt = (iso: string) => new Date(iso).toLocaleString("ja-JP", { timeZone: "Asia/Tokyo", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" });

/** 公式サイトのお問い合わせ（フォーム）。営業・迷惑は自動で振り分け、メール通知しない */
export default async function Inquiries({ searchParams }: { searchParams: Promise<{ error?: string; st?: string; cat?: string }> }) {
  const sp = await searchParams;
  const all = await getStore().listInquiries(1000);
  const st = sp.st ?? "inbox";
  const shown = all.filter((q) => (st === "inbox" ? q.status === "新規" : st === "all" ? true : q.status === st)).filter((q) => !sp.cat || q.category === sp.cat);
  const count = (s: string) => all.filter((q) => q.status === s).length;
  const mail = !!process.env.RESEND_API_KEY;
  return (
    <>
      <h1>お問い合わせ</h1>
      <ErrorBox error={sp.error} />
      <p className="small muted">公式サイトのお問い合わせフォーム（tegetege.co.jp/contact）から届いたものです。
        {mail ? <> 新しいお問い合わせは <b>{inquiryTo()}</b> にもメールで届きます（返信するとお客様に届きます）。</>
          : <b style={{ color: "var(--red)" }}> いまはメール送信の設定（RESEND_API_KEY）がないため、メールは届きません。この画面で確認してください。</b>}
        自動送信・営業・有償記事の提案などは「営業・迷惑」に振り分け、メールは送りません。</p>
      <form className="card filters-form" method="get">
        <AutoSubmitSelect name="st" defaultValue={st}>
          <option value="inbox">未対応（新規） {count("新規")}</option><option value="対応済み">対応済み {count("対応済み")}</option>
          <option value="営業・迷惑">営業・迷惑 {count("営業・迷惑")}</option><option value="all">すべて {all.length}</option>
        </AutoSubmitSelect>
        <AutoSubmitSelect name="cat" defaultValue={sp.cat ?? ""}><option value="">種類: すべて</option>{INQUIRY_CATEGORIES.map((c) => <option key={c}>{c}</option>)}</AutoSubmitSelect>
      </form>
      {shown.map((q) => (
        <div className="card" key={q.id} style={q.status === "営業・迷惑" ? { opacity: 0.75 } : undefined}>
          <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
            <div>
              <span className="badge">{q.category}</span> <span className={`badge ${q.status === "新規" ? "b-要確認" : q.status === "対応済み" ? "b-入金確認済" : ""}`}>{q.status}</span>
              {q.spamReason && <span className="small muted">（{q.spamReason}）</span>}
              <div style={{ marginTop: 4 }}><b>{q.name}</b> 様{q.company && `（${q.company}）`} ／ <a href={`mailto:${q.email}?subject=${encodeURIComponent(`Re: TEGETEGE お問い合わせ（${q.category}）`)}`}>{q.email}</a>{q.phone && ` ／ ${q.phone}`}</div>
              <div className="small muted">{fmt(q.createdAt)}{q.status !== "営業・迷惑" && (q.mailed ? " ／ メール通知済み" : " ／ メール未通知")}</div>
            </div>
          </div>
          <p style={{ whiteSpace: "pre-wrap", margin: "8px 0", padding: "8px 10px", background: "#fff", borderRadius: 6 }}>{q.message}</p>
          <div className="acts">
            <ActionForm action={setInquiryStatusAction} className="act-row">
              <input type="hidden" name="id" value={q.id} />
              <span className="act-label">対応</span>
              <div className="act-fields">
                <select name="status" defaultValue={q.status}><option>新規</option><option>対応済み</option><option>営業・迷惑</option></select>
                <textarea name="adminNote" rows={1} defaultValue={q.adminNote} placeholder="社内メモ（返信した内容など）" style={{ flex: 1, minWidth: 200 }} />
              </div>
              <button className="secondary">保存</button>
            </ActionForm>
          </div>
          <details style={{ marginTop: 6 }}>
            <summary className="small muted">削除</summary>
            <ActionForm action={deleteInquiryAction} confirm={`${q.name} 様のお問い合わせを削除します。元に戻せません。本当に削除しますか？`} style={{ marginTop: 6 }}>
              <input type="hidden" name="id" value={q.id} />
              <button style={{ background: "var(--red)", borderColor: "var(--red)", color: "#fff" }}>削除する</button> <span className="small muted">内容は作業ログに残ります。</span>
            </ActionForm>
          </details>
        </div>
      ))}
      {!shown.length && <p className="muted">該当するお問い合わせはありません。</p>}
    </>
  );
}
