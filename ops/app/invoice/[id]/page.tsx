import { notFound } from "next/navigation";
import { getStore } from "@/lib/store";
import { currentRole } from "@/lib/auth";
import { checkInvoiceToken } from "@/lib/invoice";
import { PRODUCTS } from "@/lib/types";
import { formatJa } from "@/lib/dates";
import { yen } from "@/lib/pricing";

export const metadata = { title: "請求書 | TEGETEGE" };

/** 適格請求書（インボイス）。お客様はLINEで届く署名付きURL、管理者はログインで閲覧 */
export default async function Invoice({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ t?: string }> }) {
  const { id } = await params;
  const { t } = await searchParams;
  const role = await currentRole();
  if (!checkInvoiceToken(id, t) && role !== "admin" && role !== "demo") notFound();
  const store = getStore();
  const o = await store.getOrder(id);
  if (!o) notFound();
  const [c, s] = await Promise.all([store.getCustomer(o.customerId), store.getSettings()]);
  const issued = o.createdAt.slice(0, 10);
  const taxable = o.subtotal - o.discount + o.shippingFee;
  const pct = Math.round(s.taxRate * 100);
  return (
    <div style={{ maxWidth: 760, margin: "24px auto", background: "#fff", padding: "36px 40px", border: "1px solid var(--line)" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
        <div>
          <h1 style={{ fontSize: 26, letterSpacing: ".3em" }}>請求書</h1>
          <p style={{ fontSize: 16, borderBottom: "1px solid var(--ink)", paddingBottom: 4 }}>{c?.storeName ?? ""} 御中</p>
          <p className="small">請求番号 {o.orderNo}<br />発行日 {formatJa(issued)}<br />お振込期限 {formatJa(o.paymentDeadline)}</p>
        </div>
        <div className="small" style={{ textAlign: "right" }}>
          <b style={{ fontSize: 15 }}>{s.issuerName}</b><br />{s.issuerAddress}<br />
          登録番号 {s.invoiceRegNo}
        </div>
      </div>
      <div style={{ background: "var(--cream)", padding: "12px 16px", margin: "16px 0", display: "flex", justifyContent: "space-between" }}>
        <b>ご請求金額（税込）</b><b style={{ fontSize: 22 }}>{yen(o.total)}</b>
      </div>
      <table>
        <thead><tr><th>品目</th><th className="num">数量</th><th className="num">単価（税抜）</th><th className="num">金額（税抜）</th><th>税率</th></tr></thead>
        <tbody>
          {o.items.map((i) => (
            <tr key={i.product}><td>焼酎 {PRODUCTS[i.product]}</td><td className="num">{i.quantity}本</td>
              <td className="num">{yen(s.priceByProduct[i.product])}</td><td className="num">{yen(i.quantity * s.priceByProduct[i.product])}</td><td>{pct}%</td></tr>
          ))}
          {o.discount > 0 && <tr><td>まとめ買い割引</td><td /><td /><td className="num">−{yen(o.discount)}</td><td>{pct}%</td></tr>}
          {o.shippingFee > 0 && <tr><td>送料</td><td /><td /><td className="num">{yen(o.shippingFee)}</td><td>{pct}%</td></tr>}
        </tbody>
      </table>
      <table style={{ width: 320, marginLeft: "auto", marginTop: 12 }}>
        <tbody>
          <tr><td>{pct}%対象（税抜）</td><td className="num">{yen(taxable)}</td></tr>
          <tr><td>消費税（{pct}%）</td><td className="num">{yen(o.tax)}</td></tr>
          <tr><td><b>合計（税込）</b></td><td className="num"><b>{yen(o.total)}</b></td></tr>
        </tbody>
      </table>
      <p className="small">お振込先: {s.bankAccountText}<br />
        振込依頼人名の前に照合番号「{o.payRef}」を付けてください（専用口座の場合は不要）。振込手数料はお客様負担でお願いします。</p>
      <p className="small muted">※消費税は請求書ごとに税率別に計算し、円未満を切り捨てています。軽減税率対象品目はありません。<br />
        20歳未満の者の飲酒は法律で禁止されています。</p>
      {o.paidAt && <p style={{ color: "var(--green)", fontWeight: 700 }}>入金確認済（{formatJa(o.paidAt.slice(0, 10))}）</p>}
    </div>
  );
}
