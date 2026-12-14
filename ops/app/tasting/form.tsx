"use client";
import { useActionState } from "react";
import { tastingAction } from "./actions";
import type { TastingState } from "@/lib/tasting-form";
import { PREFECTURES } from "@/lib/registration";
import { SHOP_CATEGORIES } from "@/lib/types";

const init: TastingState = { errors: [], done: false, input: null };

export function TastingForm({ token }: { token: string }) {
  const [state, action, pending] = useActionState(tastingAction, init);
  const v = state.input;
  if (state.done) {
    return <div className="ship"><div className="to">お申し込みを受け付けました</div><p>内容を確認のうえ発送します。発送したらLINEでお知らせします。この画面は閉じてください。</p></div>;
  }
  const F = (name: keyof NonNullable<TastingState["input"]>, label: string, type = "text", ph = "", req = true) => (
    <div className="field" key={name}><label>{label}{req && <span style={{ color: "var(--red)" }}> *</span>}
      <input name={name} type={type} placeholder={ph} defaultValue={v ? String(v[name] ?? "") : ""} style={{ width: "100%" }} /></label></div>
  );
  return (
    <form action={action} key={state.errors.join("|")}>
      <input type="hidden" name="token" value={token} />
      {state.errors.length > 0 && <div className="error">{state.errors.map((e) => <div key={e}>・{e}</div>)}</div>}
      <div className="ship">
        <div className="to">試飲のお申し込み</div>
        <p className="small">飲食店・酒販店などの事業者様に、試飲用のTEGETEGE（720ml）を無料でお送りします（1店舗1回まで）。</p>
        {F("shopName", "店名", "text", "例: 〇〇酒場 心斎橋店")}
        <div className="field"><label>業態<span style={{ color: "var(--red)" }}> *</span>
          <select name="category" defaultValue={v?.category ?? ""} style={{ width: "100%" }}><option value="">選んでください</option>{SHOP_CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select></label></div>
        {F("contactName", "ご担当者名")}
        {F("phone", "電話番号", "tel", "06-1234-5678")}
        <div className="grid cols-2">
          <label>郵便番号<span style={{ color: "var(--red)" }}> *</span><input name="postalCode" inputMode="numeric" placeholder="530-0001" defaultValue={v?.postalCode} style={{ width: "100%" }} /></label>
          <label>都道府県<span style={{ color: "var(--red)" }}> *</span><select name="prefecture" defaultValue={v?.prefecture ?? ""} style={{ width: "100%" }}><option value="">選んでください</option>{PREFECTURES.map((p) => <option key={p}>{p}</option>)}</select></label>
        </div>
        {F("address", "住所（市区町村以降・お届け先）")}
        <div className="field"><label>ご質問・ご要望（任意）<textarea name="note" rows={3} defaultValue={v?.note} style={{ width: "100%" }} /></label></div>
        <label className="check"><input type="checkbox" name="confirmBusiness" defaultChecked={v?.confirmBusiness ?? false} /> 飲食店・酒販店などの事業者です *</label>
        <label className="check"><input type="checkbox" name="confirmAdult" defaultChecked={v?.confirmAdult ?? false} /> 20歳以上です *</label>
        <p className="small muted">20歳未満の者の飲酒は法律で禁止されています。</p>
      </div>
      <button disabled={pending} style={{ width: "100%", padding: 12 }}>{pending ? "送信中…" : "試飲を申し込む"}</button>
    </form>
  );
}
