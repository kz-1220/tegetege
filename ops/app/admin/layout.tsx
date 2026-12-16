import { ActionForm } from "../action-form";
import { accountLabel, requireRole, viewerRole } from "@/lib/auth";
import { logoutAction, setViewAction } from "../actions";
import { getStore, isDemoMode } from "@/lib/store";
import { tastingAlert } from "@/lib/tastings";
import { AdminNav } from "./nav";
import { Flash } from "../flash";

/** 管理画面の共通の枠。管理者はすべて、酒造は「酒造と共有」の画面（仕込み計画・在庫・出荷指示）だけ */
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  await requireRole("kura"); // 酒造または管理者
  const role = await viewerRole();
  const acct = await accountLabel();
  const admin = role === "admin";
  // メニューの件数表示（取得に失敗しても画面は出す）
  const tastingAlerts = admin ? await getStore().listTastings().then((l) => l.filter((t) => tastingAlert(t)).length).catch(() => 0) : 0;
  const newInquiries = admin ? await getStore().listInquiries(500).then((l) => l.filter((q) => q.status === "新規").length).catch(() => 0) : 0;
  const canPreview = acct.roles.includes("admin");
  return (
    <div className="shell">
      <aside className="side">
        <div className="brand">TEGETEGE<small>{admin ? "TT株式会社 受発注管理" : "酒造様用（佐藤焼酎製造場）"}</small></div>
        <AdminNav demo={isDemoMode()} role={role} badges={{ "/admin/tastings": tastingAlerts, "/admin/inquiries": newInquiries }} />
        <div className="account">
          <div className="account-who">
            <span className={`role-chip ${admin ? "admin" : "kura"}`}>{admin ? "管理者" : "酒造"}</span>
            {acct.email && <span className="account-mail" title={acct.email}>{acct.email}</span>}
          </div>
          {canPreview && (
            <ActionForm action={setViewAction}>
              <input type="hidden" name="view" value={admin ? "kura" : "admin"} />
              <button className="side-btn">{admin ? "酒造の見え方を確認" : "管理者の表示に戻る"}</button>
            </ActionForm>
          )}
          {!isDemoMode() && (
            <ActionForm action={logoutAction}>
              <input type="hidden" name="role" value={acct.roles.includes("admin") ? "admin" : "kura"} />
              <button className="side-btn">ログアウト</button>
            </ActionForm>
          )}
        </div>
      </aside>
      <main className="main"><Flash />{!admin && canPreview && <div className="notice">酒造の見え方を表示しています（管理者としてログイン中）。</div>}{children}</main>
    </div>
  );
}
