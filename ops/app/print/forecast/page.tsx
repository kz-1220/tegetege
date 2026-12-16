import { requireRole } from "@/lib/auth";
import { notFound } from "next/navigation";
import { currentRole } from "@/lib/auth";
import { getStore } from "@/lib/store";
import { formatJa, todayJST } from "@/lib/dates";
import { PrintButton } from "../print-button";

export const metadata = { title: "6か月予測 | TEGETEGE" };

export default async function PrintForecast() {
  await requireRole("kura"); // 酒造または管理者
  const role = await currentRole();
  if (!role) notFound();
  const store = getStore();
  const [rows, s] = await Promise.all([store.getForecast(), store.getSettings()]);
  const months = [...new Set(rows.map((r) => r.month))].filter((m) => m >= todayJST().slice(0, 7)).sort().slice(0, 6);
  const q = (m: string, p: string) => rows.find((r) => r.month === m && r.product === p)?.quantity ?? 0;
  return (
    <div style={{ maxWidth: 820, margin: "24px auto", background: "#fff", padding: 36 }}>
      <PrintButton />
      <h1 style={{ textAlign: "center", letterSpacing: ".2em" }}>6か月販売予測</h1>
      <p style={{ textAlign: "right" }} className="small">{formatJa(s.forecastPublishedAt?.slice(0, 10) ?? todayJST())}<br />{s.issuerName}</p>
      <p>OEM製造委託契約に基づき、今後6か月の販売予測を下記のとおりお知らせします。</p>
      <table>
        <thead><tr><th>商品</th>{months.map((m) => <th key={m} className="num">{m}</th>)}<th className="num">計</th></tr></thead>
        <tbody>{["720", "1800"].map((p) => (
          <tr key={p}><td>TEGETEGE {p === "720" ? "720ml" : "1,800ml"}（本）</td>{months.map((m) => <td key={m} className="num">{q(m, p).toLocaleString()}</td>)}
            <td className="num">{months.reduce((a, m) => a + q(m, p), 0).toLocaleString()}</td></tr>
        ))}</tbody>
      </table>
      <p className="small muted">本予測は計画値であり、発注を確約するものではありません。仕込みは別途「仕込み発注書」にて行います。</p>
    </div>
  );
}
