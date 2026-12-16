import { ActionForm } from "../../action-form";
import { getStore } from "@/lib/store";
import { PRODUCTS } from "@/lib/types";
import { formatJa, todayJST } from "@/lib/dates";
import { kuraShipAction } from "../../actions";
import { kuraVisibleInstructions } from "@/lib/orders";
import { ErrorBox, Sample } from "../../ui";

/** 出荷指示（酒造直送）。酒造と共有の画面：価格・売上は出さない */
export default async function Shipping({ searchParams }: { searchParams: Promise<{ error?: string; tab?: string }> }) {
  const { error, tab } = await searchParams;
  const store = getStore();
  const [instructions, orders] = await Promise.all([kuraVisibleInstructions(store), store.listOrders()]);
  const timeOf = new Map(orders.map((o) => [o.id, o.desiredTime ?? null]));
  const open = instructions.filter((i) => i.status === "未発送").sort((a, b) => (a.requestedDate ?? "").localeCompare(b.requestedDate ?? ""));
  const done = instructions.filter((i) => i.status === "発送済み").sort((a, b) => (b.shippedOn ?? "").localeCompare(a.shippedOn ?? "")).slice(0, 30);
  const t = tab === "done" ? "done" : "open";
  return (
    <>
      <h1>出荷指示（酒造直送）</h1>
      <ErrorBox error={error} />
      <p className="small muted" style={{ marginTop: -8 }}>入金が確認できた酒造直送の注文です。発送したら発送日と伝票番号を入れてください（お客様にLINEで知らせます）。酒造の瓶詰め在庫から先に出し、足りない分は原酒から出したものとして記録します。</p>
      <div className="filters">
        <a href="/admin/shipping" className={t === "open" ? "on" : ""}>未発送 {open.length}</a>
        <a href="/admin/shipping?tab=done" className={t === "done" ? "on" : ""}>発送済み</a>
      </div>
      <div className="ship-grid">
        {t === "open" && (open.length ? open.map((i) => (
          <div className="ship card" key={i.id}>
            <div className="small muted">納品書 {i.deliveryNoteRef} <Sample on={i.sample} /></div>
            <div className="to">{i.shipToName} 様</div>
            <dl>
              <dt>お届け希望</dt><dd><b>{formatJa(i.requestedDate)}</b>着{timeOf.get(i.orderId) ? <>　<b>{timeOf.get(i.orderId)}</b></> : null}</dd>
              <dt>商品</dt><dd>{i.items.map((it) => <div key={it.product}>{PRODUCTS[it.product]} × <b>{it.quantity}本</b></div>)}</dd>
              <dt>住所</dt><dd>{i.shipToAddress}</dd>
              <dt>電話</dt><dd><a href={`tel:${i.shipToPhone}`}>{i.shipToPhone}</a></dd>
            </dl>
            <ActionForm action={kuraShipAction} confirm="発送済みにして、お客様にLINEでお知らせします。よろしいですか？">
              <input type="hidden" name="id" value={i.id} />
              <label>発送日<input type="date" name="shipDate" defaultValue={todayJST()} max={todayJST()} required /></label>
              <label>伝票番号<input name="trackingNo" inputMode="numeric" required /></label>
              <button>発送済みにする（お客様へLINE通知）</button>
            </ActionForm>
          </div>
        )) : <p className="muted">未発送の出荷指示はありません。</p>)}
        {t === "done" && (done.length ? done.map((i) => (
          <div className="ship card" key={i.id}>
            <div className="small muted">納品書 {i.deliveryNoteRef} <Sample on={i.sample} /></div>
            <div className="to">{i.shipToName} 様</div>
            <div className="small">{i.items.map((it) => `${PRODUCTS[it.product]}×${it.quantity}本`).join("、")}</div>
            <div className="small">発送 {formatJa(i.shippedOn)} ／ 伝票 {i.trackingNo}</div>
          </div>
        )) : <p className="muted">まだありません。</p>)}
      </div>
    </>
  );
}
