"use server";
import { revalidatePath } from "next/cache";
import { redirect, unstable_rethrow } from "next/navigation";
import { cookies } from "next/headers";
import { createClient } from "@supabase/supabase-js";
import { getStore, isDemoMode, resetDemoStore } from "@/lib/store";
import { requireRole, roleCookie, TOKEN_COOKIE, type Role } from "@/lib/auth";
import * as svc from "@/lib/orders";
import type { OrderItem, OrderStatus, ProductCode, Route, Settings } from "@/lib/types";
import { todayJST } from "@/lib/dates";
import { normalizeInvoiceNo } from "@/lib/registration";
import { EQ720 } from "@/lib/types";
import * as prodSvc from "@/lib/production-service";
import { attachPhotos, readItems, toShops, validateAdminCustomer, validateShopRows, type ShopRow } from "@/lib/admin-ops";
import { syncLegacy } from "@/lib/shops";

function readShopRows(f: FormData): ShopRow[] {
  const n = Math.min(50, num(f, "shopCount"));
  return Array.from({ length: n }, (_, i) => ({
    id: str(f, `shop${i}.id`), name: str(f, `shop${i}.name`), postalCode: str(f, `shop${i}.postalCode`), prefecture: str(f, `shop${i}.prefecture`),
    address: str(f, `shop${i}.address`), phone: str(f, `shop${i}.phone`), isDelivery: f.get(`shop${i}.isDelivery`) === "on",
    listingConsent: f.get(`shop${i}.listingConsent`) === "on", remove: f.get(`shop${i}.remove`) === "on",
    displayName: str(f, `shop${i}.displayName`), category: str(f, `shop${i}.category`), instagramUrl: str(f, `shop${i}.instagramUrl`),
    mapUrl: str(f, `shop${i}.mapUrl`), photoData: str(f, `shop${i}.photoData`), photoRemove: f.get(`shop${i}.photoRemove`) === "on",
  }));
}

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const num = (f: FormData, k: string) => Number(str(f, k) || 0);

function back(path: string, err?: unknown): never {
  if (err) redirect(`${path}${path.includes("?") ? "&" : "?"}error=${encodeURIComponent(err instanceof Error ? err.message : String(err))}`);
  revalidatePath("/", "layout");
  redirect(path);
}
const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e));
/** 失敗したらエラーを返す（フォームに表示され、入力は残る）。成功したら path へ */
async function run(path: string, fn: () => Promise<unknown>): Promise<{ error: string } | undefined> {
  try { await fn(); } catch (e) { unstable_rethrow(e); return { error: errorText(e) }; }
  back(path);
}

export async function changeStatusAction(f: FormData) {
  await requireRole("admin");
  const id = str(f, "id");
  return run(`/admin/orders/${id}`, () => svc.changeStatus(getStore(), id, str(f, "to") as OrderStatus));
}
export async function overrideRouteAction(f: FormData) {
  await requireRole("admin");
  const id = str(f, "id");
  return run(`/admin/orders/${id}`, () => svc.overrideRoute(getStore(), id, str(f, "route") as Route));
}
export async function splitOrderAction(f: FormData) {
  await requireRole("admin");
  const id = str(f, "id");
  return run(`/admin/orders/${id}`, () => svc.splitOrder(getStore(), id));
}
export async function updateOrderAction(f: FormData) {
  await requireRole("admin");
  const id = str(f, "id");
  const items: OrderItem[] = (["720", "1800"] as ProductCode[])
    .map((p) => ({ product: p, quantity: num(f, `q${p}`) })).filter((i) => i.quantity > 0);
  return run(`/admin/orders/${id}`, async () => {
    if (!items.length) throw new Error("数量を入力してください");
    await svc.updateOrderDetails(getStore(), id, items, str(f, "desiredDate") || null, str(f, "adminNote"));
  });
}
export async function markShippedAction(f: FormData) {
  await requireRole("admin");
  const id = str(f, "id");
  return run(`/admin/orders/${id}`, () => svc.markShipped(getStore(), id, str(f, "shipDate") || todayJST(), str(f, "trackingNo")));
}

export async function approveCustomerAction(f: FormData) {
  await requireRole("admin");
  return run("/admin/customers", () => svc.approveCustomer(getStore(), str(f, "id")));
}
export async function saveCustomerAction(f: FormData) {
  await requireRole("admin");
  const store = getStore();
  return run("/admin/customers", async () => {
    const c = await store.getCustomer(str(f, "id"));
    if (!c) throw new Error("顧客が見つかりません");
    const usual: OrderItem[] = (["720", "1800"] as ProductCode[])
      .map((p) => ({ product: p, quantity: num(f, `u${p}`) })).filter((i) => i.quantity > 0);
    const inv = normalizeInvoiceNo(str(f, "invoiceRegNo"));
    if (inv && !/^T\d{13}$/.test(inv)) throw new Error("登録番号は T＋13桁です");
    const rows = readShopRows(f);
    const { shops, errors } = validateShopRows(rows);
    if (errors.length) throw new Error(errors.join(" ／ "));
    const removed = rows.filter((r) => r.remove && r.id).map((r) => r.id);
    if (removed.length && (await store.listOrders()).some((o) => o.shopId && removed.includes(o.shopId)))
      throw new Error("注文のある店舗は削除できません（配送先のチェックを外してください）");
    await store.saveCustomer(syncLegacy({
      ...c, storeName: str(f, "storeName"), companyKana: str(f, "companyKana"), representative: str(f, "representative"),
      contactName: str(f, "contactName"), phone: str(f, "phone"), contactEmail: str(f, "contactEmail"),
      billingEmail: str(f, "billingEmail"), invoiceRegNo: inv, kanaName: str(f, "kanaName"),
      virtualAccount: str(f, "virtualAccount") || null, monthlyVolume: num(f, "monthlyVolume"), note: str(f, "note"), usualItems: usual,
      shops: await attachPhotos(shops, toShops(shops, c.shops)),
    }));
  });
}

export async function createCustomerAction(f: FormData) {
  await requireRole("admin");
  const store = getStore();
  const v = validateAdminCustomer({
    companyName: str(f, "companyName"), companyKana: str(f, "companyKana"), representative: str(f, "representative"),
    contactName: str(f, "contactName"), contactPhone: str(f, "contactPhone"), contactEmail: str(f, "contactEmail"),
    billingEmail: str(f, "billingEmail"), invoiceRegNo: str(f, "invoiceRegNo"), transferKana: str(f, "transferKana"),
    monthlyVolume: str(f, "monthlyVolume"), note: str(f, "note"), shops: readShopRows(f), confirmed: f.get("confirmed") === "on",
  });
  if (!v.ok) return { error: v.errors.join(" ／ ") };
  const c = { ...v.customer, tastingEnabled: f.get("tasting") === "on" };
  return run(`/admin/customers?created=${c.id}`, async () => {
    await store.saveCustomer({ ...c, shops: await attachPhotos(validateShopRows(readShopRows(f)).shops, c.shops) });
    if (f.get("approveNow") === "on") await svc.approveCustomer(store, c.id);
  });
}

export async function createAdminOrderAction(f: FormData) {
  await requireRole("admin");
  const customerId = str(f, "customerId");
  let id = "";
  try {
    const o = await svc.createOrderByAdmin(getStore(), {
      customerId, shopId: str(f, "shopId"), items: readItems(num(f, "q720"), num(f, "q1800")),
      desiredDate: str(f, "desiredDate") || null, adminNote: str(f, "adminNote"), mode: str(f, "mode") === "ask" ? "ask" : "confirm",
    });
    id = o.id;
  } catch (e) { unstable_rethrow(e); return { error: errorText(e) }; }
  back(`/admin/orders/${id}`);
}

export async function addReceiptAction(f: FormData) {
  await requireRole("admin");
  return run("/admin/stock", async () => {
    const q = num(f, "quantity");
    if (!q) throw new Error("数量を入力してください");
    await getStore().addReceipt({
      id: crypto.randomUUID(), product: str(f, "product") as ProductCode, quantity: q,
      receivedOn: str(f, "receivedOn") || todayJST(), note: str(f, "note"),
    });
    // TTへの入荷は原酒の瓶詰め分として仕込みバッチから払い出す（FIFO）
    if (q > 0) await prodSvc.consumeForBottling(getStore(), q * EQ720[str(f, "product") as ProductCode], `TT入荷 ${q}本`);
  });
}

export async function saveForecastAction(f: FormData) {
  await requireRole("admin");
  const rows = [...f.keys()].filter((k) => k.startsWith("fc:")).map((k) => {
    const [, month, product] = k.split(":");
    return { month, product: product as ProductCode, quantity: Math.max(0, num(f, k)) };
  });
  return run("/admin/summary?saved=1", () => getStore().saveForecast(rows));
}

export async function saveSettingsAction(f: FormData) {
  await requireRole("admin");
  return run("/admin/settings?saved=1", async () => {
    const store = getStore();
    const cur = await store.getSettings();
    const s: Settings = {
      ...cur,
      salesEnabled: f.get("salesEnabled") === "on",
      priceByProduct: { "720": num(f, "price720"), "1800": num(f, "price1800") },
      bottlesPerCase: { "720": num(f, "bpc720") || 6, "1800": num(f, "bpc1800") || 6 },
      ttShippingFee: num(f, "ttShippingFee"),
      kuraShippingFeePerCase: num(f, "kuraShippingFeePerCase"),
      freeShippingMinCases: num(f, "freeShippingMinCases"),
      taxRate: num(f, "taxRatePct") / 100,
      discountMinCases: num(f, "discountMinCases"),
      discountRate: num(f, "discountRatePct") / 100,
      paymentLeadDays: num(f, "paymentLeadDays"),
      reminderDaysBefore: num(f, "reminderDaysBefore"),
      paymentProvider: str(f, "paymentProvider") as Settings["paymentProvider"],
      bankAccountText: str(f, "bankAccountText"),
      invoiceRegNo: str(f, "invoiceRegNo"),
      issuerName: str(f, "issuerName"),
      issuerAddress: str(f, "issuerAddress"),
      tastingEnabled: f.get("tastingEnabled") === "on",
      tastingItems: (["720", "1800"] as ProductCode[]).map((p) => ({ product: p, quantity: num(f, `tasting${p}`) })).filter((i) => i.quantity > 0),
      termsUrl: str(f, "termsUrl") || "/terms",
      realisationRate: num(f, "realisationRatePct") / 100,
      safetyStock: num(f, "safetyStock"),
      safetyRate: Math.max(0, num(f, "safetyRatePct")) / 100,
      productionLeadMonths: Math.max(0, num(f, "productionLeadMonths")),
      minBatchBottles: num(f, "minBatchBottles"),
      takeBackMonths: num(f, "takeBackMonths") || 12,
      takeBackWarnDays: num(f, "takeBackWarnDays"),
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
  return run("/kura", () => svc.kuraMarkShipped(getStore(), str(f, "id"), str(f, "shipDate") || todayJST(), str(f, "trackingNo")));
}

// ---- デモ用シミュレーター（デモモードのみ） ----
function demoOnly() { if (!isDemoMode()) throw new Error("シミュレーターはデモモードでのみ使用できます"); }
export async function simulateTextAction(f: FormData) {
  const user = str(f, "user");
  return run(`/dev/simulate?user=${encodeURIComponent(user)}`, async () => {
    demoOnly();
    await getStore().addOutbox({ id: crypto.randomUUID(), to: user, kind: "incoming", text: str(f, "text"), createdAt: new Date().toISOString() });
    await svc.handleText(getStore(), user, str(f, "text"), null, { bypassSalesGate: f.get("bypass") === "on" });
  });
}
export async function simulatePostbackAction(f: FormData) {
  const user = str(f, "user");
  const r = await run(`/dev/simulate?user=${encodeURIComponent(user)}`, async () => {
    demoOnly();
    await svc.handlePostback(getStore(), user, str(f, "data"), null, { bypassSalesGate: true });
  });
  if (r) back(`/dev/simulate?user=${encodeURIComponent(user)}`, new Error(r.error));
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
  if (error || !data.session) return { error: "メールアドレスまたはパスワードが違います" };
  const { data: p } = await createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
    .from("profiles").select("role").eq("id", data.user!.id).maybeSingle();
  const role = p?.role as Role | undefined;
  if (role !== "admin" && role !== "kura") return { error: "このアカウントには権限が設定されていません" };
  // ロールごとに別のCookieに保存（管理者と酒造に同じブラウザで同時ログインできる）
  const jar = await cookies();
  jar.set(roleCookie(role), data.session.access_token, { httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: data.session.expires_in });
  jar.delete(TOKEN_COOKIE);
  redirect(role === "kura" ? "/kura" : "/admin");
}
/** 指定したロールだけログアウト（もう一方のログインは残る） */
export async function logoutAction(f: FormData) {
  const jar = await cookies();
  const role = str(f, "role");
  if (role === "admin" || role === "kura") jar.delete(roleCookie(role));
  else { jar.delete(roleCookie("admin")); jar.delete(roleCookie("kura")); }
  jar.delete(TOKEN_COOKIE);
  redirect("/login");
}

// ---- 入金 ----
import * as pay from "@/lib/payments/service";
import { parseBankCsv } from "@/lib/payments/csv";

export async function markPaidAction(f: FormData) {
  await requireRole("admin");
  const id = str(f, "id");
  return run(`/admin/orders/${id}`, async () => {
    const o = await getStore().getOrder(id);
    await svc.markPaid(getStore(), id, o?.total ?? 0, "管理者が手動で入金確認");
  });
}
export async function extendDeadlineAction(f: FormData) {
  await requireRole("admin");
  const id = str(f, "id");
  return run(`/admin/orders/${id}`, () => pay.extendDeadline(getStore(), id, str(f, "deadline")));
}
export async function uploadCsvAction(f: FormData) {
  await requireRole("admin");
  const file = f.get("file");
  let text = str(f, "csv");
  if (file && typeof file === "object" && "arrayBuffer" in file && file.size > 0) {
    const buf = Buffer.from(await file.arrayBuffer());
    const utf8 = buf.toString("utf8");
    // 銀行CSVは Shift_JIS が多い
    text = utf8.includes("\uFFFD") ? new TextDecoder("shift_jis").decode(buf) : utf8;
  }
  return run("/admin/payments?imported=1", () => pay.applyIncoming(getStore(), parseBankCsv(text), { sample: isDemoMode() }));
}
export async function applyTxAction(f: FormData) {
  await requireRole("admin");
  return run("/admin/payments", () => pay.applyTransactionToOrder(getStore(), str(f, "txId"), str(f, "orderId")));
}
export async function dismissTxAction(f: FormData) {
  await requireRole("admin");
  return run("/admin/payments", () => pay.dismissTransaction(getStore(), str(f, "txId"), str(f, "note")));
}
export async function runJobsAction(f: FormData) {
  await requireRole("admin");
  return run("/admin/payments?jobs=1", () => pay.runPaymentJobs(getStore(), str(f, "today") || todayJST()));
}
export async function simulatePaymentAction(f: FormData) {
  const user = str(f, "user");
  return run(`/dev/simulate?user=${encodeURIComponent(user)}&paid=1`, async () => {
    demoOnly();
    await pay.applyIncoming(getStore(), [{
      provider: "csv", externalId: crypto.randomUUID(), date: todayJST(), amount: num(f, "amount"),
      payerName: str(f, "payerName"), virtualAccount: str(f, "virtualAccount") || null,
    }], { sample: true });
  });
}

// ---- 取引先・特典 ----
export async function toggleTastingAction(f: FormData) {
  await requireRole("admin");
  return run("/admin/customers", async () => {
    const c = await getStore().getCustomer(str(f, "id"));
    if (c) await getStore().saveCustomer({ ...c, tastingEnabled: !c.tastingEnabled });
  });
}
export async function toggleListedAction(f: FormData) {
  await requireRole("admin");
  return run("/admin/customers", async () => {
    const c = await getStore().getCustomer(str(f, "id"));
    if (!c) return;
    const shopId = str(f, "shopId");
    const shop = c.shops.find((s) => s.id === shopId);
    if (shop && !shop.listed && !c.approved) throw new Error("取引承認前の取引先は公式サイトに載せられません");
    if (shop && !shop.listed && !shop.listingConsent) throw new Error("掲載に同意していない店舗は公式サイトに載せられません");
    if (shop && !shop.listed && !shop.category) throw new Error(`「${shop.name}」の業態が未入力です。編集から業態を選んでください`);
    await getStore().saveCustomer({ ...c, shops: c.shops.map((s) => (s.id === shopId ? { ...s, listed: !s.listed } : s)) });
  });
}

// ---- 仕込み計画 ----
import * as prod from "@/lib/production-service";
import type { BatchStatus } from "@/lib/types";

export async function createBatchAction(f: FormData) {
  await requireRole("admin");
  return run("/admin/production", () => prod.createBatch(getStore(), str(f, "completionDate"), num(f, "bottles"), str(f, "note")));
}
export async function issueProductionOrderAction(f: FormData) {
  await requireRole("admin");
  return run("/admin/production", () => prod.issueProductionOrder(getStore(), str(f, "id")));
}
export async function setBatchStatusAction(f: FormData) {
  await requireRole("admin");
  return run("/admin/production", () => prod.setBatchStatus(getStore(), str(f, "id"), str(f, "status") as BatchStatus, str(f, "date")));
}
export async function publishForecastAction(f: FormData) {
  await requireRole("admin");
  const rows = [...f.keys()].filter((k) => k.startsWith("fc:")).map((k) => {
    const [, month, product] = k.split(":");
    return { month, product: product as ProductCode, quantity: Math.max(0, num(f, k)) };
  });
  return run("/admin/production?published=1", () => prod.publishForecast(getStore(), rows));
}
export async function kuraAcceptAction(f: FormData) {
  await requireRole("kura");
  return run("/kura?tab=production", () => prod.kuraAcceptBatch(getStore(), str(f, "id")));
}

export async function markPaidRowAction(f: FormData) {
  await requireRole("admin");
  return run("/admin/payments", async () => {
    const o = await getStore().getOrder(str(f, "id"));
    if (!o) throw new Error("注文が見つかりません");
    await svc.markPaid(getStore(), o.id, o.total, "管理者が入金確認（振込）");
  });
}
