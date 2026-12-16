import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { isDemoMode } from "./store";
import { serviceClient } from "./store/supabase";

export type Role = "admin" | "kura";
/** 旧Cookie（1つのログインのみ）。読み取りだけ互換で残す */
export const TOKEN_COOKIE = "ops_token";
/** ロールごとのCookie。同じブラウザで管理者と酒造に同時ログインできる */
export const roleCookie = (role: Role) => `ops_token_${role}`;

/** ログインの有効期間（30日）。期限が来たら再ログイン */
export const SESSION_DAYS = 30;
const SESSION_PREFIX = "s1.";
const sessionKey = () => process.env.SESSION_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY || "demo-session-secret";
const sign = (body: string) => createHmac("sha256", sessionKey()).update(body).digest("base64url");

/** ログイン時に発行する、TT独自のセッション（ユーザーID・有効期限に署名）。Supabase のアクセストークン（1時間で切れる）は保存しない */
export function issueSession(userId: string, now = Date.now()): string {
  const body = Buffer.from(JSON.stringify({ u: userId, e: now + SESSION_DAYS * 86400_000 })).toString("base64url");
  return `${SESSION_PREFIX}${body}.${sign(body)}`;
}
/** 署名と期限を確かめてユーザーIDを返す（不正・期限切れは null） */
export function readSession(token: string, now = Date.now()): string | null {
  if (!token.startsWith(SESSION_PREFIX)) return null;
  const [body, sig] = token.slice(SESSION_PREFIX.length).split(".");
  if (!body || !sig) return null;
  const want = Buffer.from(sign(body)), got = Buffer.from(sig);
  if (want.length !== got.length || !timingSafeEqual(want, got)) return null;
  try {
    const p = JSON.parse(Buffer.from(body, "base64url").toString()) as { u: string; e: number };
    return typeof p.u === "string" && p.e > now ? p.u : null;
  } catch { return null; }
}

async function userOfToken(token: string | undefined): Promise<{ role: Role; email: string } | null> {
  if (!token) return null;
  const db = serviceClient();
  // 新しいセッション：署名を確かめ、権限（profiles）はその都度確認する（権限を外せばすぐ入れなくなる）
  const uid = readSession(token);
  if (uid) {
    const [{ data: p }, { data: u }] = await Promise.all([
      db.from("profiles").select("role").eq("id", uid).maybeSingle(),
      db.auth.admin.getUserById(uid),
    ]);
    return p?.role && u.user ? { role: p.role as Role, email: u.user.email ?? uid } : null;
  }
  if (token.startsWith(SESSION_PREFIX)) return null;
  // 旧方式（Supabase のアクセストークン）。切り替え前にログインした人のため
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
