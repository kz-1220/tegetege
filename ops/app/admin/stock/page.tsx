import { ActionForm } from "../../action-form";
import { getStore } from "@/lib/store";
import { viewerRole } from "@/lib/auth";
import { PRODUCTS, STOCK_LOCATIONS, type ProductCode, type StockLocation, type StockTransfer } from "@/lib/types";
import { onHandByLocation, locOf, shipFromOf } from "@/lib/stock";
import { formatJa, todayJST } from "@/lib/dates";
import { Sample, ErrorBox, StatusBadge, itemsText } from "../../ui";
import {
  addReceiptAction, setCountAction, editReceiptAction, deleteReceiptAction, createTransferAction, shipTransferAction, arriveTransferAction, cancelTransferAction,
} from "../../actions";

const P: ProductCode[] = ["720", "1800"];
const n = (x: number) => x.toLocaleString("ja-JP");
const its = (t: StockTransfer) => t.items.map((i) => `${PRODUCTS[i.product]} ${n(i.quantity)}本`).join("・");
const LOC_NOTE: Record<StockLocation, string> = { 酒造: "瓶詰めして酒造に置いてある分", 福岡: "TTの福岡の倉庫", 大阪: "TTの大阪の倉庫" };
/** 「在庫を動かす」のボタン */
const DOS = [
  { key: "bottle", label: "瓶詰めした", hint: "酒造で瓶に詰めた", kura: true },
  { key: "move", label: "移動の予定を入れる", hint: "酒造→倉庫 など", kura: true },
  { key: "arrive", label: "倉庫に届いた", hint: "予定なしで入荷だけ記録", kura: false },
  { key: "count", label: "本数を直す", hint: "棚卸し・数え直し", kura: true },
];

/** 在庫（瓶詰め済み）：酒造・福岡・大阪の本数と、場所の間の移動の予定。酒造と共有の画面 */
export default async function Stock({ searchParams }: { searchParams: Promise<{ error?: string; edit?: string; loc?: string; do?: string }> }) {
  const { error, edit, loc, do: act } = await searchParams;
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
      <p className="small muted" style={{ marginTop: -8 }}>瓶に詰めた商品が、どこに何本あるか。瓶に詰める前の原酒は <a href="/admin/production">仕込み計画</a> で見られます。</p>

      <div className="table-wrap stock-now"><table>
        <thead><tr><th>場所</th><th className="num">720ml</th><th className="num">1,800ml</th><th></th></tr></thead>
        <tbody>
          {STOCK_LOCATIONS.map((l) => (
            <tr key={l}>
              <td><b>{l}</b><div className="small muted">{LOC_NOTE[l]}</div></td>
              {P.map((p) => <td key={p} className="num"><b className="big">{n(h[l][p])}</b> 本{h[l].levels[p].reserved > 0 && <div className="small muted">うち発送待ちの注文 {n(h[l].levels[p].reserved)}本</div>}</td>)}
              <td className="small muted">{l === "酒造" ? "瓶詰めすると増えます" : "酒造から届くと増え、注文を発送すると減ります"}</td>
            </tr>
          ))}
          {(h.inTransit["720"] > 0 || h.inTransit["1800"] > 0) && (
            <tr><td><b>移動中</b><div className="small muted">発送済み・まだ届いていない</div></td>{P.map((p) => <td key={p} className="num"><b className="big">{n(h.inTransit[p])}</b> 本</td>)}<td /></tr>
          )}
        </tbody>
      </table></div>

      {open.length > 0 && (
        <div className="card">
          <h2 style={{ marginTop: 0 }}>移動の予定</h2>
          <div className="table-wrap"><table>
            <thead><tr><th>移動</th><th>本数</th><th>発送予定</th><th>到着予定</th><th>状態</th><th>メモ</th><th>操作</th></tr></thead>
            <tbody>{open.map((t) => (
              <tr key={t.id}>
                <td><b>{t.from} → {t.to}</b></td><td>{its(t)}</td>
                <td>{formatJa(t.shippedOn ?? t.plannedDate)}{t.shippedOn ? <span className="small muted">（発送済）</span> : null}</td>
                <td>{formatJa(t.arrivalDate)}</td>
                <td><span className={`badge ${t.status === "発送済み" ? "b-入金確認済" : "b-要確認"}`}>{t.status === "予定" ? "まだ発送していない" : "移動中"}</span></td>
                <td className="small" style={{ whiteSpace: "pre-wrap" }}>{t.note}</td>
                <td>
                  <ActionForm action={t.status === "予定" ? shipTransferAction : arriveTransferAction} className="inline"
                    confirm={t.status === "予定" ? `${t.from}から ${its(t)} を発送しましたか？ ${t.from}の在庫が減ります。` : `${t.to}に ${its(t)} が届きましたか？ ${t.to}の在庫が増えます。`}>
                    <input type="hidden" name="id" value={t.id} />
                    <input type="date" name="day" defaultValue={today} max={today} required style={{ width: 140 }} />
                    <button>{t.status === "予定" ? "発送した" : "届いた"}</button>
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
        </div>
      )}

      <div className="card">
        <h2 style={{ marginTop: 0 }}>在庫を動かす</h2>
        <div className="do-tabs">
          {DOS.filter((d) => admin || d.kura).map((d) => (
            <a key={d.key} href={`/admin/stock?do=${d.key}#do`} className={act === d.key ? "on" : ""}><b>{d.label}</b><small>{d.hint}</small></a>
          ))}
        </div>
        <div id="do">
          {act === "bottle" && (
            <ActionForm action={addReceiptAction} className="do-form">
              <p className="small muted">酒造で瓶に詰めた本数を入れます。酒造の在庫が増え、その分の原酒の残量が減ります。</p>
              <input type="hidden" name="location" value="酒造" />
              <div className="inline">
                <label>商品<select name="product"><option value="720">720ml</option><option value="1800">1,800ml</option></select></label>
                <label>詰めた本数<input type="number" name="quantity" required min={1} max={100000} style={{ width: 110 }} /></label>
                <label>日付<input type="date" name="receivedOn" defaultValue={today} max={today} /></label>
                <label>メモ<input name="note" placeholder="ロットなど（任意）" style={{ width: 200 }} /></label>
              </div>
              <p><button>瓶詰めを記録</button></p>
            </ActionForm>
          )}
          {act === "move" && (
            <ActionForm action={createTransferAction} className="do-form">
              <p className="small muted">酒造から倉庫へ送るときなどに、先に予定を入れます。発送したら上の「移動の予定」で「発送した」、届いたら「届いた」を押すと、在庫の数が動きます。</p>
              <div className="inline">
                <label>どこから<select name="from" defaultValue="酒造">{(admin ? STOCK_LOCATIONS : (["酒造"] as StockLocation[])).map((l) => <option key={l}>{l}</option>)}</select></label>
                <label>どこへ<select name="to" defaultValue="大阪">{STOCK_LOCATIONS.filter((l) => l !== "酒造").map((l) => <option key={l}>{l}</option>)}</select></label>
                <label>720ml（本）<input type="number" name="q720" min={0} max={100000} style={{ width: 100 }} /></label>
                <label>1,800ml（本）<input type="number" name="q1800" min={0} max={100000} style={{ width: 100 }} /></label>
                <label>発送予定日<input type="date" name="plannedDate" defaultValue={today} required /></label>
                <label>到着予定日<input type="date" name="arrivalDate" /></label>
              </div>
              <label style={{ display: "block", marginTop: 6 }}>メモ<input name="note" placeholder="便名・送り状番号など（任意）" style={{ width: "100%" }} /></label>
              <p><button>移動の予定を入れる</button></p>
            </ActionForm>
          )}
          {act === "arrive" && admin && (
            <ActionForm action={addReceiptAction} className="do-form">
              <p className="small muted">移動の予定を入れずに、酒造から倉庫に届いた分をそのまま記録します。届いた倉庫の在庫が増え、酒造の在庫（足りなければ原酒）が減ります。</p>
              <div className="inline">
                <label>届いた倉庫<select name="location" defaultValue="大阪">{(["福岡", "大阪"] as StockLocation[]).map((l) => <option key={l}>{l}</option>)}</select></label>
                <label>商品<select name="product"><option value="720">720ml</option><option value="1800">1,800ml</option></select></label>
                <label>届いた本数<input type="number" name="quantity" required min={1} max={100000} style={{ width: 110 }} /></label>
                <label>届いた日<input type="date" name="receivedOn" defaultValue={today} max={today} /></label>
                <label>メモ<input name="note" placeholder="任意" style={{ width: 180 }} /></label>
              </div>
              <p><button>入荷を記録</button></p>
            </ActionForm>
          )}
          {act === "count" && (
            <ActionForm action={setCountAction} className="do-form">
              <p className="small muted">数えた本数（正しい本数）を入れると、今の数との差を記録して直します。原酒の残量は変わりません。</p>
              <div className="inline">
                <label>場所<select name="location" defaultValue={admin ? "大阪" : "酒造"}>{locs.map((l) => <option key={l}>{l}</option>)}</select></label>
                <label>商品<select name="product"><option value="720">720ml</option><option value="1800">1,800ml</option></select></label>
                <label>正しい本数<input type="number" name="count" required min={0} max={1000000} style={{ width: 110 }} /></label>
                <label>数えた日<input type="date" name="day" defaultValue={today} max={today} /></label>
                <label>メモ<input name="note" placeholder="任意" style={{ width: 180 }} /></label>
              </div>
              <p><button>本数を直す</button></p>
            </ActionForm>
          )}
          {!act && <p className="small muted" style={{ margin: 0 }}>上のボタンから、やりたいことを選んでください。</p>}
        </div>
        {done.length > 0 && (
          <details style={{ marginTop: 8 }}>
            <summary className="small muted">終わった移動（最近20件）</summary>
            <div className="table-wrap"><table>
              <thead><tr><th>移動</th><th>本数</th><th>発送</th><th>到着</th><th>状態</th></tr></thead>
              <tbody>{done.map((t) => <tr key={t.id}><td>{t.from} → {t.to}</td><td>{its(t)}</td><td>{formatJa(t.shippedOn)}</td><td>{formatJa(t.arrivedOn)}</td><td>{t.status}</td></tr>)}</tbody>
            </table></div>
          </details>
        )}
      </div>

      <details className="card" open={!!edit || !!loc}>
      <summary><b>在庫の動きの記録（履歴）</b> <span className="small muted">いつ・どこで・何本増えた／減ったか</span></summary>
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
      </details>

      {admin && reservedOrders.length > 0 && (
        <>
          <h2>発送待ちの注文（倉庫から出す予定の分）</h2>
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
