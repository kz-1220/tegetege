import { ActionForm } from "../action-form";
import { requireRole } from "@/lib/auth";
import { logoutAction } from "../actions";
import { isDemoMode } from "@/lib/store";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  await requireRole("admin");
  return (
    <div className="shell">
      <aside className="side">
        <div className="brand">TEGETEGE<small>TT株式会社 受発注管理</small></div>
        <nav>
          <a href="/admin">注文一覧</a>
          <a href="/admin/orders/new">注文を入力</a>
          <a href="/admin/schedule">配送スケジュール</a>
          <a href="/admin/payments">入金・消込</a>
          <a href="/admin/customers">取引先</a>
          <a href="/admin/production">仕込み計画</a>
          <a href="/admin/stock">TT在庫</a>
          <a href="/admin/summary">月次集計・予測</a>
          <a href="/admin/settings">設定</a>
          <a href="/kura">酒造ポータル</a>
          {isDemoMode() && <a href="/dev/simulate">LINEシミュレーター</a>}
        </nav>
        {!isDemoMode() && <ActionForm action={logoutAction} style={{ padding: "16px 20px" }}><input type="hidden" name="role" value="admin" /><button className="secondary">ログアウト（管理者）</button></ActionForm>}
      </aside>
      <main className="main">{children}</main>
    </div>
  );
}
