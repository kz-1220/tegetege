import { ActionForm } from "../../action-form";
import { getStore } from "@/lib/store";
import { fullAddress } from "@/lib/shops";
import { mapLink, shopDisplayName } from "@/lib/shop-listing";
import { formatJa } from "@/lib/dates";
import { Sample, ErrorBox, itemsText } from "../../ui";
import { linkCode } from "@/lib/admin-ops";
import { ShopRows } from "../shop-rows";
import { deleteCustomerAction, approveCustomerAction, saveCustomerAction, toggleListedAction } from "../../actions";

export default async function Customers({ searchParams }: { searchParams: Promise<{ error?: string; edit?: string; created?: string }> }) {
  const { error, edit, created } = await searchParams;
  const store = getStore();
  const [customers, s, orders] = await Promise.all([store.listCustomers(), store.getSettings(), store.listOrders()]);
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
      {customers.sort((a, b) => Number(a.approved) - Number(b.approved)).map((c) => {
        const orderCount = orders.filter((o) => o.customerId === c.id).length;
        const Row = ({ k, children }: { k: string; children: React.ReactNode }) => <><dt>{k}</dt><dd>{children}</dd></>;
        return (
        <div className="card" key={c.id}>
          <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
            <div style={{ flex: 1, minWidth: 280 }}>
              <b style={{ fontSize: 17 }}>{c.storeName}</b> <Sample on={c.sample} />{" "}
              {c.approved ? <span className="badge b-入金確認済">取引中（承認済み）</span> : <span className="badge b-承認待ち">審査中（未承認）</span>}
              <div className="small" style={{ marginTop: 6, padding: "6px 10px", borderRadius: 6, background: c.lineUserId ? "#eef5ee" : "#fdf0ec" }}>
                {c.lineUserId ? <>LINE: <b>つながっています</b>（注文・お知らせはLINEで届きます）</> : <>
                  LINE: <b style={{ color: "var(--red)" }}>まだつながっていません</b>。お客様に公式LINEを友だち追加してもらい、トークで <b>連携 {linkCode(c.id)}</b> と送ってもらうと、この取引先とLINEがつながります。
                </>}
              </div>
              <dl className="kv">
                <Row k="会社名カナ">{c.companyKana || "—"}</Row>
                <Row k="代表者">{c.representative || "—"}</Row>
                <Row k="担当者">{[c.contactName, c.phone, c.contactEmail].filter(Boolean).join("　") || "—"}</Row>
                <Row k="請求書の送付先">{c.billingEmail || "—"}</Row>
                <Row k="インボイス登録番号">{c.invoiceRegNo || "なし"}</Row>
                <Row k="振込名義（照合用）">{c.kanaName || "—"}{c.virtualAccount && `（口座 ${c.virtualAccount}）`}</Row>
                <Row k="月間の予定本数">{c.monthlyVolume}本</Row>
                <Row k="いつもの注文">{c.usualItems.length ? itemsText(c.usualItems) : "—"}</Row>
                <Row k="確認事項">{c.isBusiness ? "事業者 ✓" : "事業者 ✗"}　{c.isAdultConfirmed ? "20歳以上 ✓" : "20歳以上 ✗"}　{c.termsAgreedAt ? `取引条件に同意 ${formatJa(c.termsAgreedAt.slice(0, 10))}` : "取引条件 未同意"}</Row>
                <Row k="注文">{orderCount ? `${orderCount}件` : "まだありません"}</Row>
              </dl>
            </div>
            <div style={{ display: "flex", gap: 6, alignItems: "flex-start", flexWrap: "wrap" }}>
              {!c.approved && c.isBusiness && c.isAdultConfirmed && (
                <ActionForm action={approveCustomerAction} confirm={`${c.storeName} を取引承認します。${c.lineUserId ? "お客様にLINEでお知らせが届きます。" : ""}よろしいですか？`}><input type="hidden" name="id" value={c.id} /><button>取引承認</button></ActionForm>
              )}
              <a className="btn secondary" href={`/admin/customers?edit=${c.id}`}>編集</a>
              {c.approved && <a className="btn secondary" href={`/admin/orders/new?customer=${c.id}`}>注文を入力</a>}
            </div>
          </div>
          <h3 style={{ margin: "12px 0 6px", fontSize: 14 }}>店舗（{c.shops.length}）</h3>
          <div className="table-wrap">
            <table>
              <thead><tr><th>店舗</th><th>住所・電話</th><th>配送先</th><th>公式サイト「飲めるお店」</th></tr></thead>
              <tbody>{c.shops.map((sh) => {
                const listState = !sh.listingConsent ? "お店の掲載同意なし（載せられません）"
                  : sh.listed ? "掲載中" : !c.approved ? "取引承認後に載せられます" : !sh.category ? "業態が未入力（「編集」で入れると載せられます）" : "載せていません";
                return (
                <tr key={sh.id}>
                  <td><b>{sh.name}</b></td>
                  <td>{sh.postalCode && `〒${sh.postalCode.replace(/^(\d{3})(\d{4})$/, "$1-$2")} `}{fullAddress(sh)}<div className="small muted">{sh.phone || "電話なし"}</div></td>
                  <td>{sh.isDelivery ? "使う" : "使わない"}</td>
                  <td className="small">
                    <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                      <span style={{ fontWeight: 700, color: sh.listed ? "var(--green)" : undefined }}>{listState}</span>
                      {sh.listingConsent && (sh.listed || (c.approved && sh.category)) && (
                        <ActionForm action={toggleListedAction} className="inline" confirm={sh.listed ? `${shopDisplayName(sh)} を公式サイトから外します。よろしいですか？` : `${shopDisplayName(sh)} を公式サイトの「飲めるお店」に載せます。よろしいですか？`}>
                          <input type="hidden" name="id" value={c.id} /><input type="hidden" name="shopId" value={sh.id} />
                          <button className="secondary">{sh.listed ? "掲載をやめる" : "掲載する"}</button>
                        </ActionForm>
                      )}
                    </div>
                    {sh.listingConsent && (
                      <div className="muted" style={{ marginTop: 4 }}>
                        表示名「{shopDisplayName(sh)}」{sh.category && `・${sh.category}`}・写真{sh.photoUrl ? "あり" : "なし（商品写真）"}・
                        {sh.instagramUrl ? <a href={sh.instagramUrl} target="_blank" rel="noopener noreferrer">Instagram</a> : "Instagramなし"}・
                        <a href={mapLink(sh)} target="_blank" rel="noopener noreferrer">地図</a>
                      </div>
                    )}
                  </td>
                </tr>
                );
              })}</tbody>
            </table>
          </div>
          <details style={{ marginTop: 8 }}>
            <summary className="small muted">取引先の削除</summary>
            <p className="small muted">{orderCount ? `注文が ${orderCount} 件あるため削除できません。先に注文を削除してください。` : "テストで作った取引先などを消すときに使います。店舗もいっしょに消え、内容は作業ログに残ります。"}</p>
            {!orderCount && (
              <ActionForm action={deleteCustomerAction} confirm={`取引先「${c.storeName}」と店舗${c.shops.length}件を削除します。元に戻せません。本当に削除しますか？`}>
                <input type="hidden" name="id" value={c.id} />
                <button style={{ background: "var(--red)", borderColor: "var(--red)", color: "#fff" }}>この取引先を削除する</button>
              </ActionForm>
            )}
          </details>
        </div>
        );
      })}
      <p className="small muted">新規の取引先は、LINEで話しかけると届く登録フォーム（/register）から申請されるほか、「取引先を登録」から管理画面で直接登録できます。LINE未連携の取引先は、トークで「連携 ＋コード」を送ってもらうと紐づきます。「公式サイトに載せる」を ON にした店舗は、LPの「飲めるお店」に表示されます（公開API <a href="/api/public/stores">/api/public/stores</a>。担当者・電話・メールは出しません）。</p>
    </>
  );
}
