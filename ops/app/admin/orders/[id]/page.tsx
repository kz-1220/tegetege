import { DELIVERY_TIMES } from "@/lib/types";
import { shipFromOf } from "@/lib/stock";
import { requireRole } from "@/lib/auth";
import { ActionForm } from "../../../action-form";
import { notFound } from "next/navigation";
import { getStore } from "@/lib/store";
import { PRODUCTS, ROUTE_LABEL } from "@/lib/types";
import { TRANSITIONS } from "@/lib/status";
import { formatJa, todayJST } from "@/lib/dates";
import { yen, totalCases } from "@/lib/pricing";
import { prefectureOf, decideRoute } from "@/lib/routing";
import { fullAddress, shipToShop } from "@/lib/shops";
import { stockLevels } from "@/lib/stock";
import { StatusBadge, RouteBadge, Sample, ErrorBox } from "../../../ui";
import {
  changeStatusAction, overrideRouteAction, splitOrderAction, updateOrderAction, markShippedAction,
  markPaidAction, extendDeadlineAction,
  deleteOrderAction,
} from "../../../actions";

export default async function OrderDetail({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<{ error?: string }>;
}) {
  await requireRole("admin"); // 管理者だけの画面（酒造のアカウントは「酒造と共有」の画面へ）
  const { id } = await params;
  const { error } = await searchParams;
  const store = getStore();
  const o = await store.getOrder(id);
  if (!o) notFound();
  const [c, s, si, receipts, orders] = await Promise.all([
    store.getCustomer(o.customerId), store.getSettings(), store.getInstructionByOrder(id), store.listReceipts(), store.listOrders(),
  ]);
  const levels = stockLevels(receipts, orders.filter((x) => x.id !== o.id), shipFromOf(o));
  const q = (p: "720" | "1800") => o.items.find((i) => i.product === p)?.quantity ?? 0;
  const shop = c ? shipToShop(c, o) : null;
  const autoRoute = c ? decideRoute(o.items, shop ? fullAddress(shop) : c.address, s) : o.route;
  const closed = ["発送済み", "納品済み", "キャンセル"].includes(o.status);
  return (
    <>
      <p className="small"><a href="/admin">← 注文一覧</a></p>
      <h1>{o.orderNo} {o.kind === "試飲" && <span className="badge b-sample">試飲（無償）</span>} <StatusBadge s={o.status} /> <RouteBadge r={o.route} /> <Sample on={o.sample} /></h1>
      <ErrorBox error={error} />
      {o.status === "要確認" && (
        <div className="notice">
          出荷元（{shipFromOf(o)}）の在庫が不足しています（720ml 利用可能 {levels["720"].available}本 / 1,800ml {levels["1800"].available}本）。
          酒造直送への切替、または在庫分と残りの分割で対応してください。
          <div style={{ marginTop: 8, display: "flex", gap: 8, flexWrap: "wrap" }}>
            <ActionForm action={overrideRouteAction}><input type="hidden" name="id" value={o.id} /><input type="hidden" name="route" value="KURA" /><button>酒造直送に切替</button></ActionForm>
            <ActionForm action={splitOrderAction}><input type="hidden" name="id" value={o.id} /><button className="secondary">在庫分をTT・残りを酒造で分割</button></ActionForm>
          </div>
        </div>
      )}
      <div className="grid cols-2">
        <div className="card">
          <h2 style={{ marginTop: 0 }}>注文内容</h2>
          <table>
            <tbody>
              {o.items.map((i) => {
                // 単価は注文時点の小計から求める（設定の単価が後で変わっても注文の金額と合うように）
                const unit = o.items.length === 1 && i.quantity ? Math.round(o.subtotal / i.quantity) : s.priceByProduct[i.product];
                const linesMatch = o.items.reduce((a, x) => a + x.quantity * s.priceByProduct[x.product], 0) === o.subtotal;
                return (
                  <tr key={i.product}><td>{PRODUCTS[i.product]}</td><td className="num">{i.quantity}本</td>
                    <td className="num">{o.items.length === 1 || linesMatch ? yen(unit) : "—"}</td><td className="num">{o.items.length === 1 || linesMatch ? yen(i.quantity * unit) : "—"}</td></tr>
                );
              })}
              <tr><td colSpan={3}>小計（税抜）</td><td className="num">{yen(o.subtotal)}</td></tr>
              <tr><td colSpan={3}>割引</td><td className="num">{o.discount ? "−" + yen(o.discount) : "—"}</td></tr>
              <tr><td colSpan={3}>送料（税抜）</td><td className="num">{o.shippingFee ? yen(o.shippingFee) : "無料"}</td></tr>
              <tr><td colSpan={3}>消費税（10%対象 {yen(o.subtotal - o.discount + o.shippingFee)}）</td><td className="num">{yen(o.tax)}</td></tr>
              <tr><td colSpan={3}><b>合計（税込）</b></td><td className="num"><b>{yen(o.total)}</b></td></tr>
            </tbody>
          </table>
          <p className="small muted">
            {totalCases(o.items, s).toFixed(1)}ケース相当 ／ 希望日 {formatJa(o.desiredDate)}{o.desiredTime ? ` ${o.desiredTime}` : ""} ／ お届け予定 {formatJa(o.estimatedDate)}{o.route === "TT" ? ` ／ 出荷元 ${shipFromOf(o)}` : ""}<br />
            原文: 「{o.sourceText}」（解析: {o.parser}）
          </p>
        </div>
        <div className="card">
          <h2 style={{ marginTop: 0 }}>お支払い（前払い・振込）</h2>
          <table><tbody>
            <tr><td>請求額</td><td className="num"><b>{yen(o.total)}</b></td></tr>
            <tr><td>照合番号</td><td className="num">{o.payRef || "—"}</td></tr>
            <tr><td>振込期限</td><td className="num">{formatJa(o.paymentDeadline)}{o.reminderSentAt && <span className="small muted">（リマインド送信済）</span>}</td></tr>
            <tr><td>入金額</td><td className="num">{yen(o.paidAmount)}{o.paidAt && <span className="small muted">（{formatJa(o.paidAt.slice(0, 10))} 確認）</span>}</td></tr>
          </tbody></table>
          <p style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 10 }}>
            <a className="btn secondary" href={`/invoice/${o.id}`} target="_blank">請求書（適格請求書）</a>
            {!o.paidAt && ["入金待ち", "期限切れ", "要確認"].includes(o.status) && (
              <ActionForm action={markPaidAction} confirm={`${o.orderNo} を入金確認済みにします（請求額 ${yen(o.total)}）。出荷の手配が始まります。よろしいですか？`}><input type="hidden" name="id" value={o.id} /><button className="secondary">手動で入金確認</button></ActionForm>
            )}
          </p>
          {!o.paidAt && ["入金待ち", "期限切れ"].includes(o.status) && (
            <ActionForm action={extendDeadlineAction} className="inline">
              <input type="hidden" name="id" value={o.id} />
              <input type="date" name="deadline" required min={todayJST()} defaultValue={o.paymentDeadline && o.paymentDeadline >= todayJST() ? o.paymentDeadline : ""} />
              <button className="secondary">振込期限を延長</button>
            </ActionForm>
          )}
          {o.route === "KURA" && !o.paidAt && <p className="small muted">入金確認までは出荷指示（酒造と共有）には表示されません。</p>}
        </div>
        <div className="card">
          <h2 style={{ marginTop: 0 }}>お届け先</h2>
          {c ? (<p>{c.storeName}{shop && <> ／ <b>{shop.name}</b></>}<br />〒{shop?.postalCode ?? c.postalCode} {shop ? fullAddress(shop) : c.address}<br />{shop?.phone || c.phone}（担当 {c.contactName}）<br />
            <span className="small muted">都道府県: {shop?.prefecture ?? prefectureOf(c.address) ?? "不明"} ／ 自動判定ルート: {ROUTE_LABEL[autoRoute]} ／ 請求書メール: {c.billingEmail || "—"}</span></p>) : <p>—</p>}
          {si && <p className="small">出荷指示: {si.status}{si.shippedOn && `（${formatJa(si.shippedOn)} 発送 / ${si.trackingNo}）`}</p>}
          {o.shipDate && <p className="small">発送日 {formatJa(o.shipDate)} ／ 伝票番号 {o.trackingNo || "—"}</p>}
        </div>
      </div>

      {!closed && (
        <div className="grid cols-2">
          <div className="card">
            <h2 style={{ marginTop: 0 }}>ステータス・ルート</h2>
            <ActionForm action={changeStatusAction} className="inline field" confirmWhen={{ name: "to", value: "キャンセル" }} confirm={`${o.orderNo} をキャンセルします。元に戻せません。よろしいですか？`}>
              <input type="hidden" name="id" value={o.id} />
              <select name="to" defaultValue="" required><option value="" disabled>変更先を選ぶ</option>{TRANSITIONS[o.status].filter((t) => t !== "発送済み" && t !== "入金確認済").map((t) => <option key={t}>{t}</option>)}</select>
              <button>ステータス変更</button>
            </ActionForm>
            <ActionForm action={overrideRouteAction} className="inline field">
              <input type="hidden" name="id" value={o.id} />
              <select name="route" defaultValue={o.route === "TT" ? "KURA" : "TT"}>
                <option value="TT">TT直送</option><option value="KURA">酒造直送</option>
              </select>
              <button className="secondary">ルートを手動変更</button>
            </ActionForm>
            {o.route === "TT" && ["入金確認済", "出荷待ち"].includes(o.status) && (
              <>
                <h2>発送登録（TT直送）</h2>
                <ActionForm action={markShippedAction} className="inline">
                  <input type="hidden" name="id" value={o.id} />
                  <label>発送日<input type="date" name="shipDate" defaultValue={todayJST()} max={todayJST()} required /></label>
                  <label>伝票番号<input name="trackingNo" placeholder="例: 1234-5678-9012" required /></label>
                  <button>発送済みにしてLINE通知</button>
                </ActionForm>
              </>
            )}
            {o.route === "KURA" && <p className="small muted">酒造直送の発送登録は、酒造が <a href="/admin/shipping">出荷指示</a> の画面から行います。</p>}
          </div>
          <div className="card">
            <h2 style={{ marginTop: 0 }}>内容の修正</h2>
            <ActionForm action={updateOrderAction}>
              <input type="hidden" name="id" value={o.id} />
              {o.paidAt && <p className="small muted">入金済みのため数量は変えられません（変える場合はキャンセルして作り直し）。希望日とメモは変更できます。</p>}
              <div className="inline field">
                <label>720ml（本）<input type="number" name="q720" min={0} max={9999} defaultValue={q("720")} readOnly={!!o.paidAt} style={{ width: 90 }} /></label>
                <label>1,800ml（本）<input type="number" name="q1800" min={0} max={9999} defaultValue={q("1800")} readOnly={!!o.paidAt} style={{ width: 90 }} /></label>
                <label>希望日<input type="date" name="desiredDate" defaultValue={o.desiredDate ?? ""} /></label>
                <label>時間帯<select name="desiredTime" defaultValue={o.desiredTime ?? ""}><option value="">指定なし</option>{DELIVERY_TIMES.map((t) => <option key={t}>{t}</option>)}</select></label>
                {o.route === "TT" && <label>出荷元（TT倉庫）<select name="shipFrom" defaultValue={shipFromOf(o)}><option value="福岡">福岡</option><option value="大阪">大阪</option></select></label>}
              </div>
              <div className="field"><label>社内メモ</label><textarea name="adminNote" rows={2} defaultValue={o.adminNote} /></div>
              <button className="secondary">{o.paidAt ? "保存" : "保存（金額・予定日を再計算）"}</button>
            </ActionForm>
          </div>
        </div>
      )}
      {closed && o.status === "発送済み" && (
        <ActionForm action={changeStatusAction}><input type="hidden" name="id" value={o.id} /><input type="hidden" name="to" value="納品済み" /><button>納品済みにする</button></ActionForm>
      )}
      <details className="card" style={{ marginTop: 16 }}>
        <summary className="small">注文の削除</summary>
        <p className="small muted">テストの注文や二重登録を消すときに使います。通常の取り消しは「ステータス変更 → キャンセル」を使ってください（請求・入金の記録が残ります）。削除した注文の内容は作業ログに残ります。</p>
        <ActionForm action={deleteOrderAction} confirm={`${o.orderNo}（${yen(o.total)}・${o.status}）を削除します。${o.paidAt ? "この注文は入金済みです。" : ""}${o.shipDate ? "発送済みです。" : ""}元に戻せません。本当に削除しますか？`}>
          <input type="hidden" name="id" value={o.id} />
          <button style={{ background: "var(--red)", borderColor: "var(--red)", color: "#fff" }}>この注文を削除する</button>
        </ActionForm>
      </details>
    </>
  );
}
