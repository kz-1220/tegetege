import { ActionForm } from "../action-form";
import { requireRole } from "@/lib/auth";
import { logoutAction } from "../actions";
import { getStore, isDemoMode } from "@/lib/store";
import { tastingAlert } from "@/lib/tastings";
import { AdminNav } from "./nav";
import { Flash } from "../flash";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  await requireRole("admin");
  // 試飲のアラート件数をメニューに表示（取得に失敗しても画面は出す）
  const tastingAlerts = await getStore().listTastings().then((l) => l.filter((t) => tastingAlert(t)).length).catch(() => 0);
  const newInquiries = await getStore().listInquiries(500).then((l) => l.filter((q) => q.status === "新規").length).catch(() => 0);
  return (
    <div className="shell">
      <aside className="side">
        <div className="brand">TEGETEGE<small>TT株式会社 受発注管理</small></div>
        <AdminNav demo={isDemoMode()} badges={{ "/admin/tastings": tastingAlerts, "/admin/inquiries": newInquiries }} />
        {!isDemoMode() && <ActionForm action={logoutAction} style={{ padding: "16px 20px" }}><input type="hidden" name="role" value="admin" /><button className="secondary">ログアウト（管理者）</button></ActionForm>}
      </aside>
      <main className="main"><Flash />{children}</main>
    </div>
  );
}
