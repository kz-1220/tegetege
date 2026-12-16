import { ActionForm } from "../../action-form";
import { getStore } from "@/lib/store";
import { PRODUCTS, type ProductCode } from "@/lib/types";
import { stockLevels } from "@/lib/stock";
import { formatJa, todayJST } from "@/lib/dates";
import { Sample, ErrorBox, StatusBadge, itemsText } from "../../ui";
import { addReceiptAction } from "../../actions";

export default async function Stock({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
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
      <div className="grid cols-2">
        <div>
          <h2>入荷履歴</h2>
          <div className="table-wrap"><table>
            <thead><tr><th>入荷日</th><th>商品</th><th className="num">本数</th><th>メモ</th></tr></thead>
            <tbody>{[...receipts].reverse().map((r) => (
              <tr key={r.id}><td>{formatJa(r.receivedOn)}</td><td>{PRODUCTS[r.product]}</td><td className="num">{r.quantity}</td><td style={{ whiteSpace: "pre-wrap" }}>{r.note} <Sample on={r.sample} /></td></tr>
            ))}</tbody>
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
