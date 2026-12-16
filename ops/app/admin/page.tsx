import { requireRole } from "@/lib/auth";
import { getStore } from "@/lib/store";
import { ORDER_STATUSES, type OrderStatus } from "@/lib/types";
import { formatJa } from "@/lib/dates";
import { yen } from "@/lib/pricing";
import { StatusBadge, RouteBadge, Sample, itemsText } from "../ui";
import { NewOrderPanel } from "./orders/new-order-panel";

export default async function OrdersPage({ searchParams }: { searchParams: Promise<{ status?: string; route?: string; new?: string; customer?: string }> }) {
  await requireRole("admin"); // 管理者だけの画面（酒造のアカウントは「酒造と共有」の画面へ）
  const { status, route, new: isNew, customer } = await searchParams;
  const store = getStore();
  const [orders, customers, settings] = await Promise.all([store.listOrders(), store.listCustomers(), store.getSettings()]);
  const cname = new Map(customers.map((c) => [c.id, c]));
  const sorted = orders.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const shown = sorted.filter((o) => (!status || o.status === status) && (!route || o.route === route));
  const count = (s: OrderStatus) => orders.filter((o) => o.status === s).length;
  const q = (p: Record<string, string | undefined>) => {
    const u = new URLSearchParams(Object.entries({ status, route, ...p }).filter(([, v]) => v) as [string, string][]);
    return "/admin" + (u.size ? "?" + u : "");
  };
  return (
    <>
      <h1>注文</h1>
      {!settings.salesEnabled && (
        <div className="notice">販売停止中（sales_enabled = false）：LINEからの注文は受け付けず、免許取得後（2027年4月予定）の案内を返信します。</div>
      )}
      <NewOrderPanel customer={customer} open={!!isNew || !!customer} />
      <div className="grid cols-4" style={{ marginBottom: 16 }}>
        {(["承認待ち", "要確認", "入金待ち", "入金確認済"] as OrderStatus[]).map((s) => (
          <a key={s} href={q({ status: s })} className="card stat" style={{ textDecoration: "none", marginBottom: 0 }}>
            <div className="label">{s}</div><div className="value">{count(s)}<span className="small muted"> 件</span></div>
          </a>
        ))}
      </div>
      <div className="filters">
        <a href={q({ status: undefined })} className={!status ? "on" : ""}>すべて</a>
        {ORDER_STATUSES.map((s) => <a key={s} href={q({ status: s })} className={status === s ? "on" : ""}>{s}</a>)}
        <span style={{ width: 12 }} />
        <a href={q({ route: undefined })} className={!route ? "on" : ""}>全ルート</a>
        <a href={q({ route: "TT" })} className={route === "TT" ? "on" : ""}>TT直送</a>
        <a href={q({ route: "KURA" })} className={route === "KURA" ? "on" : ""}>酒造直送</a>
      </div>
      <div className="table-wrap">
        <table>
          <thead><tr>
            <th>注文番号</th><th>受付日</th><th>店舗</th><th>内容</th><th>ルート</th><th>状態</th><th>振込期限</th><th>お届け予定・希望</th><th className="num">合計（税込）</th>
          </tr></thead>
          <tbody>
            {shown.map((o) => {
              const c = cname.get(o.customerId);
              return (
                <tr key={o.id}>
                  <td><a href={`/admin/orders/${o.id}`}>{o.orderNo}</a> {o.kind === "試飲" && <span className="badge b-sample">試飲</span>} <Sample on={o.sample} /></td>
                  <td>{formatJa(o.createdAt.slice(0, 10))}</td>
                  <td>{c?.storeName ?? "—"}</td>
                  <td>{itemsText(o.items)}</td>
                  <td><RouteBadge r={o.route} />{o.routeOverridden && <span className="small muted"> 手動</span>}</td>
                  <td><StatusBadge s={o.status} /></td>
                  <td>{o.paidAt ? <span className="small muted">入金済</span> : formatJa(o.paymentDeadline)}</td>
                  <td>{formatJa(o.estimatedDate)}{(o.desiredDate || o.desiredTime) && <div className="small muted">希望 {o.desiredDate ? formatJa(o.desiredDate) : ""}{o.desiredTime ? ` ${o.desiredTime}` : ""}</div>}</td>
                  <td className="num">{yen(o.total)}</td>
                </tr>
              );
            })}
            {!shown.length && <tr><td colSpan={9} className="muted">該当する注文はありません</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}
