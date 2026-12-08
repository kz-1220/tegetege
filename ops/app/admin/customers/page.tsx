import { getStore } from "@/lib/store";
import { prefectureOf } from "@/lib/routing";
import { Sample, ErrorBox, itemsText } from "../../ui";
import { approveCustomerAction, saveCustomerAction } from "../../actions";

export default async function Customers({ searchParams }: { searchParams: Promise<{ error?: string; edit?: string }> }) {
  const { error, edit } = await searchParams;
  const customers = await getStore().listCustomers();
  const pending = customers.filter((c) => !c.approved);
  const editing = customers.find((c) => c.id === edit);
  const q = (p: "720" | "1800") => editing?.usualItems.find((i) => i.product === p)?.quantity ?? 0;
  return (
    <>
      <h1>顧客</h1>
      <ErrorBox error={error} />
      {pending.length > 0 && <div className="notice">承認待ちの登録申請が {pending.length} 件あります。</div>}
      {editing && (
        <form action={saveCustomerAction} className="card">
          <h2 style={{ marginTop: 0 }}>編集: {editing.storeName}</h2>
          <input type="hidden" name="id" value={editing.id} />
          <div className="grid cols-2">
            <label>店名<input name="storeName" defaultValue={editing.storeName} style={{ width: "100%" }} /></label>
            <label>ご担当<input name="contactName" defaultValue={editing.contactName} style={{ width: "100%" }} /></label>
            <label>電話<input name="phone" defaultValue={editing.phone} style={{ width: "100%" }} /></label>
            <label>郵便番号<input name="postalCode" defaultValue={editing.postalCode} style={{ width: "100%" }} /></label>
            <label>振込名義カナ（照合用）<input name="kanaName" defaultValue={editing.kanaName} style={{ width: "100%" }} /></label>
            <label>バーチャル口座番号<input name="virtualAccount" defaultValue={editing.virtualAccount ?? ""} style={{ width: "100%" }} /></label>
          </div>
          <div className="field"><label>住所（都道府県から）<input name="address" defaultValue={editing.address} style={{ width: "100%" }} /></label></div>
          <div className="inline field">
            <label>いつもの 720ml（本）<input type="number" name="u720" min={0} defaultValue={q("720")} style={{ width: 90 }} /></label>
            <label>いつもの 1,800ml（本）<input type="number" name="u1800" min={0} defaultValue={q("1800")} style={{ width: 90 }} /></label>
          </div>
          <div className="field"><label>メモ<textarea name="note" rows={2} defaultValue={editing.note} /></label></div>
          <button>保存</button> <a className="btn secondary" href="/admin/customers">閉じる</a>
        </form>
      )}
      <div className="table-wrap">
        <table>
          <thead><tr><th>店名</th><th>住所</th><th>連絡先</th><th>いつもの</th><th>確認事項</th><th>状態</th><th></th></tr></thead>
          <tbody>
            {customers.map((c) => (
              <tr key={c.id}>
                <td>{c.storeName} <Sample on={c.sample} /><br /><span className="small muted">{c.kanaName}{c.virtualAccount && ` ／ 口座 ${c.virtualAccount}`}</span></td>
                <td>〒{c.postalCode} {c.address}<br /><span className="small muted">{prefectureOf(c.address) ?? "都道府県不明"}</span></td>
                <td>{c.phone}<br /><span className="small muted">{c.contactName}</span></td>
                <td className="small">{c.usualItems.length ? itemsText(c.usualItems) : "—"}</td>
                <td className="small">{c.isBusiness ? "✓ 事業者" : "✗ 事業者未確認"}<br />{c.isAdultConfirmed ? "✓ 20歳以上" : "✗ 年齢未確認"}</td>
                <td>{c.approved ? <span className="badge b-入金確認済">承認済み</span> : <span className="badge b-承認待ち">審査中</span>}</td>
                <td style={{ whiteSpace: "nowrap" }}>
                  {!c.approved && c.isBusiness && c.isAdultConfirmed && (
                    <form action={approveCustomerAction} style={{ display: "inline" }}><input type="hidden" name="id" value={c.id} /><button>承認</button></form>
                  )}{" "}
                  <a className="btn secondary" href={`/admin/customers?edit=${c.id}`}>編集</a>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="small muted">新規顧客はLINEで「登録」から始まるメッセージを送り、事業者・20歳以上の確認ボタンを押すと申請されます。</p>
    </>
  );
}
