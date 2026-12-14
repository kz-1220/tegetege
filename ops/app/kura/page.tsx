import { ActionForm } from "../action-form";
import { requireRole } from "@/lib/auth";
import { isDemoMode } from "@/lib/store";
import { getStore } from "@/lib/store";
import { PRODUCTS, type ProductCode } from "@/lib/types";
import { formatJa, todayJST } from "@/lib/dates";
import { kuraShipAction, kuraAcceptAction, logoutAction } from "../actions";
import { kuraVisibleInstructions } from "@/lib/orders";
import { ErrorBox, Sample } from "../ui";
import { Flash } from "../flash";

export const metadata = { title: "酒造ポータル | TEGETEGE" };

/** 酒造用: 6か月予測と出荷指示のみ。価格・売上・TT在庫は表示しない */
export default async function Kura({ searchParams }: { searchParams: Promise<{ error?: string; tab?: string }> }) {
  const as = await requireRole("kura");
  const { error, tab } = await searchParams;
  const store = getStore();
  const [instructions, forecast, batchesAll, settings] = await Promise.all([kuraVisibleInstructions(store), store.getForecast(), store.listBatches(), store.getSettings()]);
  const batches = batchesAll.filter((b) => b.status !== "計画中").sort((a, b) => b.plannedDate.localeCompare(a.plannedDate));
  const toAccept = batches.filter((b) => !b.kuraAcceptedAt).length;
  const open = instructions.filter((i) => i.status === "未発送").sort((a, b) => (a.requestedDate ?? "").localeCompare(b.requestedDate ?? ""));
  const done = instructions.filter((i) => i.status === "発送済み").sort((a, b) => (b.shippedOn ?? "").localeCompare(a.shippedOn ?? "")).slice(0, 20);
  const months = [...new Set(forecast.map((f) => f.month))].filter((m) => m >= todayJST().slice(0, 7)).sort().slice(0, 6);
  const fc = (m: string, p: ProductCode) => forecast.find((f) => f.month === m && f.product === p)?.quantity ?? 0;
  const t = tab ?? "open";
  return (
    <div className="kura">
      <header style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
        <span><b>TEGETEGE</b> 出荷指示（酒造様用）{as === "admin" && <span className="small">　※管理者として表示中</span>}</span>
        {!isDemoMode() && as === "kura" && <ActionForm action={logoutAction}><input type="hidden" name="role" value="kura" /><button className="secondary" style={{ padding: "4px 10px" }}>ログアウト</button></ActionForm>}
      </header>
      <section>
        <ErrorBox error={error} />
        <Flash />
        <div className="filters" style={{ marginTop: 12 }}>
          <a href="/kura" className={t === "open" ? "on" : ""}>未発送 {open.length}</a>
          <a href="/kura?tab=done" className={t === "done" ? "on" : ""}>発送済み</a>
          <a href="/kura?tab=forecast" className={t === "forecast" ? "on" : ""}>6か月予測</a>
          <a href="/kura?tab=production" className={t === "production" ? "on" : ""}>仕込み発注{toAccept ? ` ${toAccept}` : ""}</a>
        </div>
        {t === "open" && (open.length ? open.map((i) => (
          <div className="ship" key={i.id}>
            <div className="small muted">納品書 {i.deliveryNoteRef} <Sample on={i.sample} /></div>
            <div className="to">{i.shipToName} 様</div>
            <dl>
              <dt>お届け希望</dt><dd><b>{formatJa(i.requestedDate)}</b>着</dd>
              <dt>商品</dt><dd>{i.items.map((it) => <div key={it.product}>{PRODUCTS[it.product]} × <b>{it.quantity}本</b></div>)}</dd>
              <dt>住所</dt><dd>{i.shipToAddress}</dd>
              <dt>電話</dt><dd><a href={`tel:${i.shipToPhone}`}>{i.shipToPhone}</a></dd>
            </dl>
            <ActionForm action={kuraShipAction}>
              <input type="hidden" name="id" value={i.id} />
              <label>発送日<input type="date" name="shipDate" defaultValue={todayJST()} max={todayJST()} required /></label>
              <label>伝票番号<input name="trackingNo" inputMode="numeric" required /></label>
              <button>発送済みにする（お客様へLINE通知）</button>
            </ActionForm>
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
        {t === "production" && (batches.length ? batches.map((b) => (
          <div className="ship" key={b.id}>
            <div className="small muted">発注番号 {b.batchNo} ／ 発行 {formatJa(b.orderIssuedAt?.slice(0, 10) ?? null)} <Sample on={b.sample} /></div>
            <div className="to">{b.bottles.toLocaleString()}本（720ml換算・約{Math.round(b.bottles * 0.72).toLocaleString()}L）</div>
            <dl>
              <dt>仕込み開始</dt><dd>{formatJa(b.plannedDate)}</dd>
              <dt>完成</dt><dd>{formatJa(b.completedOn ?? b.expectedCompletion)}{!b.completedOn && "（予定）"}</dd>
              <dt>状態</dt><dd>{b.status}</dd>
              {b.takeBackDeadline && <><dt>引取期限</dt><dd>{formatJa(b.takeBackDeadline)}（残 {b.remaining.toLocaleString()}本）</dd></>}
            </dl>
            <div style={{ display: "flex", gap: 8 }}>
              <a className="btn secondary" href={`/print/production/${b.id}`} target="_blank">発注書（書面）</a>
              {b.kuraAcceptedAt ? <span className="badge b-入金確認済" style={{ alignSelf: "center" }}>受諾済 {formatJa(b.kuraAcceptedAt.slice(0, 10))}</span> : (
                <ActionForm action={kuraAcceptAction} style={{ flex: 1 }}><input type="hidden" name="id" value={b.id} /><button style={{ width: "100%" }}>受諾する</button></ActionForm>
              )}
            </div>
          </div>
        )) : <p className="muted">仕込み発注はありません。</p>)}
        {t === "forecast" && !settings.forecastPublishedAt && <p className="muted">今月の予測はまだ届いていません。</p>}
        {t === "forecast" && settings.forecastPublishedAt && (
          <div className="table-wrap">
            <table>
              <thead><tr><th>月</th><th className="num">720ml</th><th className="num">1,800ml</th></tr></thead>
              <tbody>{months.map((m) => (
                <tr key={m}><td>{m}</td><td className="num">{fc(m, "720")}本</td><td className="num">{fc(m, "1800")}本</td></tr>
              ))}</tbody>
            </table>
            <p className="small muted" style={{ padding: "0 8px" }}>送付日 {formatJa(settings.forecastPublishedAt.slice(0, 10))} ／ <a href="/print/forecast" target="_blank">印刷・PDF</a></p>
          </div>
        )}
      </section>
    </div>
  );
}
