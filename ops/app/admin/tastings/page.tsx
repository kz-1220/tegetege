import { requireRole } from "@/lib/auth";
import { ActionForm } from "../../action-form";
import { getStore } from "@/lib/store";
import { TASTING_STATUSES, PRODUCTS, SHOP_CATEGORIES, type Tasting, type TastingStatus } from "@/lib/types";
import { PREFECTURES } from "@/lib/registration";
import { formatJa, todayJST, addDays } from "@/lib/dates";
import { followupDue, FOLLOWUP_DAYS, ARRIVAL_DAYS, FOLLOWUP_TEXT, tastingAlert, ALERT_DAYS } from "@/lib/tastings";
import { ErrorBox, Sample } from "../../ui";
import {
  approveTastingAction, createTastingAdminAction, declineTastingAction, saveTastingNoteAction, sendTastingFollowupAction,
  setTastingDatesAction, shipTastingAction, markTastingFollowedAction, deleteTastingAction,
} from "../../actions";

const LABEL: Record<TastingStatus, string> = {
  申込: "申込（未対応）", 発送準備: "発送準備", 発送済: "発送済（フォロー待ち）", 連絡あり: "連絡あり（フォロー不要）", フォロー済: "フォロー済", 見送り: "見送り",
};
const badge = (s: TastingStatus) => ({ 申込: "b-要確認", 発送準備: "b-出荷待ち", 発送済: "b-入金待ち", 連絡あり: "b-入金確認済", フォロー済: "b-入金確認済", 見送り: "" })[s];

export default async function Tastings({ searchParams }: { searchParams: Promise<{ error?: string; s?: string }> }) {
  await requireRole("admin"); // 管理者だけの画面（酒造のアカウントは「酒造と共有」の画面へ）
  const { error, s: filter } = await searchParams;
  const store = getStore();
  const [list, customers, settings] = await Promise.all([store.listTastings(), store.listCustomers(), store.getSettings()]);
  const today = todayJST();
  const cname = new Map(customers.map((c) => [c.id, c]));
  const count = (st: TastingStatus) => list.filter((t) => t.status === st).length;
  const alerts = list.map((t) => ({ t, a: tastingAlert(t, today) })).filter((x) => x.a);
  const shown = list.filter((t) => (filter === "alert" ? !!tastingAlert(t, today) : !filter || t.status === filter));
  return (
    <>
      <h1>試飲</h1>
      <ErrorBox error={error} />
      <p className="small muted">
        試飲は注文・取引登録とは別の流れです。状態が{ALERT_DAYS}日以上進んでいない申込にはアラートが出ます。お客様がLINEで「試飲」と送ると申込フォームが届きます（1店舗1回）。承認 → 発送登録（TTの倉庫（大阪→福岡の順）から出庫・お客様へLINE）→
        到着日から{FOLLOWUP_DAYS}日たってもお客様からLINEがなければ、フォローのLINEを自動で送ります（毎朝9:00）。到着予定は発送日＋{ARRIVAL_DAYS}日で、実際の到着日に直せます。
        {!settings.tastingEnabled && <b style={{ color: "var(--red)" }}> いまは設定で試飲の受付がオフです。</b>}
      </p>
      {alerts.length > 0 && (
        <div className="card" style={{ borderColor: "var(--red)" }}>
          <b style={{ color: "var(--red)" }}>⚠ 1週間すぎて次に進んでいない試飲が {alerts.length} 件あります</b>
          {alerts.map(({ t, a }) => <div key={t.id} className="small">・<b>{t.shopName}</b>（{t.status}）: {a}</div>)}
        </div>
      )}
      <div className="filters">
        <a href="/admin/tastings" className={!filter ? "on" : ""}>すべて {list.length}</a>
        {alerts.length > 0 && <a href="/admin/tastings?s=alert" className={filter === "alert" ? "on" : ""} style={{ color: "var(--red)" }}>⚠ アラート {alerts.length}</a>}
        {TASTING_STATUSES.map((st) => <a key={st} href={`/admin/tastings?s=${encodeURIComponent(st)}`} className={filter === st ? "on" : ""}>{LABEL[st]} {count(st)}</a>)}
      </div>
      {shown.map((t) => <TastingCard key={t.id} t={t} today={today} alert={tastingAlert(t, today)} customer={t.customerId ? cname.get(t.customerId)?.storeName : undefined} />)}
      {!shown.length && <p className="muted">該当する申込はありません。</p>}

      <details className="card" style={{ marginTop: 16 }}>
        <summary><b>手動登録</b> <span className="small muted">（電話・対面などLINE以外で受けた試飲。発送済みの試飲を後から入れることもできます）</span></summary>
        <ActionForm action={createTastingAdminAction} style={{ marginTop: 8 }}>
          <div className="grid cols-4">
            <label>店名<span style={{ color: "var(--red)" }}> *</span><input name="shopName" style={{ width: "100%" }} /></label>
            <label>業態<span style={{ color: "var(--red)" }}> *</span><select name="category" defaultValue="" style={{ width: "100%" }}><option value="">選んでください</option>{SHOP_CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select></label>
            <label>担当者<span style={{ color: "var(--red)" }}> *</span><input name="contactName" style={{ width: "100%" }} /></label>
            <label>電話（任意）<input name="phone" style={{ width: "100%" }} /></label>
            <label>郵便番号<span style={{ color: "var(--red)" }}> *</span><input name="postalCode" placeholder="530-0001" style={{ width: "100%" }} /></label>
            <label>都道府県<span style={{ color: "var(--red)" }}> *</span><select name="prefecture" defaultValue="" style={{ width: "100%" }}><option value="">選んでください</option>{PREFECTURES.map((p) => <option key={p}>{p}</option>)}</select></label>
          </div>
          <label style={{ display: "block", marginTop: 6 }}>住所（市区町村以降）<span style={{ color: "var(--red)" }}> *</span><input name="address" style={{ width: "100%" }} /></label>
          <label style={{ display: "block", marginTop: 6 }}>メモ（電話がない場合の連絡方法など。改行できます）<textarea name="note" rows={3} style={{ width: "100%" }} /></label>
          <div className="grid cols-4" style={{ marginTop: 6 }}>
            <label>申込日<input type="date" name="createdOn" defaultValue={today} max={today} style={{ width: "100%" }} /></label>
            <label>発送日（発送済みなら）<input type="date" name="shipDate" max={today} style={{ width: "100%" }} /></label>
            <label>到着日（空欄なら発送日＋{ARRIVAL_DAYS}日）<input type="date" name="arrivalDate" style={{ width: "100%" }} /></label>
            <label className="check" style={{ alignSelf: "end" }}><input type="checkbox" name="deductStock" defaultChecked /> 発送日を入れたらTTの倉庫から出庫する</label>
          </div>
          <p className="small muted">発送日を入れると「発送済」で登録されます。LINEとつながっていないため、発送のお知らせとフォローのLINEは送られません。到着から{FOLLOWUP_DAYS}日たつとアラートが出るので、電話などで連絡して「フォロー済にする」を押してください。</p>
          <button>登録</button>
        </ActionForm>
      </details>
      <details className="card"><summary className="small">フォローのLINEの文面</summary><p className="small" style={{ whiteSpace: "pre-wrap" }}>{FOLLOWUP_TEXT}</p></details>
    </>
  );
}

function TastingCard({ t, today, customer, alert }: { t: Tasting; today: string; customer?: string; alert: string | null }) {
  const due = followupDue(t);
  return (
    <div className="card" style={alert ? { borderColor: "var(--red)" } : undefined}>
      {alert && <div className="small" style={{ color: "var(--red)", fontWeight: 700, marginBottom: 6 }}>⚠ {alert}</div>}
      <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
        <div>
          <b style={{ fontSize: 16 }}>{t.shopName}</b> <span className="badge">{t.category}</span> <span className={`badge ${badge(t.status)}`}>{LABEL[t.status]}</span> <Sample on={t.sample} />{" "}
          {t.lineUserId ? <span className="badge">LINE</span> : <span className="badge b-要確認">LINEなし（{t.source}）</span>}{" "}
          {customer && <span className="badge b-入金確認済">取引登録済: {customer}</span>}
          <div className="small muted">〒{t.postalCode} {t.prefecture}{t.address} ／ 担当 {t.contactName}{t.phone && `（${t.phone}）`}</div>
          <div className="small">送る本数: {t.items.map((i) => `${PRODUCTS[i.product]}×${i.quantity}`).join("、")}{!t.phone && <span style={{ color: "var(--red)" }}>　電話なし（メモを確認）</span>}</div>
          {t.note && <div className="small" style={{ whiteSpace: "pre-wrap", marginTop: 2 }}>メモ: {t.note}</div>}
          <div className="small" style={{ marginTop: 4 }}>
            申込 {formatJa(t.createdAt.slice(0, 10))}
            {t.shipDate && <> → 発送 {formatJa(t.shipDate)}{t.trackingNo && `（伝票 ${t.trackingNo}）`}</>}
            {t.arrivalDate && <> → 到着 {formatJa(t.arrivalDate)}</>}
            {t.status === "発送済" && due && <> → <b style={{ color: today >= due ? "var(--red)" : undefined }}>フォロー予定 {formatJa(due)}</b>（それまでにLINEがなければ自動送信{!t.lineUserId && "。ただしLINEなしのため送れません"}）</>}
            {t.customerMessagedAt && <> → お客様からLINE {formatJa(t.customerMessagedAt.slice(0, 10))}（フォロー不要）</>}
            {t.followupSentAt && <> → フォロー送信 {formatJa(t.followupSentAt.slice(0, 10))}</>}
          </div>
        </div>
        <div style={{ display: "flex", gap: 6, alignItems: "flex-start", flexWrap: "wrap" }}>
          {t.status === "申込" && <ActionForm action={approveTastingAction}><input type="hidden" name="id" value={t.id} /><button>承認（発送準備へ）</button></ActionForm>}
          {t.status === "発送済" && t.lineUserId && (
            <ActionForm action={sendTastingFollowupAction} confirm={`${t.shopName} 様にフォローのLINEを今すぐ送ります。よろしいですか？`}><input type="hidden" name="id" value={t.id} /><button className="secondary">フォローを今すぐ送る</button></ActionForm>
          )}
        </div>
      </div>
      <div className="acts">
      {t.status === "発送準備" && (
        <ActionForm action={shipTastingAction} className="act-row" confirm={`${t.shopName} 様の試飲を発送済みにします。TTの倉庫（大阪→福岡の順）から出庫し、お客様にLINEでお知らせします。よろしいですか？`}>
          <input type="hidden" name="id" value={t.id} />
          <span className="act-label">発送登録</span>
          <div className="act-fields">
            <label>発送日<input type="date" name="shipDate" defaultValue={today} max={today} required /></label>
            <label>伝票番号（任意）<input name="trackingNo" /></label>
            <label>到着予定（空欄なら発送日＋{ARRIVAL_DAYS}日）<input type="date" name="arrivalDate" min={today} /></label>
          </div>
          <button>発送済みにする</button>
        </ActionForm>
      )}
      {t.shipDate && (
        <ActionForm action={setTastingDatesAction} className="act-row">
          <input type="hidden" name="id" value={t.id} />
          <span className="act-label">日付</span>
          <div className="act-fields">
            <label>発送日<input type="date" name="shipDate" defaultValue={t.shipDate} max={today} required /></label>
            <label>到着日<input type="date" name="arrivalDate" defaultValue={t.arrivalDate ?? ""} required /></label>
            {t.status === "発送済" && <span className="small muted" style={{ alignSelf: "end" }}>フォロー予定は到着日の{FOLLOWUP_DAYS}日後（{t.arrivalDate ? formatJa(addDays(t.arrivalDate, FOLLOWUP_DAYS)) : "—"}）</span>}
          </div>
          <button className="secondary">日付を修正</button>
        </ActionForm>
      )}
      {t.status === "発送済" && (
        <ActionForm action={markTastingFollowedAction} className="act-row">
          <input type="hidden" name="id" value={t.id} />
          <span className="act-label">LINE以外でフォロー</span>
          <textarea name="note" rows={2} placeholder="電話などでのフォロー内容（例: 12/20 電話。好評）" />
          <button className="secondary">フォロー済にする</button>
        </ActionForm>
      )}
      {["申込", "発送準備"].includes(t.status) && (
        <ActionForm action={declineTastingAction} className="act-row" confirm={`${t.shopName} 様の試飲を見送りにします。お客様へは自動でお知らせしません。よろしいですか？`}>
          <input type="hidden" name="id" value={t.id} />
          <span className="act-label">見送り</span>
          <textarea name="reason" rows={2} placeholder="見送りの理由（社内メモ）" />
          <button className="secondary">見送り</button>
        </ActionForm>
      )}
      <ActionForm action={saveTastingNoteAction} className="act-row">
        <input type="hidden" name="id" value={t.id} />
        <span className="act-label">社内メモ</span>
        <textarea name="adminNote" rows={Math.max(2, t.adminNote.split("\n").length)} defaultValue={t.adminNote} placeholder="感想・次の連絡など（改行できます）" />
        <button className="secondary">保存</button>
      </ActionForm>
      </div>
      <details style={{ marginTop: 6 }}>
        <summary className="small muted">この試飲の申込を削除</summary>
        <ActionForm action={deleteTastingAction} confirm={`「${t.shopName}」の試飲の申込（${t.status}）を削除します。${t.shipDate ? "在庫の出庫記録はそのまま残ります。" : ""}元に戻せません。本当に削除しますか？`} style={{ marginTop: 6 }}>
          <input type="hidden" name="id" value={t.id} />
          <span className="small muted">テストや重複の申込を消すときに使います。内容は作業ログに残ります。</span>{" "}
          <button style={{ background: "var(--red)", borderColor: "var(--red)", color: "#fff" }}>削除する</button>
        </ActionForm>
      </details>
    </div>
  );
}
