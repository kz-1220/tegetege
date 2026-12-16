import { requireRole } from "@/lib/auth";
import { notFound } from "next/navigation";
import { currentRole } from "@/lib/auth";
import { getStore } from "@/lib/store";
import { formatJa } from "@/lib/dates";
import { PrintButton } from "../../print-button";

export const metadata = { title: "仕込み発注書 | TEGETEGE" };

/** 仕込み発注書（契約上の書面合意用） */
export default async function PrintProductionOrder({ params }: { params: Promise<{ id: string }> }) {
  await requireRole("kura"); // 酒造または管理者
  const role = await currentRole();
  if (!role) notFound();
  const { id } = await params;
  const store = getStore();
  const [batches, s] = await Promise.all([store.listBatches(), store.getSettings()]);
  const b = batches.find((x) => x.id === id);
  if (!b || !b.orderIssuedAt) notFound();
  return (
    <div style={{ maxWidth: 760, margin: "24px auto", background: "#fff", padding: 40 }}>
      <PrintButton />
      <h1 style={{ textAlign: "center", letterSpacing: ".3em" }}>仕込み発注書</h1>
      <p style={{ textAlign: "right" }} className="small">発注番号 {b.batchNo}<br />発行日 {formatJa(b.orderIssuedAt.slice(0, 10))}</p>
      <p>酒造 御中</p>
      <p style={{ textAlign: "right" }}>{s.issuerName}<br />{s.issuerAddress}</p>
      <p>OEM製造委託契約に基づき、下記のとおり仕込みを発注します。</p>
      <table>
        <tbody>
          <tr><th>商品</th><td>本格焼酎 TEGETEGE（原酒）</td></tr>
          <tr><th>数量</th><td>{b.bottles.toLocaleString()} 本（720ml換算・約 {Math.round(b.bottles * 0.72).toLocaleString()} L）</td></tr>
          <tr><th>仕込み開始予定</th><td>{formatJa(b.plannedDate)}</td></tr>
          <tr><th>完成予定</th><td>{formatJa(b.expectedCompletion)}</td></tr>
          <tr><th>引取期限</th><td>完成日から {s.takeBackMonths} か月以内</td></tr>
          <tr><th>備考</th><td style={{ whiteSpace: "pre-wrap" }}>{b.note}</td></tr>
        </tbody>
      </table>
      <div style={{ display: "flex", justifyContent: "space-between", marginTop: 48 }}>
        <div>発注者　{s.issuerName}<br /><br />印　＿＿＿＿＿＿＿＿</div>
        <div>受注者（酒造）<br />受諾日 {b.kuraAcceptedAt ? formatJa(b.kuraAcceptedAt.slice(0, 10)) : "＿＿年＿＿月＿＿日"}<br />印　＿＿＿＿＿＿＿＿</div>
      </div>
    </div>
  );
}
