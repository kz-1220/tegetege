import type { Shop } from "@/lib/types";
import { SHOP_CATEGORIES } from "@/lib/types";
import { PREFECTURES } from "@/lib/registration";
import { PhotoInput } from "../photo-input";

const Req = () => <span style={{ color: "var(--red)" }}> *</span>;

/** 店舗の入力欄（既存＋空の追加枠）。空の追加枠は保存時に無視される */
export function ShopRows({ shops, blank = 1 }: { shops: Shop[]; blank?: number }) {
  const rows: (Shop | null)[] = [...shops, ...Array.from({ length: blank }, () => null)];
  return (
    <>
      <input type="hidden" name="shopCount" value={rows.length} />
      <p className="small muted"><span style={{ color: "var(--red)" }}>*</span> は入力する店舗では必須です。空の追加枠は無視されます。住所を「大阪府〜」から入力すれば都道府県は自動で入ります。配送先には少なくとも1店舗チェックしてください。</p>
      {rows.map((s, i) => (
        <fieldset key={s?.id ?? `new${i}`} className="card" style={{ margin: "8px 0", padding: 12 }}>
          <legend className="small"><b>{s ? `店舗${i + 1}` : "店舗を追加（使う場合だけ入力）"}</b></legend>
          <input type="hidden" name={`shop${i}.id`} value={s?.id ?? ""} />
          <div className="grid cols-4">
            <label>店舗名<Req /><input name={`shop${i}.name`} defaultValue={s?.name ?? ""} style={{ width: "100%" }} /></label>
            <label>郵便番号<input name={`shop${i}.postalCode`} defaultValue={s?.postalCode ?? ""} placeholder="530-0001" style={{ width: "100%" }} /></label>
            <label>都道府県<Req /><select name={`shop${i}.prefecture`} defaultValue={s?.prefecture ?? ""} style={{ width: "100%" }}><option value="">選んでください</option>{PREFECTURES.map((p) => <option key={p}>{p}</option>)}</select></label>
            <label>電話<input name={`shop${i}.phone`} defaultValue={s?.phone ?? ""} style={{ width: "100%" }} /></label>
          </div>
          <label style={{ display: "block", marginTop: 6 }}>住所（市区町村以降）<Req /><input name={`shop${i}.address`} defaultValue={s?.address ?? ""} style={{ width: "100%" }} /></label>
          <div className="inline" style={{ marginTop: 6 }}>
            <label className="check"><input type="checkbox" name={`shop${i}.isDelivery`} defaultChecked={s ? s.isDelivery : i === 0} /> 配送先として使う</label>
            <label className="check"><input type="checkbox" name={`shop${i}.listingConsent`} defaultChecked={s?.listingConsent ?? false} /> 公式サイト・インスタへの掲載に同意あり</label>
            {s && <label className="check"><input type="checkbox" name={`shop${i}.remove`} /> この店舗を削除</label>}
          </div>
          <details style={{ marginTop: 6 }} open={!!s && s.listingConsent}>
            <summary className="small"><b>公式サイト「飲めるお店」の掲載内容</b>（業態を入れると「公式サイトに載せる」を ON にできます）</summary>
            <div className="grid cols-2" style={{ marginTop: 6 }}>
              <label>店名（表示用・空欄なら店舗名）<input name={`shop${i}.displayName`} defaultValue={s?.displayName ?? ""} style={{ width: "100%" }} /></label>
              <label>業態<select name={`shop${i}.category`} defaultValue={s?.category ?? ""} style={{ width: "100%" }}><option value="">選んでください</option>{SHOP_CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select></label>
              <label>Instagram URL<input name={`shop${i}.instagramUrl`} defaultValue={s?.instagramUrl ?? ""} placeholder="https://www.instagram.com/お店のID/" style={{ width: "100%" }} /></label>
              <label>Googleマップ URL（空欄なら住所から自動）<input name={`shop${i}.mapUrl`} defaultValue={s?.mapUrl ?? ""} placeholder="https://maps.app.goo.gl/..." style={{ width: "100%" }} /></label>
            </div>
            <div style={{ marginTop: 6 }}><span className="small">写真（任意・1枚）</span><PhotoInput name={`shop${i}`} current={s?.photoUrl} /></div>
          </details>
        </fieldset>
      ))}
    </>
  );
}
