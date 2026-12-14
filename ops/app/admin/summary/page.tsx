import { ActionForm } from "../../action-form";
import { getStore } from "@/lib/store";
import { PRODUCTS, type ProductCode } from "@/lib/types";
import { addMonths, todayJST } from "@/lib/dates";
import { yen } from "@/lib/pricing";
import { saveForecastAction } from "../../actions";

const P: ProductCode[] = ["720", "1800"];

export default async function Summary({ searchParams }: { searchParams: Promise<{ saved?: string }> }) {
  const { saved } = await searchParams;
  const store = getStore();
  const [orders, forecast, s] = await Promise.all([store.listOrders(), store.getForecast(), store.getSettings()]);
  const thisMonth = todayJST().slice(0, 7);
  const past = Array.from({ length: 6 }, (_, i) => addMonths(thisMonth, i - 5));
  const counted = orders.filter((o) => !["キャンセル", "下書き", "承認待ち"].includes(o.status));
  const sum = (m: string, p: ProductCode) => counted.filter((o) => o.createdAt.slice(0, 7) === m)
    .reduce((a, o) => a + o.items.filter((i) => i.product === p).reduce((b, i) => b + i.quantity, 0), 0);
  const sales = (m: string) => counted.filter((o) => o.createdAt.slice(0, 7) === m).reduce((a, o) => a + o.total, 0);
  const next6 = Array.from({ length: 6 }, (_, i) => addMonths(thisMonth, i + 1));
  const fc = (m: string, p: ProductCode) => forecast.find((f) => f.month === m && f.product === p)?.quantity ?? 0;
  return (
    <>
      <h1>月次集計・6か月予測</h1>
      <h2>月別受注数量（お客様承認済み・キャンセル除く）</h2>
      <div className="table-wrap"><table>
        <thead><tr><th>月</th>{P.map((p) => <th key={p} className="num">{PRODUCTS[p]}（本）</th>)}<th className="num">ケース換算</th><th className="num">受注額（税込）</th></tr></thead>
        <tbody>{past.map((m) => (
          <tr key={m}><td>{m}</td>{P.map((p) => <td key={p} className="num">{sum(m, p)}</td>)}
            <td className="num">{P.reduce((a, p) => a + sum(m, p) / s.bottlesPerCase[p], 0).toFixed(1)}</td>
            <td className="num">{yen(sales(m))}</td></tr>
        ))}</tbody>
      </table></div>

      <h2>6か月予測（酒造へ毎月末送付）</h2>
      {saved && <div className="notice">保存しました。酒造ポータルに反映されています。</div>}
      <ActionForm action={saveForecastAction}>
        <div className="table-wrap"><table>
          <thead><tr><th>商品</th>{next6.map((m) => <th key={m} className="num">{m}</th>)}</tr></thead>
          <tbody>{P.map((p) => (
            <tr key={p}><td>{PRODUCTS[p]}（本）</td>{next6.map((m) => (
              <td key={m} className="num"><input type="number" min={0} name={`fc:${m}:${p}`} defaultValue={fc(m, p)} style={{ width: 80, textAlign: "right" }} /></td>
            ))}</tr>
          ))}</tbody>
        </table></div>
        <p><button>予測を保存</button> <span className="small muted">過去6か月の実績を参考に入力してください。酒造ポータルでは数量のみ表示されます。</span></p>
      </ActionForm>
    </>
  );
}
