import { ActionForm } from "../action-form";
import { requireRole } from "@/lib/auth";
import { logoutAction } from "../actions";
import { isDemoMode } from "@/lib/store";
import { AdminNav } from "./nav";
import { Flash } from "../flash";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  await requireRole("admin");
  return (
    <div className="shell">
      <aside className="side">
        <div className="brand">TEGETEGE<small>TT株式会社 受発注管理</small></div>
        <AdminNav demo={isDemoMode()} />
        {!isDemoMode() && <ActionForm action={logoutAction} style={{ padding: "16px 20px" }}><input type="hidden" name="role" value="admin" /><button className="secondary">ログアウト（管理者）</button></ActionForm>}
      </aside>
      <main className="main"><Flash />{children}</main>
    </div>
  );
}
