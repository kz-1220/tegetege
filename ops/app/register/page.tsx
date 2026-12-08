import { readRegisterToken } from "@/lib/regtoken";
import { getStore } from "@/lib/store";
import { RegisterForm } from "./form";

export const metadata = { title: "お取引登録 | TEGETEGE" };

export default async function Register({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token } = await searchParams;
  const user = readRegisterToken(token);
  const s = await getStore().getSettings();
  return (
    <div className="kura">
      <header><b>TEGETEGE</b> お取引登録（業務用）</header>
      <section style={{ paddingTop: 12 }}>
        {!user ? <div className="error">登録リンクが無効です。LINEのトーク画面からもう一度開いてください。</div> : (
          <RegisterForm token={token!} termsUrl={s.termsUrl} liffId={process.env.LIFF_ID ?? ""} conditions={[
            "お支払いは前払い（銀行振込）です。請求書はメールでお送りします。振込手数料はお客様負担です。",
            `価格: 720ml ${s.priceByProduct["720"].toLocaleString()}円（税抜）。${s.discountMinCases}ケース以上で${Math.round(s.discountRate * 100)}%引き。`,
            `送料: ${s.freeShippingMinCases}ケース以上で無料。それ未満は所定の送料がかかります。`,
            "お届けは入金確認後です。振込期限はお届け希望日の7日前です。",
          ]} />
        )}
      </section>
    </div>
  );
}
