import { ActionForm } from "../../action-form";
import { getStore } from "@/lib/store";
import { viewerRole } from "@/lib/auth";
import { PRODUCTS, STOCK_LOCATIONS, type ProductCode, type StockLocation, type StockTransfer } from "@/lib/types";
import { onHandByLocation, locOf, shipFromOf } from "@/lib/stock";
import { formatJa, todayJST } from "@/lib/dates";
import { Sample, ErrorBox, StatusBadge, itemsText } from "../../ui";
import {
  addReceiptAction, editReceiptAction, deleteReceiptAction, createTransferAction, shipTransferAction, arriveTransferAction, cancelTransferAction,
} from "../../actions";

const P: ProductCode[] = ["720", "1800"];
const n = (x: number) => x.toLocaleString("ja-JP");
const its = (t: StockTransfer) => t.items.map((i) => `${PRODUCTS[i.product]} ${n(i.quantity)}本`).join("・");
const LOC_NOTE: Record<StockLocation, string> = { 酒造: "瓶詰めして酒造に保管中", 福岡: "TT 福岡の倉庫", 大阪: "TT 大阪の倉庫" };

/** 在庫（瓶詰め済み）：酒造・福岡・大阪の本数と、場所の間の移動の予定。酒造と共有の画面 */
export default async function Stock({ searchParams }: { searchParams: Promise<{ error?: string; edit?: string; loc?: string }> }) {
  const { error, edit, loc } = await searchParams;
  const role = await viewerRole();
  const admin = role === "admin";
  const store = getStore();
  const [receipts, orders, transfers] = await Promise.all([store.listReceipts(), store.listOrders(), store.listTransfers()]);
  const h = onHandByLocation(receipts, orders, transfers);
  const today = todayJST();
  const open = transfers.filter((t) => t.status === "予定" || t.status === "発送済み").sort((a, b) => a.plannedDate.localeCompare(b.plannedDate));
  const done = transfers.filter((t) => t.status === "到着" || t.status === "キャンセル").slice(0, 20);
  const reservedOrders = orders.filter((o) => o.stockReserved && ["入金待ち", "入金確認済", "出荷待ち", "要確認"].includes(o.status));
  const shownReceipts = [...receipts].filter((r) => !loc || locOf(r) === loc).sort((a, b) => b.receivedOn.localeCompare(a.receivedOn));
  const locs = admin ? STOCK_LOCATIONS : (["酒造"] as StockLocation[]);
  return (
    <>
      <h1>在庫（瓶詰め済み）</h1>
      <ErrorBox error={error} />
      <p className="small muted" style={{ marginTop: -8 }}>瓶に詰めた商品が、酒造・福岡・大阪のどこに何本あるか。原酒（瓶詰め前）の残量は <a href="/admin/production">仕込み計画</a> で見られます。</p>

      <div className="grid cols-4 stock-locs">
        {STOCK_LOCATIONS.map((l) => (
          <div className="card stat" key={l} style={{ marginBottom: 0 }}>
            <div className="label">{l}<span className="muted">　{LOC_NOTE[l]}</span></div>
            {P.map((p) => (
              <div key={p} className="loc-row">
                <span>{PRODUCTS[p].replace("TEGETEGE ", "")}</span>
                <b>{n(h[l][p])}<small> 本</small></b>
                {h[l].levels[p].reserved > 0 && <span className="small muted">うち注文の引当 {n(h[l].levels[p].reserved)}</span>}
              </div>
            ))}
          </div>
        ))}
        <div className="card stat" style={{ marginBottom: 0 }}>
          <div className="label">移動中<span className="muted">　発送済み・未到着</span></div>
          {P.map((p) => <div key={p} className="loc-row"><span>{PRODUCTS[p].replace("TEGETEGE ", "")}</span><b>{n(h.inTransit[p])}<small> 本</small></b></div>)}
        </div>
      </div>

      <div className="card" style={{ marginTop: 16 }}>
        <h2 style={{ marginTop: 0 }}>移動のスケジュール</h2>
        {open.length ? (
          <div className="table-wrap"><table>
            <thead><tr><th>発送予定</th><th>到着予定</th><th>移動</th><th>本数</th><th>状態</th><th>メモ</th><th>操作</th></tr></thead>
            <tbody>{open.map((t) => (
              <tr key={t.id}>
                <td>{formatJa(t.shippedOn ?? t.plannedDate)}{t.shippedOn ? <span className="small muted">（発送済）</span> : null}</td>
                <td>{formatJa(t.arrivalDate)}</td>
                <td><b>{t.from} → {t.to}</b></td><td>{its(t)}</td>
                <td><span className={`badge ${t.status === "発送済み" ? "b-入金確認済" : "b-要確認"}`}>{t.status === "予定" ? "発送前" : "移動中"}</span></td>
                <td className="small" style={{ whiteSpace: "pre-wrap" }}>{t.note}</td>
                <td>
                  <ActionForm action={t.status === "予定" ? shipTransferAction : arriveTransferAction} className="inline"
                    confirm={t.status === "予定" ? `${t.from}から ${its(t)} を発送済みにします。${t.from}の在庫が減ります。よろしいですか？` : `${t.to}に ${its(t)} が届いたことにします。${t.to}の在庫が増えます。よろしいですか？`}>
                    <input type="hidden" name="id" value={t.id} />
                    <input type="date" name="day" defaultValue={today} max={today} required style={{ width: 140 }} />
                    <button className="secondary">{t.status === "予定" ? "発送済みにする" : "到着にする"}</button>
                  </ActionForm>
                  {t.status === "予定" && (
                    <ActionForm action={cancelTransferAction} confirm="この移動の予定を取り消します。よろしいですか？" style={{ marginTop: 4 }}>
                      <input type="hidden" name="id" value={t.id} /><button className="linkish small">予定を取り消す</button>
                    </ActionForm>
                  )}
                </td>
              </tr>
            ))}</tbody>
          </table></div>
        ) : <p className="small muted">予定している移動はありません。</p>}
        <details style={{ marginTop: 10 }} open={!open.length}>
          <summary><b>移動を予定する</b> <span className="small muted">（例：酒造 → 大阪 に 720ml 120本）</span></summary>
          <ActionForm action={createTransferAction} style={{ marginTop: 8 }}>
            <div className="inline">
              <label>移動元<select name="from" defaultValue="酒造">{STOCK_LOCATIONS.map((l) => <option key={l}>{l}</option>)}</select></label>
              <label>移動先<select name="to" defaultValue="大阪">{STOCK_LOCATIONS.filter((l) => l !== "酒造").map((l) => <option key={l}>{l}</option>)}</select></label>
              <label>720ml（本）<input type="number" name="q720" min={0} max={100000} style={{ width: 100 }} /></label>
              <label>1,800ml（本）<input type="number" name="q1800" min={0} max={100000} style={{ width: 100 }} /></label>
              <label>発送予定日<input type="date" name="plannedDate" defaultValue={today} required /></label>
              <label>到着予定日<input type="date" name="arrivalDate" /></label>
            </div>
            <label style={{ display: "block", marginTop: 6 }}>メモ<textarea name="note" rows={1} placeholder="例：便名・送り状番号など" style={{ width: "100%" }} /></label>
            <p style={{ margin: "8px 0 0" }}><button>予定を登録</button></p>
            <p className="small muted" style={{ margin: "4px 0 0" }}>「発送済み」にした時点で移動元の在庫が減り、「到着」にした時点で移動先に増えます。酒造から出す分は、瓶詰め済みの在庫から先に使い、足りない分は原酒から瓶詰めしたものとして原酒の残量を減らします。</p>
          </ActionForm>
        </details>
        {done.length > 0 && (
          <details style={{ marginTop: 8 }}>
            <summary className="small muted">完了・取り消しの移動（最近20件）</summary>
            <div className="table-wrap"><table>
              <thead><tr><th>移動</th><th>本数</th><th>発送</th><th>到着</th><th>状態</th></tr></thead>
              <tbody>{done.map((t) => <tr key={t.id}><td>{t.from} → {t.to}</td><td>{its(t)}</td><td>{formatJa(t.shippedOn)}</td><td>{formatJa(t.arrivedOn)}</td><td>{t.status}</td></tr>)}</tbody>
            </table></div>
          </details>
        )}
      </div>

      <ActionForm action={addReceiptAction} className="card">
        <h2 style={{ marginTop: 0 }}>{admin ? "在庫を記録（瓶詰め・入荷・棚卸し）" : "瓶詰めを記録"}</h2>
        <div className="inline">
          <label>場所<select name="location" defaultValue={admin ? "大阪" : "酒造"}>{locs.map((l) => <option key={l}>{l}</option>)}</select></label>
          <label>商品<select name="product"><option value="720">720ml</option><option value="1800">1,800ml</option></select></label>
          <label>本数<input type="number" name="quantity" required min={-100000} max={100000} style={{ width: 110 }} /></label>
          <label>日付<input type="date" name="receivedOn" defaultValue={today} max={today} /></label>
          <label className="check"><input type="checkbox" name="adjust" /> 棚卸しの調整（数を直すだけ）</label>
        </div>
        <textarea name="note" rows={1} placeholder="メモ（ロット等）" style={{ width: "100%", marginTop: 6 }} />
        <p style={{ margin: "8px 0 0" }}><button>記録</button></p>
        <ul className="small muted" style={{ margin: "6px 0 0", paddingLeft: "1.2em" }}>
          <li><b>酒造</b>でプラス：瓶詰め（原酒の残量が減ります）</li>
          {admin && <li><b>福岡・大阪</b>でプラス：酒造から届いた入荷（酒造の瓶詰め在庫から減らし、足りない分は原酒から）。移動の予定を登録している場合は、上の表で「到着にする」を使ってください</li>}
          <li>「棚卸しの調整」かマイナス：その場所の本数だけを直します（原酒は動きません）</li>
        </ul>
      </ActionForm>

      <h2>在庫の記録</h2>
      <div className="filters">
        <a href="/admin/stock" className={!loc ? "on" : ""}>すべて</a>
        {STOCK_LOCATIONS.map((l) => <a key={l} href={`/admin/stock?loc=${encodeURIComponent(l)}`} className={loc === l ? "on" : ""}>{l}</a>)}
      </div>
      <div className="table-wrap"><table>
        <thead><tr><th>日付</th><th>場所</th><th>商品</th><th className="num">本数</th><th>内容</th>{admin && <th></th>}</tr></thead>
        <tbody>{shownReceipts.map((r) => r.id === edit && admin ? (
          <tr key={r.id}><td colSpan={6} style={{ background: "#fffbea" }}>
            <ActionForm action={editReceiptAction}>
              <input type="hidden" name="id" value={r.id} />
              <div className="inline">
                <label>日付<input type="date" name="receivedOn" defaultValue={r.receivedOn} max={today} required /></label>
                <label>場所<select name="location" defaultValue={locOf(r)}>{STOCK_LOCATIONS.map((l) => <option key={l}>{l}</option>)}</select></label>
                <label>商品<select name="product" defaultValue={r.product}><option value="720">720ml</option><option value="1800">1,800ml</option></select></label>
                <label>本数<input type="number" name="quantity" defaultValue={r.quantity} min={-100000} max={100000} required style={{ width: 100 }} /></label>
              </div>
              <label style={{ display: "block", marginTop: 6 }}>メモ<textarea name="note" rows={2} defaultValue={r.note} style={{ width: "100%" }} /></label>
              <div style={{ display: "flex", gap: 8, marginTop: 8 }}><button>保存</button><a className="btn secondary" href="/admin/stock">やめる</a></div>
            </ActionForm>
            <ActionForm action={deleteReceiptAction} confirm={`この記録（${r.receivedOn} ${locOf(r)} ${PRODUCTS[r.product]} ${r.quantity}本）を削除します。在庫の数が変わります。元に戻せません。本当に削除しますか？`} style={{ marginTop: 10, paddingTop: 8, borderTop: "1px dashed var(--line)" }}>
              <input type="hidden" name="id" value={r.id} />
              <button className="danger">この記録を削除</button>
              <span className="small muted">　削除・修正の内容は作業ログに残ります。</span>
            </ActionForm>
          </td></tr>
        ) : (
          <tr key={r.id}><td>{formatJa(r.receivedOn)}</td><td>{locOf(r)}</td><td>{PRODUCTS[r.product]}</td>
            <td className="num" style={{ color: r.quantity < 0 ? "var(--red)" : undefined }}>{r.quantity > 0 ? "+" : ""}{n(r.quantity)}</td>
            <td style={{ whiteSpace: "pre-wrap" }}>{r.note} <Sample on={r.sample} /></td>
            {admin && <td style={{ width: 1 }}>{r.transferId ? <span className="small muted">移動</span> : <a className="btn secondary" style={{ padding: "3px 12px", whiteSpace: "nowrap" }} href={`/admin/stock?edit=${r.id}${loc ? `&loc=${encodeURIComponent(loc)}` : ""}`}>編集</a>}</td>}
          </tr>
        ))}{!shownReceipts.length && <tr><td colSpan={6} className="muted">まだありません</td></tr>}</tbody>
      </table></div>

      {admin && (
        <>
          <h2>引当中の注文（TT直送）</h2>
          <div className="table-wrap"><table>
            <thead><tr><th>注文</th><th>出荷元</th><th>内容</th><th>状態</th></tr></thead>
            <tbody>{reservedOrders.map((o) => (
              <tr key={o.id}><td><a href={`/admin/orders/${o.id}`}>{o.orderNo}</a></td><td>{shipFromOf(o)}</td><td>{itemsText(o.items)}</td><td><StatusBadge s={o.status} /></td></tr>
            ))}{!reservedOrders.length && <tr><td colSpan={4} className="muted">なし</td></tr>}</tbody>
          </table></div>
        </>
      )}
    </>
  );
}
