import { requireRole } from "@/lib/auth";
import { getStore } from "@/lib/store";
import { PRODUCTS, type ProductCode } from "@/lib/types";
import { formatJa, todayJST } from "@/lib/dates";
import { kuraShipAction } from "../actions";
import { kuraVisibleInstructions } from "@/lib/orders";
import { ErrorBox, Sample } from "../ui";

export const metadata = { title: "酒造ポータル | TEGETEGE" };

/** 酒造用: 6か月予測と出荷指示のみ。価格・売上・TT在庫は表示しない */
export default async function Kura({ searchParams }: { searchParams: Promise<{ error?: string; tab?: string }> }) {
  await requireRole("kura");
  const { error, tab } = await searchParams;
  const store = getStore();
  const [instructions, forecast] = await Promise.all([kuraVisibleInstructions(store), store.getForecast()]);
  const open = instructions.filter((i) => i.status === "未発送").sort((a, b) => (a.requestedDate ?? "").localeCompare(b.requestedDate ?? ""));
  const done = instructions.filter((i) => i.status === "発送済み").sort((a, b) => (b.shippedOn ?? "").localeCompare(a.shippedOn ?? "")).slice(0, 20);
  const months = [...new Set(forecast.map((f) => f.month))].filter((m) => m > todayJST().slice(0, 7)).sort().slice(0, 6);
  const fc = (m: string, p: ProductCode) => forecast.find((f) => f.month === m && f.product === p)?.quantity ?? 0;
  const t = tab ?? "open";
  return (
    <div className="kura">
      <header><b>TEGETEGE</b> 出荷指示（酒造様用）</header>
      <section>
        <ErrorBox error={error} />
        <div className="filters" style={{ marginTop: 12 }}>
          <a href="/kura" className={t === "open" ? "on" : ""}>未発送 {open.length}</a>
          <a href="/kura?tab=done" className={t === "done" ? "on" : ""}>発送済み</a>
          <a href="/kura?tab=forecast" className={t === "forecast" ? "on" : ""}>6か月予測</a>
        </div>
        {t === "open" && (open.length ? open.map((i) => (
          <div className="ship" key={i.id}>
            <div className="small muted">納品書 {i.deliveryNoteRef} <Sample on={i.sample} /></div>
            <div className="to">{i.shipToName} 様</div>
            <dl>
              <dt>出荷希望</dt><dd><b>{formatJa(i.requestedDate)}</b>着</dd>
              <dt>商品</dt><dd>{i.items.map((it) => <div key={it.product}>{PRODUCTS[it.product]} × <b>{it.quantity}本</b></div>)}</dd>
              <dt>住所</dt><dd>{i.shipToAddress}</dd>
              <dt>電話</dt><dd><a href={`tel:${i.shipToPhone}`}>{i.shipToPhone}</a></dd>
            </dl>
            <form action={kuraShipAction}>
              <input type="hidden" name="id" value={i.id} />
              <label>発送日<input type="date" name="shipDate" defaultValue={todayJST()} required /></label>
              <label>伝票番号<input name="trackingNo" inputMode="numeric" required /></label>
              <button>発送済みにする（お客様へLINE通知）</button>
            </form>
          </div>
        )) : <p className="muted">未発送の出荷指示はありません。</p>)}
        {t === "done" && done.map((i) => (
          <div className="ship" key={i.id}>
            <div className="small muted">納品書 {i.deliveryNoteRef} <Sample on={i.sample} /></div>
            <div className="to">{i.shipToName} 様</div>
            <div className="small">{i.items.map((it) => `${PRODUCTS[it.product]}×${it.quantity}本`).join("、")}</div>
            <div className="small">発送 {formatJa(i.shippedOn)} ／ 伝票 {i.trackingNo}</div>
          </div>
        ))}
        {t === "forecast" && (
          <div className="table-wrap">
            <table>
              <thead><tr><th>月</th><th className="num">720ml</th><th className="num">1,800ml</th></tr></thead>
              <tbody>{months.map((m) => (
                <tr key={m}><td>{m}</td><td className="num">{fc(m, "720")}本</td><td className="num">{fc(m, "1800")}本</td></tr>
              ))}</tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
