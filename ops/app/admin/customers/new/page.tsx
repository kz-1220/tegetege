import { ActionForm } from "../../../action-form";
import { ErrorBox } from "../../../ui";
import { createCustomerAction } from "../../../actions";
import { ShopRows } from "../../shop-rows";

export default async function NewCustomer({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  const I = (name: string, label: string, req = false, ph = "") => (
    <label key={name}>{label}{req && <span style={{ color: "var(--red)" }}> *</span>}<input name={name} placeholder={ph} style={{ width: "100%" }} /></label>
  );
  return (
    <>
      <h1>取引先を登録（管理画面から）</h1>
      <p className="small muted">電話・対面・メールで受けた取引申込を登録します。LINEは未連携の状態で作られ、登録後に表示される「連携コード」をお客様にLINEで送ってもらうと紐づきます。</p>
      <ErrorBox error={error} />
      <ActionForm action={createCustomerAction}>
        <div className="card">
          <h2 style={{ marginTop: 0 }}>会社情報</h2>
          <div className="grid cols-4">
            {I("companyName", "会社名（屋号）", true)}{I("companyKana", "会社名カナ")}
            {I("representative", "代表者")}{I("contactName", "担当者")}
            {I("contactPhone", "担当者電話")}{I("contactEmail", "担当者メール")}
            {I("billingEmail", "請求書送付先メール（空欄なら担当者メール）")}{I("invoiceRegNo", "登録番号（T+13桁）", false, "T1234567890123")}
            {I("transferKana", "振込名義カナ（照合用）", true, "カ）ナニワスミビ")}{I("monthlyVolume", "月間取引予定数（本）", false, "0")}
          </div>
          <div className="field"><label>メモ<textarea name="note" rows={2} /></label></div>
        </div>
        <div className="card">
          <h2 style={{ marginTop: 0 }}>店舗</h2>
          <ShopRows shops={[]} blank={2} />
        </div>
        <div className="card">
          <label className="check"><input type="checkbox" name="confirmed" /> 取引条件への同意・飲食店等の事業者であること・ご注文者が20歳以上であることを確認した <span style={{ color: "var(--red)" }}>*</span></label>
          <label className="check"><input type="checkbox" name="approveNow" defaultChecked /> 登録と同時に取引承認する</label>
          <label className="check"><input type="checkbox" name="tasting" defaultChecked /> 取引承認時に試飲用ボトルを送る（設定で送付オンの場合）</label>
        </div>
        <button>登録</button> <a className="btn secondary" href="/admin/customers">戻る</a>
      </ActionForm>
    </>
  );
}
