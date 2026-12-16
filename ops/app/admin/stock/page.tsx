import { ActionForm } from "../../action-form";
import { getStore } from "@/lib/store";
import { PRODUCTS, type ProductCode } from "@/lib/types";
import { stockLevels } from "@/lib/stock";
import { formatJa, todayJST } from "@/lib/dates";
import { Sample, ErrorBox, StatusBadge, itemsText } from "../../ui";
import { addReceiptAction, editReceiptAction, deleteReceiptAction } from "../../actions";

export default async function Stock({ searchParams }: { searchParams: Promise<{ error?: string; edit?: string }> }) {
  const { error, edit } = await searchParams;
  const store = getStore();
  const [receipts, orders, s] = await Promise.all([store.listReceipts(), store.listOrders(), store.getSettings()]);
  const levels = stockLevels(receipts, orders);
  const reservedOrders = orders.filter((o) => o.stockReserved && ["入金待ち", "入金確認済", "出荷待ち", "要確認"].includes(o.status));
  return (
    <>
      <h1>TT在庫</h1>
      <ErrorBox error={error} />
      <div className="grid cols-2">
        {(["720", "1800"] as ProductCode[]).map((p) => (
          <div className="card" key={p}>
            <b>{PRODUCTS[p]}</b>
            <div className="grid cols-4" style={{ marginTop: 8 }}>
              <div className="stat"><div className="label">入荷累計</div><div className="value">{levels[p].received}</div></div>
              <div className="stat"><div className="label">出荷済み</div><div className="value">{levels[p].allocated - levels[p].reserved}</div></div>
              <div className="stat"><div className="label">引当中</div><div className="value">{levels[p].reserved}</div></div>
              <div className="stat"><div className="label">利用可能</div><div className="value" style={{ color: levels[p].available <= 0 ? "var(--red)" : undefined }}>{levels[p].available}</div></div>
            </div>
            <div className="small muted">本（= {(levels[p].available / s.bottlesPerCase[p]).toFixed(1)}ケース）</div>
          </div>
        ))}
      </div>
      <ActionForm action={addReceiptAction} className="card">
        <h2 style={{ marginTop: 0 }}>入荷を記録</h2>
        <div className="inline">
          <select name="product"><option value="720">720ml</option><option value="1800">1,800ml</option></select>
          <label>本数（棚卸しの調整はマイナス）<input type="number" name="quantity" required min={-100000} max={100000} style={{ width: 120 }} /></label>
          <label>入荷日<input type="date" name="receivedOn" defaultValue={todayJST()} max={todayJST()} /></label>
          <textarea name="note" rows={1} placeholder="メモ（ロット等）" />
          <button>記録</button>
        </div>
      </ActionForm>
      <div>
        <div>
          <h2>入荷履歴</h2>
          <div className="table-wrap"><table>
            <thead><tr><th>入荷日</th><th>商品</th><th className="num">本数</th><th>メモ</th><th></th></tr></thead>
            <tbody>{[...receipts].sort((a, b) => b.receivedOn.localeCompare(a.receivedOn)).map((r) => r.id === edit ? (
              <tr key={r.id}><td colSpan={5} style={{ background: "#fffbea" }}>
                <ActionForm action={editReceiptAction}>
                  <input type="hidden" name="id" value={r.id} />
                  <div className="inline">
                    <label>入荷日<input type="date" name="receivedOn" defaultValue={r.receivedOn} max={todayJST()} required /></label>
                    <label>商品<select name="product" defaultValue={r.product}><option value="720">720ml</option><option value="1800">1,800ml</option></select></label>
                    <label>本数<input type="number" name="quantity" defaultValue={r.quantity} min={-100000} max={100000} required style={{ width: 100 }} /></label>
                  </div>
                  <label style={{ display: "block", marginTop: 6 }}>メモ<textarea name="note" rows={2} defaultValue={r.note} style={{ width: "100%" }} /></label>
                  <div style={{ display: "flex", gap: 8, marginTop: 8 }}><button>保存</button><a className="btn secondary" href="/admin/stock">やめる</a></div>
                </ActionForm>
                <ActionForm action={deleteReceiptAction} confirm={`この入荷履歴（${r.receivedOn} ${PRODUCTS[r.product]} ${r.quantity}本）を削除します。在庫の数が変わります。元に戻せません。本当に削除しますか？`} style={{ marginTop: 10, paddingTop: 8, borderTop: "1px dashed var(--line)" }}>
                  <input type="hidden" name="id" value={r.id} />
                  <button style={{ background: "var(--red)", borderColor: "var(--red)", color: "#fff" }}>この入荷履歴を削除</button>
                  <span className="small muted">　削除・修正の内容は作業ログに残ります。</span>
                </ActionForm>
              </td></tr>
            ) : (
              <tr key={r.id}><td>{formatJa(r.receivedOn)}</td><td>{PRODUCTS[r.product]}</td><td className="num" style={{ color: r.quantity < 0 ? "var(--red)" : undefined }}>{r.quantity}</td>
                <td style={{ whiteSpace: "pre-wrap" }}>{r.note} <Sample on={r.sample} /></td>
                <td style={{ width: 1 }}><a className="btn secondary" style={{ padding: "3px 12px", whiteSpace: "nowrap" }} href={`/admin/stock?edit=${r.id}`}>編集</a></td></tr>
            ))}{!receipts.length && <tr><td colSpan={5} className="muted">まだありません</td></tr>}</tbody>
          </table></div>
        </div>
        <div>
          <h2>引当中の注文</h2>
          <div className="table-wrap"><table>
            <thead><tr><th>注文</th><th>内容</th><th>状態</th></tr></thead>
            <tbody>{reservedOrders.map((o) => (
              <tr key={o.id}><td><a href={`/admin/orders/${o.id}`}>{o.orderNo}</a></td><td>{itemsText(o.items)}</td><td><StatusBadge s={o.status} /></td></tr>
            ))}{!reservedOrders.length && <tr><td colSpan={3} className="muted">なし</td></tr>}</tbody>
          </table></div>
        </div>
      </div>
    </>
  );
}
