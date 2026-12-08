import type { Customer, Order, Settings } from "./types";
import { PRODUCTS } from "./types";
import { yen } from "./pricing";
import { formatJa } from "./dates";
import { invoiceUrl } from "./invoice";
import type { Mail } from "./mail";

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

/** 適格請求書メール（HTML本文に必要事項を記載し、Web版請求書へのリンクを付ける。PDF添付は未対応） */
export function invoiceEmail(o: Order, c: Customer, s: Settings, bankText: string, needsRef: boolean): Mail {
  const pct = Math.round(s.taxRate * 100);
  const taxable = o.subtotal - o.discount + o.shippingFee;
  const url = invoiceUrl(o.id);
  const rows = [
    ...o.items.map((i) => [`焼酎 ${PRODUCTS[i.product]}`, `${i.quantity}本`, yen(s.priceByProduct[i.product]), yen(i.quantity * s.priceByProduct[i.product]), `${pct}%`]),
    ...(o.discount ? [["まとめ買い割引", "", "", "−" + yen(o.discount), `${pct}%`]] : []),
    ...(o.shippingFee ? [["送料", "", "", yen(o.shippingFee), `${pct}%`]] : []),
  ];
  const td = 'style="padding:6px 8px;border-bottom:1px solid #E7DCC4"';
  const html = `<div style="font-family:sans-serif;color:#2A2622;max-width:640px">
<h2 style="letter-spacing:.2em">請求書</h2>
<p>${esc(c.storeName)} 御中</p>
<p style="font-size:13px">請求番号 ${o.orderNo}／発行日 ${formatJa(o.createdAt.slice(0, 10))}<br>
発行者 ${esc(s.issuerName)} ${esc(s.issuerAddress)}<br>登録番号 ${esc(s.invoiceRegNo)}</p>
<p style="background:#F6F1E6;padding:10px 14px;font-size:18px"><b>ご請求金額（税込） ${yen(o.total)}</b><br>
<span style="font-size:13px">お振込期限 ${formatJa(o.paymentDeadline)}</span></p>
<table style="border-collapse:collapse;width:100%;font-size:13px"><tr><th align="left">品目</th><th>数量</th><th>単価（税抜）</th><th>金額（税抜）</th><th>税率</th></tr>
${rows.map((r) => `<tr>${r.map((x) => `<td ${td}>${esc(x)}</td>`).join("")}</tr>`).join("\n")}</table>
<p style="text-align:right;font-size:13px">${pct}%対象（税抜） ${yen(taxable)}<br>消費税（${pct}%） ${yen(o.tax)}<br><b>合計（税込） ${yen(o.total)}</b></p>
<p style="font-size:13px">お振込先: ${esc(bankText)}${needsRef ? `<br>振込依頼人名の前に照合番号「${o.payRef}」を付けてください。` : ""}<br>振込手数料はお客様負担でお願いします。</p>
<p style="font-size:13px">請求書（印刷・PDF保存用）: <a href="${url}">${url}</a></p>
<p style="font-size:11px;color:#7a7065">消費税は請求書ごとに税率別に計算し、円未満を切り捨てています。20歳未満の者の飲酒は法律で禁止されています。</p></div>`;
  const text = `${c.storeName} 御中\n請求番号 ${o.orderNo}\nご請求金額（税込） ${yen(o.total)}（${pct}%対象 ${yen(taxable)}・消費税 ${yen(o.tax)}）\nお振込期限 ${formatJa(o.paymentDeadline)}\nお振込先 ${bankText}\n${needsRef ? `照合番号 ${o.payRef}\n` : ""}登録番号 ${s.invoiceRegNo}\n請求書: ${url}`;
  return { to: c.billingEmail, subject: `【TEGETEGE】請求書 ${o.orderNo}（${yen(o.total)}）`, html, text };
}
