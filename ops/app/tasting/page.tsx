import { readTastingToken } from "@/lib/regtoken";
import { TastingForm } from "./form";

export const metadata = { title: "試飲のお申し込み | TEGETEGE" };

export default async function Tasting({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token } = await searchParams;
  const user = readTastingToken(token);
  return (
    <div className="kura">
      <header><b>TEGETEGE</b> 試飲のお申し込み（業務用）</header>
      <section style={{ paddingTop: 12 }}>
        {!user ? <div className="error">申込リンクが無効です。LINEのトーク画面で「試飲」と送ると、申込リンクが届きます。</div> : <TastingForm token={token!} />}
      </section>
    </div>
  );
}
