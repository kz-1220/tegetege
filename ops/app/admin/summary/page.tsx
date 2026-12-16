import { requireRole } from "@/lib/auth";
import { getStore } from "@/lib/store";
import { PRODUCTS, type Order, type OrderStatus, type ProductCode } from "@/lib/types";
import { addMonths, todayJST } from "@/lib/dates";
import { yen } from "@/lib/pricing";
import { ColumnChart, BarList } from "./charts";

const P: ProductCode[] = ["720", "1800"];
/** 製品の色（グラフ全体で固定。720ml=青、1.8L=橙） */
const COLOR: Record<ProductCode, string> = { "720": "#257de0", "1800": "#f47230" };
const BAR = "#257de0";
/** 受注として数えない状態 */
const NOT_COUNTED: OrderStatus[] = ["キャンセル", "下書き", "承認待ち"];
/** 注文の流れ（左から右へ進む） */
const FLOW: OrderStatus[] = ["承認待ち", "要確認", "入金待ち", "期限切れ", "入金確認済", "出荷待ち", "発送済み", "納品済み"];
/** 1月だけ年を付ける（年をまたいでも区別できるように） */
const mlabel = (m: string) => (m.slice(5) === "01" ? `${m.slice(0, 4)}/1月` : `${Number(m.slice(5))}月`);

export default async function Summary() {
  await requireRole("admin"); // 管理者だけの画面（酒造のアカウントは「酒造と共有」の画面へ）
  const store = getStore();
  const [orders, forecast, customers, s] = await Promise.all([store.listOrders(), store.getForecast(), store.listCustomers(), store.getSettings()]);
  const real = orders.filter((o) => o.kind !== "試飲");
  const counted = real.filter((o) => !NOT_COUNTED.includes(o.status));
  const thisMonth = todayJST().slice(0, 7);
  const past = Array.from({ length: 12 }, (_, i) => addMonths(thisMonth, i - 11));
  const next = Array.from({ length: 6 }, (_, i) => addMonths(thisMonth, i + 1));
  const inMonth = (m: string) => counted.filter((o) => o.createdAt.slice(0, 7) === m);
  const qty = (os: Order[], p: ProductCode) => os.reduce((a, o) => a + o.items.filter((i) => i.product === p).reduce((b, i) => b + i.quantity, 0), 0);
  const amount = (os: Order[]) => os.reduce((a, o) => a + o.total, 0);
  const fc = (m: string, p: ProductCode) => forecast.find((f) => f.month === m && f.product === p)?.quantity ?? 0;

  // 今月・先月
  const cur = inMonth(thisMonth), prev = inMonth(addMonths(thisMonth, -1));
  const curAmt = amount(cur), prevAmt = amount(prev);
  const unpaid = real.filter((o) => o.status === "入金待ち" || o.status === "期限切れ");
  const toShip = real.filter((o) => o.status === "入金確認済" || o.status === "出荷待ち");

  // 月別本数（実績12か月＋予測6か月）
  const months = [...past, ...next];
  const qtySeries = P.map((p) => ({
    key: p, label: PRODUCTS[p], color: COLOR[p],
    values: months.map((m, i) => (i < past.length ? qty(inMonth(m), p) : fc(m, p))),
  }));
  const amtSeries = [{ key: "amt", label: "受注額（税込）", color: BAR, values: past.map((m) => amount(inMonth(m))) }];

  // 状態ごとの件数
  const flow = FLOW.map((st) => ({ label: st, value: real.filter((o) => o.status === st).length, href: `/admin?status=${encodeURIComponent(st)}` }));

  // 取引先別（過去12か月）
  const since = past[0];
  const cname = new Map(customers.map((c) => [c.id, c.storeName]));
  const byCust = new Map<string, number>();
  for (const o of counted) if (o.createdAt.slice(0, 7) >= since) byCust.set(o.customerId, (byCust.get(o.customerId) ?? 0) + o.total);
  const ranking = [...byCust.entries()].sort((a, b) => b[1] - a[1]);
  const top: { label: string; value: number; href?: string }[] = ranking.slice(0, 10).map(([id, v]) => ({ label: cname.get(id) ?? "（削除済み）", value: v, href: `/admin/customers/${id}` }));
  const rest = ranking.slice(10).reduce((a, [, v]) => a + v, 0);
  if (rest) top.push({ label: `その他 ${ranking.length - 10}社`, value: rest });

  const diff = prevAmt ? Math.round(((curAmt - prevAmt) / prevAmt) * 100) : null;
  return (
    <>
      <h1>集計・グラフ</h1>
      <p className="small muted">受注として数えるのは、お客様が承認した注文です（承認待ち・下書き・キャンセル・試飲は除く）。月は注文を受け付けた日で分けています。</p>

      <div className="grid cols-4" style={{ marginBottom: 16 }}>
        <div className="card stat" style={{ marginBottom: 0 }}>
          <div className="label">今月の受注額（{mlabel(thisMonth)}）</div>
          <div className="value">{yen(curAmt)}</div>
          <div className="small muted">{diff === null ? "先月 ¥0" : `先月比 ${diff >= 0 ? "+" : ""}${diff}%（先月 ${yen(prevAmt)}）`}</div>
        </div>
        <div className="card stat" style={{ marginBottom: 0 }}>
          <div className="label">今月の受注本数</div>
          <div className="value">{P.reduce((a, p) => a + qty(cur, p), 0)}<span className="small muted"> 本</span></div>
          <div className="small muted">{P.map((p) => `${PRODUCTS[p]} ${qty(cur, p)}本`).join(" ／ ")}</div>
        </div>
        <a href="/admin/payments" className="card stat" style={{ marginBottom: 0, textDecoration: "none" }}>
          <div className="label">未入金</div>
          <div className="value">{yen(amount(unpaid))}</div>
          <div className="small muted">{unpaid.length}件{unpaid.some((o) => o.status === "期限切れ") ? `（うち期限切れ ${unpaid.filter((o) => o.status === "期限切れ").length}件）` : ""}</div>
        </a>
        <a href="/admin/schedule" className="card stat" style={{ marginBottom: 0, textDecoration: "none" }}>
          <div className="label">出荷待ち</div>
          <div className="value">{toShip.length}<span className="small muted"> 件</span></div>
          <div className="small muted">{P.map((p) => `${PRODUCTS[p]} ${qty(toShip, p)}本`).join(" ／ ")}</div>
        </a>
      </div>

      <div className="card">
        <h2 style={{ marginTop: 0 }}>月別の受注本数（過去12か月の実績と、6か月先までの予測）</h2>
        <ColumnChart categories={months.map(mlabel)} series={qtySeries} unit="本" forecastFrom={past.length} />
        <p className="small muted" style={{ margin: "6px 0 0" }}>予測は <a href="/admin/production">仕込み計画</a> で入力した値です（酒造への送付{ s.forecastPublishedAt ? `: ${s.forecastPublishedAt.slice(0, 10)}` : "はまだ" }）。</p>
      </div>

      <div className="card">
        <h2 style={{ marginTop: 0 }}>月別の受注額（税込）</h2>
        <ColumnChart categories={past.map(mlabel)} series={amtSeries} unit="yen" height={220} />
      </div>

      <div className="grid cols-2 viz-pair">
        <div className="card">
          <h2 style={{ marginTop: 0 }}>いまの注文の状態</h2>
          <p className="small muted" style={{ marginTop: 0 }}>上から順に進みます。名前を押すとその状態の注文一覧を開きます。</p>
          <BarList rows={flow} unit="件" color={BAR} />
        </div>
        <div className="card">
          <h2 style={{ marginTop: 0 }}>取引先別の受注額（過去12か月）</h2>
          <BarList rows={top} unit="yen" color={BAR} empty="まだ受注がありません" />
        </div>
      </div>
    </>
  );
}
