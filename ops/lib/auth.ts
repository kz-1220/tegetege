import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { isDemoMode } from "./store";
import { serviceClient } from "./store/supabase";

export type Role = "admin" | "kura";
export const TOKEN_COOKIE = "ops_token";

/** 現在のロール。デモモードでは認証なしで全画面を閲覧できる */
export async function currentRole(): Promise<Role | "demo" | null> {
  if (isDemoMode()) return "demo";
  const token = (await cookies()).get(TOKEN_COOKIE)?.value;
  if (!token) return null;
  const db = serviceClient();
  const { data } = await db.auth.getUser(token);
  if (!data.user) return null;
  const { data: p } = await db.from("profiles").select("role").eq("id", data.user.id).maybeSingle();
  return (p?.role as Role) ?? null;
}

export async function requireRole(role: Role) {
  const r = await currentRole();
  if (r === "demo" || r === role || (role === "kura" && r === "admin")) return r;
  redirect("/login");
}
