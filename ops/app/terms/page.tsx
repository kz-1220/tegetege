import { getStore } from "@/lib/store";

export const metadata = { title: "お取引条件 | TEGETEGE" };

export default async function Terms() {
  const s = await getStore().getSettings();
  return (
    <div className="kura">
      <header><b>TEGETEGE</b> 業務用お取引条件</header>
      <section className="small" style={{ paddingTop: 12 }}>
        <ol style={{ paddingLeft: 18, lineHeight: 1.9 }}>
          <li>お取引は飲食店等の事業者様に限ります。ご注文者は20歳以上の方に限ります。</li>
          <li>価格は 720ml {s.priceByProduct["720"].toLocaleString()}円（税抜）です。{s.discountMinCases}ケース（ケース換算）以上で商品代金を{Math.round(s.discountRate * 100)}%割引します。</li>
          <li>送料は{s.freeShippingMinCases}ケース以上で無料、それ未満は所定の送料（税抜）を申し受けます。</li>
          <li>お支払いは前払い（銀行振込）です。お振込期限はお届け希望日の{s.paymentLeadDays}日前です。振込手数料はお客様のご負担です。期限までにご入金がない場合、在庫の確保を解除します。</li>
          <li>請求書（適格請求書）はご登録のメールアドレスにお送りします。登録番号 {s.invoiceRegNo}</li>
          <li>お届けはご入金確認後です。大阪府内の少量のご注文は当社から、それ以外は蔵元から直送します。</li>
          <li>Webサイトへの取扱店掲載は、ご同意いただいた店舗に限り行います。いつでも取り下げられます。</li>
        </ol>
        <p className="muted">20歳未満の者の飲酒は法律で禁止されています。（本ページは雛形です。正式な条件は契約書・利用規約をご確認ください）</p>
      </section>
    </div>
  );
}
