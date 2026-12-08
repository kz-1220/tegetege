"use client";
import { useActionState, useState } from "react";
import { registerAction, type RegisterState } from "./actions";
import { PREFECTURES } from "@/lib/registration";

const init: RegisterState = { errors: [], done: false, input: null };

export function RegisterForm({ token, termsUrl, conditions, liffId }: { token: string; termsUrl: string; conditions: string[]; liffId: string }) {
  const [state, action, pending] = useActionState(registerAction, init);
  const [count, setCount] = useState(state.input?.shops.length ?? 1);
  const v = state.input;
  if (state.done) {
    return (
      <div className="ship">
        <div className="to">申請を受け付けました</div>
        <p>審査中です。承認しましたらLINEでお知らせします。この画面は閉じてください。</p>
        {liffId && <p className="small muted">（LINEアプリ内で開いている場合は左上の × で閉じられます）</p>}
      </div>
    );
  }
  const F = (name: keyof NonNullable<RegisterState["input"]>, label: string, type = "text", req = true, ph = "") => (
    <div className="field" key={name}><label>{label}{req && <span style={{ color: "var(--red)" }}> *</span>}
      <input name={name} type={type} placeholder={ph} defaultValue={v ? String(v[name] ?? "") : ""} style={{ width: "100%" }} /></label></div>
  );
  return (
    <form action={action} key={state.errors.join("|")}>
      <input type="hidden" name="token" value={token} />
      <input type="hidden" name="shopCount" value={count} />
      {state.errors.length > 0 && <div className="error">{state.errors.map((e) => <div key={e}>・{e}</div>)}</div>}
      <div className="ship">
        <div className="to">会社情報</div>
        {F("companyName", "会社名（屋号）", "text", true, "")}
        {F("companyKana", "会社名カナ", "text", true, "カブシキガイシャナニワスミビ")}
        {F("representative", "代表者名", "text", true, "")}
        {F("contactName", "ご担当者名", "text", true, "")}
        {F("contactPhone", "ご担当者の電話", "tel", true, "")}
        {F("contactEmail", "ご担当者メール", "email", true, "")}
        {F("billingEmail", "請求書送付先メール（空欄ならご担当者メール）", "email", false, "")}
        {F("invoiceRegNo", "適格請求書発行事業者登録番号（お持ちの場合）", "text", false, "T1234567890123")}
        {F("transferKana", "振込名義（カナ）※お振込で表示される名義", "text", true, "カ）ナニワスミビ")}
        {F("monthlyVolume", "月間取引予定数（720ml換算・本）", "number", true, "")}
      </div>
      {Array.from({ length: count }, (_, i) => {
        const sv = v?.shops[i];
        return (
          <div className="ship" key={i}>
            <div className="to">店舗 {i + 1}</div>
            <div className="field"><label>店舗名 *<input name={`shop${i}.name`} defaultValue={sv?.name} style={{ width: "100%" }} /></label></div>
            <div className="grid cols-2">
              <label>郵便番号 *<input name={`shop${i}.postalCode`} defaultValue={sv?.postalCode} inputMode="numeric" placeholder="530-0001" style={{ width: "100%" }} /></label>
              <label>都道府県 *<select name={`shop${i}.prefecture`} defaultValue={sv?.prefecture ?? "大阪府"} style={{ width: "100%" }}>
                {PREFECTURES.map((p) => <option key={p}>{p}</option>)}</select></label>
            </div>
            <div className="field"><label>住所（市区町村以降） *<input name={`shop${i}.address`} defaultValue={sv?.address} style={{ width: "100%" }} /></label></div>
            <div className="field"><label>店舗電話 *<input name={`shop${i}.phone`} type="tel" defaultValue={sv?.phone} style={{ width: "100%" }} /></label></div>
            <label className="check"><input type="checkbox" name={`shop${i}.isDelivery`} defaultChecked={sv?.isDelivery ?? true} /> 配送先として使う</label>
            <label className="check"><input type="checkbox" name={`shop${i}.listingConsent`} defaultChecked={sv?.listingConsent ?? false} /> TEGETEGEの取扱店としてWebサイトに掲載してよい（店名・地域）</label>
          </div>
        );
      })}
      <p style={{ display: "flex", gap: 8 }}>
        <button type="button" className="secondary" onClick={() => setCount(count + 1)}>＋ 店舗を追加</button>
        {count > 1 && <button type="button" className="secondary" onClick={() => setCount(count - 1)}>− 最後の店舗を削除</button>}
      </p>
      <div className="ship">
        <div className="to">お取引開始の特典</div>
        <p className="small">お取引開始の特典として、試飲用の720mlボトルを1本、無料でお渡しします。※すでに試飲用ボトルをお渡しした方は対象外となります。</p>
        <div className="to">取引条件</div>
        <ul className="small" style={{ paddingLeft: 18 }}>{conditions.map((c) => <li key={c}>{c}</li>)}</ul>
        <p className="small"><a href={termsUrl} target="_blank">お取引条件の全文</a></p>
        <label className="check"><input type="checkbox" name="agreeTerms" defaultChecked={v?.agreeTerms ?? false} /> 上記の取引条件に同意します *</label>
        <label className="check"><input type="checkbox" name="confirmBusiness" defaultChecked={v?.confirmBusiness ?? false} /> 飲食店等の事業者として取引します *</label>
        <label className="check"><input type="checkbox" name="confirmAdult" defaultChecked={v?.confirmAdult ?? false} /> 注文者は20歳以上です *</label>
        <p className="small muted">20歳未満の者の飲酒は法律で禁止されています。</p>
      </div>
      <button disabled={pending} style={{ width: "100%", padding: 12 }}>{pending ? "送信中…" : "登録を申請する"}</button>
    </form>
  );
}
