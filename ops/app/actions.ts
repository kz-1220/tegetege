"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { createClient } from "@supabase/supabase-js";
import { getStore, isDemoMode, resetDemoStore } from "@/lib/store";
import { requireRole, TOKEN_COOKIE } from "@/lib/auth";
import * as svc from "@/lib/orders";
import type { OrderItem, OrderStatus, ProductCode, Route, Settings } from "@/lib/types";
import { todayJST } from "@/lib/dates";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const num = (f: FormData, k: string) => Number(str(f, k) || 0);

function back(path: string, err?: unknown): never {
  if (err) redirect(`${path}${path.includes("?") ? "&" : "?"}error=${encodeURIComponent(err instanceof Error ? err.message : String(err))}`);
  revalidatePath("/", "layout");
  redirect(path);
}
async function run(path: string, fn: () => Promise<unknown>) {
  try { await fn(); } catch (e) { back(path, e); }
  back(path);
}

export async function changeStatusAction(f: FormData) {
  await requireRole("admin");
  const id = str(f, "id");
  await run(`/admin/orders/${id}`, () => svc.changeStatus(getStore(), id, str(f, "to") as OrderStatus));
}
export async function overrideRouteAction(f: FormData) {
  await requireRole("admin");
  const id = str(f, "id");
  await run(`/admin/orders/${id}`, () => svc.overrideRoute(getStore(), id, str(f, "route") as Route));
}
export async function splitOrderAction(f: FormData) {
  await requireRole("admin");
  const id = str(f, "id");
  await run(`/admin/orders/${id}`, () => svc.splitOrder(getStore(), id));
}
export async function updateOrderAction(f: FormData) {
  await requireRole("admin");
  const id = str(f, "id");
  const items: OrderItem[] = (["720", "1800"] as ProductCode[])
    .map((p) => ({ product: p, quantity: num(f, `q${p}`) })).filter((i) => i.quantity > 0);
  await run(`/admin/orders/${id}`, async () => {
    if (!items.length) throw new Error("数量を入力してください");
    await svc.updateOrderDetails(getStore(), id, items, str(f, "desiredDate") || null, str(f, "adminNote"));
  });
}
export async function markShippedAction(f: FormData) {
  await requireRole("admin");
  const id = str(f, "id");
  await run(`/admin/orders/${id}`, () => svc.markShipped(getStore(), id, str(f, "shipDate") || todayJST(), str(f, "trackingNo")));
}

export async function approveCustomerAction(f: FormData) {
  await requireRole("admin");
  await run("/admin/customers", () => svc.approveCustomer(getStore(), str(f, "id")));
}
export async function saveCustomerAction(f: FormData) {
  await requireRole("admin");
  const store = getStore();
  await run("/admin/customers", async () => {
    const c = await store.getCustomer(str(f, "id"));
    if (!c) throw new Error("顧客が見つかりません");
    const usual: OrderItem[] = (["720", "1800"] as ProductCode[])
      .map((p) => ({ product: p, quantity: num(f, `u${p}`) })).filter((i) => i.quantity > 0);
    await store.saveCustomer({
      ...c, storeName: str(f, "storeName"), contactName: str(f, "contactName"), phone: str(f, "phone"),
      postalCode: str(f, "postalCode"), address: str(f, "address"), note: str(f, "note"), usualItems: usual,
    });
  });
}

export async function addReceiptAction(f: FormData) {
  await requireRole("admin");
  await run("/admin/stock", async () => {
    const q = num(f, "quantity");
    if (!q) throw new Error("数量を入力してください");
    await getStore().addReceipt({
      id: crypto.randomUUID(), product: str(f, "product") as ProductCode, quantity: q,
      receivedOn: str(f, "receivedOn") || todayJST(), note: str(f, "note"),
    });
  });
}

export async function saveForecastAction(f: FormData) {
  await requireRole("admin");
  const rows = [...f.keys()].filter((k) => k.startsWith("fc:")).map((k) => {
    const [, month, product] = k.split(":");
    return { month, product: product as ProductCode, quantity: Math.max(0, num(f, k)) };
  });
  await run("/admin/summary?saved=1", () => getStore().saveForecast(rows));
}

export async function saveSettingsAction(f: FormData) {
  await requireRole("admin");
  await run("/admin/settings?saved=1", async () => {
    const store = getStore();
    const cur = await store.getSettings();
    const s: Settings = {
      ...cur,
      salesEnabled: f.get("salesEnabled") === "on",
      priceByProduct: { "720": num(f, "price720"), "1800": num(f, "price1800") },
      bottlesPerCase: { "720": num(f, "bpc720") || 6, "1800": num(f, "bpc1800") || 6 },
      ttShippingFee: num(f, "ttShippingFee"),
      kuraShippingFeePerCase: num(f, "kuraShippingFeePerCase"),
      freeShippingThreshold: num(f, "freeShippingThreshold"),
      ttMaxCases: num(f, "ttMaxCases"),
      ttPrefectures: str(f, "ttPrefectures").split(/[,、\s]+/).filter(Boolean),
      ttLeadDays: num(f, "ttLeadDays"),
      kuraLeadDays: num(f, "kuraLeadDays"),
    };
    await store.saveSettings(s);
  });
}

export async function kuraShipAction(f: FormData) {
  await requireRole("kura");
  await run("/kura", () => svc.kuraMarkShipped(getStore(), str(f, "id"), str(f, "shipDate") || todayJST(), str(f, "trackingNo")));
}

// ---- デモ用シミュレーター（デモモードのみ） ----
function demoOnly() { if (!isDemoMode()) throw new Error("シミュレーターはデモモードでのみ使用できます"); }
export async function simulateTextAction(f: FormData) {
  const user = str(f, "user");
  await run(`/dev/simulate?user=${encodeURIComponent(user)}`, async () => {
    demoOnly();
    await getStore().addOutbox({ id: crypto.randomUUID(), to: user, kind: "incoming", text: str(f, "text"), createdAt: new Date().toISOString() });
    await svc.handleText(getStore(), user, str(f, "text"), null, { bypassSalesGate: f.get("bypass") === "on" });
  });
}
export async function simulatePostbackAction(f: FormData) {
  const user = str(f, "user");
  await run(`/dev/simulate?user=${encodeURIComponent(user)}`, async () => {
    demoOnly();
    await svc.handlePostback(getStore(), user, str(f, "data"), null, { bypassSalesGate: true });
  });
}
export async function resetDemoAction() {
  demoOnly();
  resetDemoStore();
  back("/dev/simulate");
}

// ---- ログイン ----
export async function loginAction(f: FormData) {
  if (isDemoMode()) redirect("/admin");
  const sb = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_ANON_KEY!, { auth: { persistSession: false } });
  const { data, error } = await sb.auth.signInWithPassword({ email: str(f, "email"), password: str(f, "password") });
  if (error || !data.session) redirect("/login?error=" + encodeURIComponent("メールアドレスまたはパスワードが違います"));
  (await cookies()).set(TOKEN_COOKIE, data.session.access_token, {
    httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: data.session.expires_in,
  });
  const { data: p } = await createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
    .from("profiles").select("role").eq("id", data.user!.id).maybeSingle();
  redirect(p?.role === "kura" ? "/kura" : "/admin");
}
export async function logoutAction() {
  (await cookies()).delete(TOKEN_COOKIE);
  redirect("/login");
}
