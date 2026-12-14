import type { Shop } from "@/lib/types";
import { PREFECTURES } from "@/lib/registration";

const Req = () => <span style={{ color: "var(--red)" }}> *</span>;

/** 店舗の入力行（既存＋空行）。空行は保存時に無視される */
export function ShopRows({ shops, blank = 2 }: { shops: Shop[]; blank?: number }) {
  const rows: (Shop | null)[] = [...shops, ...Array.from({ length: blank }, () => null)];
  return (
    <>
      <input type="hidden" name="shopCount" value={rows.length} />
      <div className="table-wrap"><table>
        <thead><tr><th>店舗名<Req /></th><th>郵便番号</th><th>都道府県<Req /></th><th>住所（市区町村以降）<Req /></th><th>電話</th><th>配送先</th><th>LP掲載可</th>{shops.length > 0 && <th>削除</th>}</tr></thead>
        <tbody>{rows.map((s, i) => (
          <tr key={s?.id ?? `new${i}`}>
            <td><input type="hidden" name={`shop${i}.id`} value={s?.id ?? ""} /><input name={`shop${i}.name`} defaultValue={s?.name ?? ""} placeholder={s ? "" : "（追加する場合）"} style={{ width: 160 }} /></td>
            <td><input name={`shop${i}.postalCode`} defaultValue={s?.postalCode ?? ""} style={{ width: 90 }} /></td>
            <td><select name={`shop${i}.prefecture`} defaultValue={s?.prefecture ?? ""}><option value="">—</option>{PREFECTURES.map((p) => <option key={p}>{p}</option>)}</select></td>
            <td><input name={`shop${i}.address`} defaultValue={s?.address ?? ""} style={{ width: 220 }} /></td>
            <td><input name={`shop${i}.phone`} defaultValue={s?.phone ?? ""} style={{ width: 120 }} /></td>
            <td><input type="checkbox" name={`shop${i}.isDelivery`} defaultChecked={s ? s.isDelivery : i === 0} /></td>
            <td><input type="checkbox" name={`shop${i}.listingConsent`} defaultChecked={s?.listingConsent ?? false} /></td>
            {shops.length > 0 && <td>{s && <input type="checkbox" name={`shop${i}.remove`} />}</td>}
          </tr>
        ))}</tbody>
      </table></div>
      <p className="small muted"><span style={{ color: "var(--red)" }}>*</span> は入力する店舗では必須です。空の行は無視されます。住所を「大阪府〜」から入力すれば都道府県は自動で入ります。配送先には少なくとも1店舗チェックしてください。</p>
    </>
  );
}
