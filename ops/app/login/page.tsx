import { ActionForm } from "../action-form";
import { loginAction } from "../actions";
import { ErrorBox } from "../ui";
import { currentRoles } from "@/lib/auth";
import { isDemoMode } from "@/lib/store";

export default async function Login({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  const roles = isDemoMode() ? [] : await currentRoles();
  return (
    <div style={{ maxWidth: 360, margin: "60px auto", padding: 16 }}>
      <h1>TEGETEGE 受発注 ログイン</h1>
      <ErrorBox error={error} />
      {roles.length > 0 && (
        <div className="notice">ログイン中: {roles.includes("admin") && <a href="/admin">管理者</a>}{roles.length > 1 && " ／ "}{roles.includes("kura") && <a href="/admin/shipping">酒造</a>}
          <div className="small">別のアカウントでログインしても、ログイン中のアカウントはそのまま残ります（管理者と酒造は同時にログインできます）。</div></div>
      )}
      <ActionForm action={loginAction} className="card">
        <div className="field"><label>メールアドレス</label><input name="email" type="email" required style={{ width: "100%" }} /></div>
        <div className="field"><label>パスワード</label><input name="password" type="password" required style={{ width: "100%" }} /></div>
        <button type="submit">ログイン</button>
      </ActionForm>
    </div>
  );
}
