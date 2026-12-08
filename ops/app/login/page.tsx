import { loginAction } from "../actions";
import { ErrorBox } from "../ui";

export default async function Login({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  return (
    <div style={{ maxWidth: 360, margin: "60px auto", padding: 16 }}>
      <h1>TEGETEGE 受発注 ログイン</h1>
      <ErrorBox error={error} />
      <form action={loginAction} className="card">
        <div className="field"><label>メールアドレス</label><input name="email" type="email" required style={{ width: "100%" }} /></div>
        <div className="field"><label>パスワード</label><input name="password" type="password" required style={{ width: "100%" }} /></div>
        <button type="submit">ログイン</button>
      </form>
    </div>
  );
}
