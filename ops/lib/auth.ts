import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { isDemoMode } from "./store";
import { serviceClient } from "./store/supabase";

export type Role = "admin" | "kura";
/** 旧Cookie（1つのログインのみ）。読み取りだけ互換で残す */
export const TOKEN_COOKIE = "ops_token";
/** ロールごとのCookie。同じブラウザで管理者と酒造に同時ログインできる */
export const roleCookie = (role: Role) => `ops_token_${role}`;

async function userOfToken(token: string | undefined): Promise<{ role: Role; email: string } | null> {
  if (!token) return null;
  const db = serviceClient();
  const { data } = await db.auth.getUser(token);
  if (!data.user) return null;
  const { data: p } = await db.from("profiles").select("role").eq("id", data.user.id).maybeSingle();
  return p?.role ? { role: p.role as Role, email: data.user.email ?? data.user.id } : null;
}
async function roleOfToken(token: string | undefined): Promise<Role | null> {
  return (await userOfToken(token))?.role ?? null;
}

/** 作業ログ用: 操作した人（管理画面なら管理者、酒造ポータルなら酒造のアカウント） */
export async function currentActor(prefer: Role = "admin"): Promise<{ actor: string; role: string }> {
  if (isDemoMode()) return { actor: "デモ", role: "demo" };
  const jar = await cookies();
  const order: Role[] = prefer === "kura" ? ["kura", "admin"] : ["admin", "kura"];
  for (const r of order) {
    const u = await userOfToken(jar.get(roleCookie(r))?.value);
    if (u) return { actor: u.email, role: u.role };
  }
  return { actor: "不明", role: "" };
}

/** ログイン中のロール（管理者・酒造の両方にログインしていることがある） */
export async function currentRoles(): Promise<Role[]> {
  const jar = await cookies();
  const found = await Promise.all([
    roleOfToken(jar.get(roleCookie("admin"))?.value),
    roleOfToken(jar.get(roleCookie("kura"))?.value),
    roleOfToken(jar.get(TOKEN_COOKIE)?.value),
  ]);
  return (["admin", "kura"] as Role[]).filter((r) => found.includes(r));
}

/** 現在のロール（管理者を優先）。デモモードでは認証なしで全画面を閲覧できる */
export async function currentRole(): Promise<Role | "demo" | null> {
  if (isDemoMode()) return "demo";
  return (await currentRoles())[0] ?? null;
}

/** 酒造ポータルは酒造でログインしていればそのアカウント、なければ管理者でも閲覧できる */
export async function requireRole(role: Role) {
  if (isDemoMode()) return "demo";
  const roles = await currentRoles();
  if (roles.includes(role)) return role;
  if (role === "kura" && roles.includes("admin")) return "admin";
  // 酒造のアカウントで管理者だけの画面を開いたら、酒造と共有の画面へ
  if (role === "admin" && roles.includes("kura")) redirect("/admin/shipping");
  redirect("/login");
}

/** 画面を見ている人の立場（管理者を優先）。デモモードは管理者として表示 */
export const VIEW_COOKIE = "ops_view";
export async function viewerRole(): Promise<Role> {
  const preview = (await cookies()).get(VIEW_COOKIE)?.value === "kura";
  if (isDemoMode()) return preview ? "kura" : "admin";
  const roles = await currentRoles();
  return roles.includes("admin") && !preview ? "admin" : "kura";
}

/** ログイン中のアカウント（サイドバーの表示用） */
export async function accountLabel(): Promise<{ email: string; roles: Role[] }> {
  if (isDemoMode()) return { email: "デモ", roles: ["admin", "kura"] };
  const jar = await cookies();
  const roles = await currentRoles();
  for (const r of ["admin", "kura"] as Role[]) {
    const u = await userOfToken(jar.get(roleCookie(r))?.value);
    if (u) return { email: u.email, roles };
  }
  return { email: "", roles };
}
