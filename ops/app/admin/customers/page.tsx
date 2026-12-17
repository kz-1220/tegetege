import { ActionForm } from "../../action-form";
import { getStore } from "@/lib/store";
import { fullAddress } from "@/lib/shops";
import { mapLink, shopDisplayName } from "@/lib/shop-listing";
import { formatJa } from "@/lib/dates";
import { Sample, ErrorBox, itemsText } from "../../ui";
import { linkCode } from "@/lib/admin-ops";
import { ShopRows } from "../shop-rows";
import { approveCustomerAction, saveCustomerAction, toggleListedAction, togglePostpayAction } from "../../actions";

export default async function Customers({ searchParams }: { searchParams: Promise<{ error?: string; edit?: string; created?: string }> }) {
  const { error, edit, created } = await searchParams;
  const store = getStore();
  const [customers, s] = await Promise.all([store.listCustomers(), store.getSettings()]);
  const pending = customers.filter((c) => !c.approved);
  const editing = customers.find((c) => c.id === edit);
  const q = (p: "720" | "1800") => editing?.usualItems.find((i) => i.product === p)?.quantity ?? 0;
  const I = (name: string, label: string, v: string | number, req = false) => (
    <label key={name}>{label}{req && <span style={{ color: "var(--red)" }}> *</span>}<input name={name} defaultValue={v} style={{ width: "100%" }} /></label>
  );
  return (
    <>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
        <h1>取引先</h1>
        <span><a className="btn" href="/admin/customers/new">＋ 取引先を登録</a> <a className="btn secondary" href="/admin/orders/new">＋ 注文を入力</a></span>
      </div>
      <ErrorBox error={error} />
      {created && (() => { const c = customers.find((x) => x.id === created); return c ? (
        <div className="notice">「{c.storeName}」を登録しました{c.approved ? "（取引承認済み）" : ""}。お客様にLINE公式アカウントを友だち追加してもらい、トークで <b>連携 {linkCode(c.id)}</b> と送ってもらうとLINEが紐づきます。</div>
      ) : null; })()}
      {pending.length > 0 && <div className="notice">審査中の取引登録が {pending.length} 件あります。承認すると取引開始のLINEが届きます。</div>}
      {editing && (
        <ActionForm action={saveCustomerAction} className="card">
          <h2 style={{ marginTop: 0 }}>編集: {editing.storeName}</h2>
          <input type="hidden" name="id" value={editing.id} />
          <div className="grid cols-4">
            {I("storeName", "会社名", editing.storeName, true)}{I("companyKana", "会社名カナ", editing.companyKana)}
            {I("representative", "代表者", editing.representative)}{I("contactName", "担当者", editing.contactName)}
            {I("phone", "担当者電話", editing.phone)}{I("contactEmail", "担当者メール", editing.contactEmail)}
            {I("billingEmail", "請求書送付先メール", editing.billingEmail)}{I("invoiceRegNo", "登録番号（T+13桁）", editing.invoiceRegNo)}
            {I("kanaName", "振込名義カナ（照合用）", editing.kanaName, true)}{I("virtualAccount", "バーチャル口座番号（7桁・使う場合のみ）", editing.virtualAccount ?? "")}
            {I("monthlyVolume", "月間取引予定数（本）", editing.monthlyVolume)}
          </div>
          <div className="inline field" style={{ marginTop: 8 }}>
            <label>いつもの 720ml（本）<input type="number" name="u720" min={0} defaultValue={q("720")} style={{ width: 90 }} /></label>
            <label>いつもの 1,800ml（本）<input type="number" name="u1800" min={0} defaultValue={q("1800")} style={{ width: 90 }} /></label>
          </div>
          <div className="field"><label>メモ<textarea name="note" rows={2} defaultValue={editing.note} /></label></div>
          <h3>店舗</h3>
          <ShopRows shops={editing.shops} />
          <button>保存</button> <a className="btn secondary" href="/admin/customers">閉じる</a>
        </ActionForm>
      )}
      {customers.sort((a, b) => Number(a.approved) - Number(b.approved)).map((c) => (
        <div className="card" key={c.id}>
          <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
            <div>
              <b style={{ fontSize: 16 }}>{c.storeName}</b> <Sample on={c.sample} />{" "}
              {c.approved ? <span className="badge b-入金確認済">取引承認済</span> : <span className="badge b-承認待ち">審査中</span>}{" "}
              {c.postpayEnabled ? <span className="badge b-入金確認済">後払い可</span> : <span className="badge">前払い</span>}{" "}
              {c.lineUserId ? <span className="badge">LINE連携済</span> : <span className="badge b-要確認">LINE未連携（連携コード: 連携 {linkCode(c.id)}）</span>}
              <div className="small muted">{[c.companyKana, c.representative && `代表 ${c.representative}`, (c.contactName || c.phone || c.contactEmail) && `担当 ${[c.contactName, c.phone, c.contactEmail].filter(Boolean).join("・")}`].filter(Boolean).join(" ／ ") || "（会社情報は未入力）"}</div>
              <div className="small">請求書: {c.billingEmail || "—"} ／ 登録番号: {c.invoiceRegNo || "なし"} ／ 振込名義: {c.kanaName}{c.virtualAccount && ` ／ 口座 ${c.virtualAccount}`}</div>
              <div className="small">月間予定 {c.monthlyVolume}本 ／ いつもの: {c.usualItems.length ? itemsText(c.usualItems) : "—"} ／
                確認: {c.isBusiness ? "事業者✓" : "事業者✗"} {c.isAdultConfirmed ? "20歳以上✓" : "20歳以上✗"} {c.termsAgreedAt && `取引条件同意 ${formatJa(c.termsAgreedAt.slice(0, 10))}`}</div>
            </div>
            <div style={{ display: "flex", gap: 6, alignItems: "flex-start", flexWrap: "wrap" }}>
              {!c.approved && c.isBusiness && c.isAdultConfirmed && (
                <ActionForm action={approveCustomerAction}><input type="hidden" name="id" value={c.id} /><button>取引承認</button></ActionForm>
              )}
              <ActionForm action={togglePostpayAction} confirm={c.postpayEnabled ? `${c.storeName} を前払いに戻します。よろしいですか？` : `${c.storeName} を後払い可（月末締め・翌月末払い）にします。よろしいですか？`}>
                <input type="hidden" name="id" value={c.id} />
                <button className="secondary">{c.postpayEnabled ? "前払いに戻す" : "後払い可にする"}</button>
              </ActionForm>
              <a className="btn secondary" href={`/admin/customers?edit=${c.id}`}>編集</a>
              {c.approved && <a className="btn secondary" href={`/admin/orders/new?customer=${c.id}`}>注文を入力</a>}
            </div>
          </div>
          <div className="table-wrap" style={{ marginTop: 8 }}>
            <table>
              <thead><tr><th>店舗</th><th>住所</th><th>電話</th><th>配送先</th><th>公式サイトの掲載内容</th><th>公式サイトに載せる</th></tr></thead>
              <tbody>{c.shops.map((sh) => (
                <tr key={sh.id}>
                  <td>{sh.name}</td><td>{sh.postalCode && `〒${sh.postalCode} `}{fullAddress(sh)}</td><td>{sh.phone}</td><td>{sh.isDelivery ? "✓" : "—"}</td>
                  <td className="small">
                    <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                      {sh.photoUrl ? <img src={sh.photoUrl} alt="" style={{ width: 64, height: 36, objectFit: "cover", borderRadius: 4 }} /> : <span className="muted" style={{ width: 64 }}>写真なし</span>}
                      <div><b>{shopDisplayName(sh)}</b> {sh.category ? <span className="badge">{sh.category}</span> : <span style={{ color: "var(--red)" }}>業態未入力</span>}
                        <div>{sh.instagramUrl ? <a href={sh.instagramUrl} target="_blank" rel="noopener noreferrer">Instagram</a> : <span className="muted">Instagramなし</span>} ／ <a href={mapLink(sh)} target="_blank" rel="noopener noreferrer">地図{sh.mapUrl ? "" : "（住所から）"}</a></div></div>
                    </div>
                  </td>
                  <td>
                    {sh.listingConsent ? (
                      <ActionForm action={toggleListedAction} className="inline"><input type="hidden" name="id" value={c.id} /><input type="hidden" name="shopId" value={sh.id} />
                        <button className={sh.listed ? "" : "secondary"} disabled={!sh.listed && (!c.approved || !sh.category)} title={!c.approved ? "取引承認後に載せられます" : !sh.category ? "業態を入力すると載せられます" : ""}>{sh.listed ? "ON（掲載中）" : "OFF"}</button></ActionForm>
                    ) : <span className="small muted">掲載の同意なし</span>}
                  </td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        </div>
      ))}
      <p className="small muted">新規の取引先は、LINEで話しかけると届く登録フォーム（/register）から申請されるほか、「取引先を登録」から管理画面で直接登録できます。LINE未連携の取引先は、トークで「連携 ＋コード」を送ってもらうと紐づきます。「公式サイトに載せる」を ON にした店舗は、LPの「飲めるお店」に表示されます（公開API <a href="/api/public/stores">/api/public/stores</a>。担当者・電話・メールは出しません）。</p>
    </>
  );
}
