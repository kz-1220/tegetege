import { requireRole } from "@/lib/auth";
import { getStore } from "@/lib/store";
import type { Order } from "@/lib/types";
import { addDays, addMonths, formatJa, todayJST, weekday } from "@/lib/dates";
import { StatusBadge, RouteBadge, itemsText } from "../../ui";

const dateOf = (o: Order) => o.shipDate ?? o.estimatedDate;

export default async function Schedule({ searchParams }: { searchParams: Promise<{ route?: string; view?: string; month?: string }> }) {
  await requireRole("admin"); // 管理者だけの画面（酒造のアカウントは「酒造と共有」の画面へ）
  const sp = await searchParams;
  const today = todayJST();
  const month = sp.month ?? today.slice(0, 7);
  const view = sp.view === "calendar" ? "calendar" : "list";
  const store = getStore();
  const [orders, customers] = await Promise.all([store.listOrders(), store.listCustomers()]);
  const cname = new Map(customers.map((c) => [c.id, c.storeName]));
  const active = orders.filter((o) => !["キャンセル", "下書き", "承認待ち"].includes(o.status) && dateOf(o)
    && (!sp.route || o.route === sp.route));
  const q = (p: Record<string, string | undefined>) => {
    const u = new URLSearchParams(Object.entries({ route: sp.route, view, month, ...p }).filter(([, v]) => v) as [string, string][]);
    return "/admin/schedule?" + u;
  };

  const first = month + "-01";
  const start = addDays(first, -weekday(first));
  const days = Array.from({ length: 42 }, (_, i) => addDays(start, i));
  const byDate = new Map<string, Order[]>();
  for (const o of active) { const d = dateOf(o)!; byDate.set(d, [...(byDate.get(d) ?? []), o]); }
  const upcoming = active.filter((o) => dateOf(o)! >= addDays(today, -7) && !["納品済み"].includes(o.status))
    .sort((a, b) => dateOf(a)!.localeCompare(dateOf(b)!));
  const groups = [...new Set(upcoming.map(dateOf))] as string[];

  return (
    <>
      <h1>配送スケジュール</h1>
      <div className="filters">
        <a href={q({ view: "list" })} className={view === "list" ? "on" : ""}>リスト</a>
        <a href={q({ view: "calendar" })} className={view === "calendar" ? "on" : ""}>カレンダー</a>
        <span style={{ width: 12 }} />
        <a href={q({ route: undefined })} className={!sp.route ? "on" : ""}>全ルート</a>
        <a href={q({ route: "TT" })} className={sp.route === "TT" ? "on" : ""}>TT直送</a>
        <a href={q({ route: "KURA" })} className={sp.route === "KURA" ? "on" : ""}>酒造直送</a>
      </div>
      <p className="small muted">日付は発送済みなら発送日、それ以外はお届け予定日。</p>
      {view === "list" ? (
        groups.length ? groups.map((d) => (
          <div className="day-group" key={d}>
            <div className={`day-head ${d === today ? "today" : ""}`}><span>{formatJa(d)}{d === today && "（今日）"}</span><span className="small muted">{byDate.get(d)!.length}件</span></div>
            <div className="table-wrap"><table><tbody>
              {upcoming.filter((o) => dateOf(o) === d).map((o) => (
                <tr key={o.id}>
                  <td style={{ width: 150 }}><a href={`/admin/orders/${o.id}`}>{o.orderNo}</a></td>
                  <td>{cname.get(o.customerId)}</td><td>{itemsText(o.items)}</td>
                  <td style={{ width: 90 }}><RouteBadge r={o.route} /></td><td style={{ width: 90 }}><StatusBadge s={o.status} /></td>
                </tr>
              ))}
            </tbody></table></div>
          </div>
        )) : <p className="muted">予定はありません</p>
      ) : (
        <>
          <div className="filters">
            <a href={q({ month: addMonths(month, -1) })}>← 前月</a>
            <b style={{ padding: "4px 8px" }}>{month.replace("-", "年")}月</b>
            <a href={q({ month: addMonths(month, 1) })}>翌月 →</a>
          </div>
          <div className="cal">
            {"日月火水木金土".split("").map((w) => <div key={w} className="dow">{w}</div>)}
            {days.map((d) => (
              <div key={d} className={`cell ${d.slice(0, 7) !== month ? "out" : ""} ${d === today ? "today" : ""}`}>
                <div className="d">{Number(d.slice(8))}</div>
                {(byDate.get(d) ?? []).map((o) => (
                  <a key={o.id} href={`/admin/orders/${o.id}`} className={`ev ${o.route}`} title={`${cname.get(o.customerId)} ${itemsText(o.items)}`}>
                    {o.status === "発送済み" || o.status === "納品済み" ? "✓ " : ""}{(cname.get(o.customerId) ?? "").replace(/（サンプル）/, "")}
                  </a>
                ))}
              </div>
            ))}
          </div>
        </>
      )}
    </>
  );
}
