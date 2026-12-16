"use server";
import { revalidatePath } from "next/cache";
import { redirect, unstable_rethrow } from "next/navigation";
import { cookies } from "next/headers";
import { createClient } from "@supabase/supabase-js";
import { getStore, isDemoMode, resetDemoStore } from "@/lib/store";
import { currentActor, requireRole, roleCookie, issueSession, SESSION_DAYS, TOKEN_COOKIE, VIEW_COOKIE, type Role } from "@/lib/auth";
import { audit, formDetail } from "@/lib/audit";
import * as svc from "@/lib/orders";
import type { OrderItem, OrderStatus, ProductCode, Route, Settings, StockLocation, TTLocation } from "@/lib/types";
import { todayJST } from "@/lib/dates";
import { normalizeInvoiceNo } from "@/lib/registration";
import { EQ720 } from "@/lib/types";
import * as prodSvc from "@/lib/production-service";
import * as tasting from "@/lib/tastings";
import * as del from "@/lib/deletion";
import * as stockOps from "@/lib/stock-ops";
import { attachPhotos, readItems, toShops, validateCompanyEdit, validateAdminCustomer, validateShopRows, type ShopRow } from "@/lib/admin-ops";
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
/** 作業ログに出す操作名 */
const ACTION_LABEL: Record<string, string> = {
  changeStatusAction: "注文のステータス変更", overrideRouteAction: "注文のルート変更", splitOrderAction: "注文の分割", updateOrderAction: "注文内容の修正",
  markShippedAction: "発送登録（TT）", markPaidAction: "入金確認（注文詳細）", markPaidRowAction: "入金確認（入金一覧）", extendDeadlineAction: "振込期限の延長",
  createAdminOrderAction: "注文の入力（管理画面）", deleteOrderAction: "注文の削除",
  approveCustomerAction: "取引承認", saveCustomerAction: "取引先の編集", createCustomerAction: "取引先の登録（管理画面）", toggleListedAction: "公式サイト掲載の切替",
  toggleTastingAction: "試飲ボトル設定の切替", deleteCustomerAction: "取引先の削除",
  addReceiptAction: "在庫の記録", saveForecastAction: "予測の保存", publishForecastAction: "6か月予測の確定・送付", saveSettingsAction: "設定の保存",
  createBatchAction: "仕込みの追加", issueProductionOrderAction: "仕込み発注", setBatchStatusAction: "仕込みの状態更新",
  applyTxAction: "入金の充当", dismissTxAction: "入金を対応済みに", uploadCsvAction: "入出金CSVの取込", runJobsAction: "日次ジョブの手動実行",
  kuraShipAction: "発送登録（酒造）", kuraAcceptAction: "仕込み発注の受諾（酒造）",
  createTastingAdminAction: "試飲の手動登録", approveTastingAction: "試飲の承認", declineTastingAction: "試飲の見送り", shipTastingAction: "試飲の発送登録",
  setTastingDatesAction: "試飲の日付修正", sendTastingFollowupAction: "試飲フォローの送信", markTastingFollowedAction: "試飲をフォロー済に",
  saveTastingNoteAction: "試飲のメモ", deleteTastingAction: "試飲の削除",
  setInquiryStatusAction: "お問い合わせの状態変更", deleteInquiryAction: "お問い合わせの削除", draftInquiryReplyAction: "お問い合わせの返信下書き作成", inquiryReplyAction: "お問い合わせの返信下書き保存",
  simulateTextAction: "LINEシミュレーター", simulatePaymentAction: "入金シミュレーター", loginAction: "ログイン", logoutAction: "ログアウト",
};
const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e));
/** 失敗したらエラーを返す（フォームに表示され、入力は残る）。成功したら path へ */
/**
 * 失敗したらエラーを返す（フォームに表示され、入力は残る）。成功したら path へ。
 * ctx を渡すと、成功・失敗とも作業ログに残す（誰が・何を・入力内容）
 */
async function run(path: string, fn: () => Promise<unknown>, done?: string, ctx?: { f?: FormData; name: string }): Promise<{ error: string } | undefined> {
  let err: string | null = null;
  try { await fn(); } catch (e) { unstable_rethrow(e); err = errorText(e); }
  const msg = done ?? (path.match(/[?&]done=([^&]+)/) ? decodeURIComponent(path.match(/[?&]done=([^&]+)/)![1]) : undefined);
  if (ctx) {
    const who = await currentActor(ctx.name.startsWith("kura") ? "kura" : "admin");
    await audit(getStore(), { ...who, action: ACTION_LABEL[ctx.name] ?? ctx.name, summary: err ? `失敗: ${err}` : msg ?? "実行しました", detail: ctx.f ? formDetail(ctx.f) : undefined });
  }
  if (err) return { error: err };
  back(done ? `${path}${path.includes("?") ? "&" : "?"}done=${encodeURIComponent(done)}` : path);
}

export async function changeStatusAction(f: FormData) {
  await requireRole("admin");
  const id = str(f, "id");
  return run(`/admin/orders/${id}?done=%E3%82%B9%E3%83%86%E3%83%BC%E3%82%BF%E3%82%B9%E3%82%92%E5%A4%89%E6%9B%B4%E3%81%97%E3%81%BE%E3%81%97%E3%81%9F`, () => svc.changeStatus(getStore(), id, str(f, "to") as OrderStatus), undefined, { f, name: "changeStatusAction" });
}
export async function overrideRouteAction(f: FormData) {
  await requireRole("admin");
  const id = str(f, "id");
  return run(`/admin/orders/${id}?done=%E3%83%AB%E3%83%BC%E3%83%88%E3%82%92%E5%A4%89%E6%9B%B4%E3%81%97%E3%81%BE%E3%81%97%E3%81%9F`, () => svc.overrideRoute(getStore(), id, str(f, "route") as Route), undefined, { f, name: "overrideRouteAction" });
}
export async function splitOrderAction(f: FormData) {
  await requireRole("admin");
  const id = str(f, "id");
  return run(`/admin/orders/${id}?done=%E6%B3%A8%E6%96%87%E3%82%92%E5%88%86%E5%89%B2%E3%81%97%E3%81%BE%E3%81%97%E3%81%9F`, () => svc.splitOrder(getStore(), id), undefined, { f, name: "splitOrderAction" });
}
export async function updateOrderAction(f: FormData) {
  await requireRole("admin");
  const id = str(f, "id");
  const items: OrderItem[] = (["720", "1800"] as ProductCode[])
    .map((p) => ({ product: p, quantity: num(f, `q${p}`) })).filter((i) => i.quantity > 0);
  return run(`/admin/orders/${id}?done=%E6%B3%A8%E6%96%87%E5%86%85%E5%AE%B9%E3%82%92%E4%BF%9D%E5%AD%98%E3%81%97%E3%81%BE%E3%81%97%E3%81%9F`, async () => {
    if (!items.length) throw new Error("数量を1本以上入力してください");
    await svc.updateOrderDetails(getStore(), id, items, str(f, "desiredDate") || null, str(f, "adminNote"));
    await svc.setDeliveryOptions(getStore(), id, {
      desiredDate: (await getStore().getOrder(id))?.desiredDate ?? null,
      desiredTime: str(f, "desiredTime") || null, shipFrom: (str(f, "shipFrom") || null) as TTLocation | null,
    });
  }, undefined, { f, name: "updateOrderAction" });
}
export async function markShippedAction(f: FormData) {
  await requireRole("admin");
  const id = str(f, "id");
  return run(`/admin/orders/${id}?done=%E7%99%BA%E9%80%81%E6%B8%88%E3%81%BF%E3%81%AB%E3%81%97%E3%81%A6%E3%81%8A%E5%AE%A2%E6%A7%98%E3%81%B8%E9%80%9A%E7%9F%A5%E3%81%97%E3%81%BE%E3%81%97%E3%81%9F`, () => svc.markShipped(getStore(), id, str(f, "shipDate") || todayJST(), str(f, "trackingNo")), undefined, { f, name: "markShippedAction" });
}

export async function approveCustomerAction(f: FormData) {
  await requireRole("admin");
  return run(`/admin/customers/${str(f, "id")}?done=%E5%8F%96%E5%BC%95%E6%89%BF%E8%AA%8D%E3%81%97%E3%81%BE%E3%81%97%E3%81%9F%EF%BC%88%E3%81%8A%E5%AE%A2%E6%A7%98%E3%81%B8%E9%80%9A%E7%9F%A5%EF%BC%89`, () => svc.approveCustomer(getStore(), str(f, "id")), undefined, { f, name: "approveCustomerAction" });
}
export async function saveCustomerAction(f: FormData) {
  await requireRole("admin");
  const store = getStore();
  const c = await store.getCustomer(str(f, "id"));
  if (!c) return { error: "取引先が見つかりません" };
  const v = validateCompanyEdit({
    storeName: str(f, "storeName"), companyKana: str(f, "companyKana"), representative: str(f, "representative"), contactName: str(f, "contactName"),
    phone: str(f, "phone"), contactEmail: str(f, "contactEmail"), billingEmail: str(f, "billingEmail"), invoiceRegNo: str(f, "invoiceRegNo"),
    kanaName: str(f, "kanaName"), virtualAccount: str(f, "virtualAccount"), monthlyVolume: str(f, "monthlyVolume"),
  });
  const rows = readShopRows(f);
  const { shops, errors } = validateShopRows(rows);
  const usual: OrderItem[] = (["720", "1800"] as ProductCode[]).map((p) => ({ product: p, quantity: num(f, `u${p}`) }));
  const errs = [...(v.ok ? [] : v.errors), ...errors];
  if (usual.some((i) => !Number.isInteger(i.quantity) || i.quantity < 0 || i.quantity > 9999)) errs.push("「いつもの」の本数は0〜9,999の整数で入力してください");
  if (!v.ok || errs.length) return { error: errs.join(" ／ ") };
  return run(`/admin/customers/${str(f, "id")}`, async () => {
    const removed = rows.filter((r) => r.remove && r.id).map((r) => r.id);
    if (removed.length && (await store.listOrders()).some((o) => o.shopId && removed.includes(o.shopId)))
      throw new Error("注文のある店舗は削除できません（配送先のチェックを外してください）");
    await store.saveCustomer(syncLegacy({
      ...c, ...v.value, note: str(f, "note"), usualItems: usual.filter((i) => i.quantity > 0),
      shops: await attachPhotos(shops, toShops(shops, c.shops)),
    }));
  }, `「${v.value.storeName}」を保存しました`, { f, name: "saveCustomerAction" });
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
  const c = v.customer;
  return run(`/admin/customers?created=${c.id}`, async () => {
    await store.saveCustomer({ ...c, shops: await attachPhotos(validateShopRows(readShopRows(f)).shops, c.shops) });
    if (f.get("approveNow") === "on") await svc.approveCustomer(store, c.id);
  }, undefined, { f, name: "createCustomerAction" });
}

export async function createAdminOrderAction(f: FormData) {
  await requireRole("admin");
  const customerId = str(f, "customerId");
  let id = "";
  try {
    const o = await svc.createOrderByAdmin(getStore(), {
      customerId, shopId: str(f, "shopId"), items: readItems(num(f, "q720"), num(f, "q1800")),
      desiredDate: str(f, "desiredDate") || null, adminNote: str(f, "adminNote"), mode: str(f, "mode") === "ask" ? "ask" : "confirm",
      desiredTime: str(f, "desiredTime") || null, shipFrom: (str(f, "shipFrom") || null) as TTLocation | null,
    });
    id = o.id;
    await audit(getStore(), { ...(await currentActor()), action: ACTION_LABEL.createAdminOrderAction, summary: `${o.orderNo} を作成（${o.status}・${o.total.toLocaleString()}円）`, detail: formDetail(f) });
  } catch (e) {
    unstable_rethrow(e);
    await audit(getStore(), { ...(await currentActor()), action: ACTION_LABEL.createAdminOrderAction, summary: `失敗: ${errorText(e)}`, detail: formDetail(f) });
    return { error: errorText(e) };
  }
  back(`/admin/orders/${id}?done=${encodeURIComponent("注文を作成しました")}`);
}

export async function addReceiptAction(f: FormData) {
  const as = await requireRole("kura");
  const who = await currentActor(as === "kura" ? "kura" : "admin");
  const location = str(f, "location") as StockLocation;
  let kind = "";
  try {
    if (as === "kura" && location !== "酒造") throw new Error("酒造のアカウントでは、酒造の在庫だけ記録できます");
    kind = await stockOps.recordStock(getStore(), {
      location, product: str(f, "product") as ProductCode, quantity: num(f, "quantity"), day: str(f, "receivedOn") || todayJST(), note: str(f, "note"), adjust: f.get("adjust") === "on",
    }, who);
  } catch (e) { unstable_rethrow(e); return { error: errorText(e) }; }
  back(`/admin/stock?done=${encodeURIComponent(`${location}の在庫を記録しました（${kind}）`)}`);
}
export async function setCountAction(f: FormData) {
  const as = await requireRole("kura");
  const who = await currentActor(as === "kura" ? "kura" : "admin");
  const location = str(f, "location") as StockLocation;
  let r = { before: 0, after: 0 };
  try {
    if (as === "kura" && location !== "酒造") throw new Error("酒造のアカウントでは、酒造の在庫だけ直せます");
    r = await stockOps.setCount(getStore(), { location, product: str(f, "product") as ProductCode, count: num(f, "count"), day: str(f, "day") || todayJST(), note: str(f, "note") }, who);
  } catch (e) { unstable_rethrow(e); return { error: errorText(e) }; }
  back(`/admin/stock?done=${encodeURIComponent(`${location}の本数を ${r.before}本 → ${r.after}本 に直しました`)}`);
}
// ---- 在庫の移動（酒造と共有） ----
const transferRun = async (f: FormData, done: string, fn: (who: { actor: string; role: string }) => Promise<unknown>) => {
  const as = await requireRole("kura");
  const who = await currentActor(as === "kura" ? "kura" : "admin");
  try { await fn(who); } catch (e) { unstable_rethrow(e); return { error: errorText(e) }; }
  back(`/admin/stock?done=${encodeURIComponent(done)}`);
};
export async function createTransferAction(f: FormData) {
  return transferRun(f, "移動の予定を登録しました", (who) => stockOps.createTransfer(getStore(), {
    from: str(f, "from") as StockLocation, to: str(f, "to") as StockLocation, plannedDate: str(f, "plannedDate"), arrivalDate: str(f, "arrivalDate") || null, note: str(f, "note"),
    items: [{ product: "720" as ProductCode, quantity: num(f, "q720") }, { product: "1800" as ProductCode, quantity: num(f, "q1800") }],
  }, who));
}
export async function shipTransferAction(f: FormData) {
  return transferRun(f, "移動を「発送済み」にしました", (who) => stockOps.shipTransfer(getStore(), str(f, "id"), str(f, "day"), who));
}
export async function arriveTransferAction(f: FormData) {
  return transferRun(f, "移動を「到着」にしました（移動先の在庫に加えました）", (who) => stockOps.arriveTransfer(getStore(), str(f, "id"), str(f, "day"), who));
}
export async function cancelTransferAction(f: FormData) {
  return transferRun(f, "移動の予定を取り消しました", (who) => stockOps.cancelTransfer(getStore(), str(f, "id"), who));
}

export async function saveForecastAction(f: FormData) {
  await requireRole("admin");
  const rows = [...f.keys()].filter((k) => k.startsWith("fc:")).map((k) => {
    const [, month, product] = k.split(":");
    return { month, product: product as ProductCode, quantity: Math.max(0, num(f, k)) };
  });
  return run("/admin/summary?saved=1&done=%E4%BA%88%E6%B8%AC%E3%82%92%E4%BF%9D%E5%AD%98%E3%81%97%E3%81%BE%E3%81%97%E3%81%9F", () => getStore().saveForecast(rows), undefined, { f, name: "saveForecastAction" });
}

export async function saveSettingsAction(f: FormData) {
  await requireRole("admin");
  return run("/admin/settings", async () => {
    const store = getStore();
    const cur = await store.getSettings();
    const s: Settings = {
      ...cur,
      salesEnabled: f.get("salesEnabled") === "on",
      priceByProduct: { "720": num(f, "price720"), "1800": num(f, "price1800") },
      bottlesPerCase: { "720": num(f, "bpc720"), "1800": num(f, "bpc1800") },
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
      safetyRate: num(f, "safetyRatePct") / 100,
      productionLeadMonths: num(f, "productionLeadMonths"),
      minBatchBottles: num(f, "minBatchBottles"),
      takeBackMonths: num(f, "takeBackMonths"),
      takeBackWarnDays: num(f, "takeBackWarnDays"),
      ttMaxCases: num(f, "ttMaxCases"),
      ttPrefectures: str(f, "ttPrefectures").split(/[,、\s]+/).filter(Boolean),
      ttLeadDays: num(f, "ttLeadDays"),
      kuraLeadDays: num(f, "kuraLeadDays"),
    };
    const errs = settingsErrors(s);
    if (errs.length) throw new Error(errs.join(" ／ "));
    await store.saveSettings(s);
  }, "設定を保存しました", { f, name: "saveSettingsAction" });
}

export async function kuraShipAction(f: FormData) {
  await requireRole("kura");
  return run("/admin/shipping?done=%E7%99%BA%E9%80%81%E6%B8%88%E3%81%BF%E3%81%AB%E3%81%97%E3%81%BE%E3%81%97%E3%81%9F%EF%BC%88%E3%81%8A%E5%AE%A2%E6%A7%98%E3%81%B8LINE%E3%81%A7%E3%81%8A%E7%9F%A5%E3%82%89%E3%81%9B%E3%81%97%E3%81%BE%E3%81%97%E3%81%9F%EF%BC%89", () => svc.kuraMarkShipped(getStore(), str(f, "id"), str(f, "shipDate") || todayJST(), str(f, "trackingNo")), undefined, { f, name: "kuraShipAction" });
}

// ---- デモ用シミュレーター（デモモードのみ） ----
function demoOnly() { if (!isDemoMode()) throw new Error("シミュレーターはデモモードでのみ使用できます"); }
export async function simulateTextAction(f: FormData) {
  const user = str(f, "user");
  return run(`/dev/simulate?user=${encodeURIComponent(user)}`, async () => {
    demoOnly();
    await getStore().addOutbox({ id: crypto.randomUUID(), to: user, kind: "incoming", text: str(f, "text"), createdAt: new Date().toISOString() });
    await svc.handleText(getStore(), user, str(f, "text"), null, { bypassSalesGate: f.get("bypass") === "on" });
  }, undefined, { f, name: "simulateTextAction" });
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
  if (error || !data.session) {
    await audit(getStore(), { actor: str(f, "email"), action: ACTION_LABEL.loginAction, summary: "失敗: メールアドレスまたはパスワードが違います" });
    return { error: "メールアドレスまたはパスワードが違います" };
  }
  const { data: p } = await createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
    .from("profiles").select("role").eq("id", data.user!.id).maybeSingle();
  const role = p?.role as Role | undefined;
  if (role !== "admin" && role !== "kura") return { error: "このアカウントには権限が設定されていません" };
  // ロールごとに別のCookieに保存（管理者と酒造に同じブラウザで同時ログインできる）
  const jar = await cookies();
  jar.set(roleCookie(role), issueSession(data.user!.id), { httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: SESSION_DAYS * 86400 });
  jar.delete(TOKEN_COOKIE);
  await audit(getStore(), { actor: data.user!.email ?? "", role, action: ACTION_LABEL.loginAction, summary: role === "kura" ? "管理画面に酒造としてログイン" : "管理画面にログイン" });
  redirect(role === "kura" ? "/admin/shipping" : "/admin");
}
/** 指定したロールだけログアウト（もう一方のログインは残る） */
export async function logoutAction(f: FormData) {
  const jar = await cookies();
  const role = str(f, "role");
  if (!isDemoMode()) await audit(getStore(), { ...(await currentActor(role === "kura" ? "kura" : "admin")), action: ACTION_LABEL.logoutAction, summary: role === "kura" ? "管理画面（酒造）からログアウト" : "管理画面からログアウト" });
  if (role === "admin" || role === "kura") jar.delete(roleCookie(role));
  else { jar.delete(roleCookie("admin")); jar.delete(roleCookie("kura")); }
  jar.delete(TOKEN_COOKIE);
  redirect("/login");
}

// ---- 入金 ----
import * as pay from "@/lib/payments/service";
import { countCsvRows, parseBankCsv } from "@/lib/payments/csv";
import { settingsErrors } from "@/lib/settings-check";

export async function markPaidAction(f: FormData) {
  await requireRole("admin");
  const id = str(f, "id");
  return run(`/admin/orders/${id}?done=%E5%85%A5%E9%87%91%E7%A2%BA%E8%AA%8D%E3%81%97%E3%81%BE%E3%81%97%E3%81%9F`, async () => {
    const o = await getStore().getOrder(id);
    await svc.markPaid(getStore(), id, o?.total ?? 0, "管理者が手動で入金確認");
  }, undefined, { f, name: "markPaidAction" });
}
export async function extendDeadlineAction(f: FormData) {
  await requireRole("admin");
  const id = str(f, "id");
  return run(`/admin/orders/${id}?done=%E6%8C%AF%E8%BE%BC%E6%9C%9F%E9%99%90%E3%82%92%E5%BB%B6%E9%95%B7%E3%81%97%E3%81%BE%E3%81%97%E3%81%9F`, () => pay.extendDeadline(getStore(), id, str(f, "deadline")), undefined, { f, name: "extendDeadlineAction" });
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
  if (!text.trim()) return { error: "CSVファイルを選ぶか、CSVを貼り付けてください" };
  let q = "";
  try {
    const rows = parseBankCsv(text);
    const before = new Set((await getStore().listTransactions()).map((t) => `${t.provider}:${t.externalId}`));
    const fresh = rows.filter((r) => !before.has(`${r.provider}:${r.externalId}`));
    const res = await pay.applyIncoming(getStore(), rows, { sample: isDemoMode() });
    const added = res.filter((t) => !before.has(`${t.provider}:${t.externalId}`));
    q = `n=${fresh.length}&matched=${added.filter((t) => t.status === "照合済み").length}&dup=${rows.length - fresh.length}&skip=${countCsvRows(text) - rows.length}`;
    await audit(getStore(), { ...(await currentActor()), action: ACTION_LABEL.uploadCsvAction, summary: `新しい入金 ${fresh.length}件・除外 ${rows.length - fresh.length}件・読み飛ばし ${countCsvRows(text) - rows.length}件` });
  } catch (e) { unstable_rethrow(e); return { error: errorText(e) }; }
  back(`/admin/payments?imported=1&${q}`);
}
export async function applyTxAction(f: FormData) {
  await requireRole("admin");
  return run("/admin/payments?done=%E5%85%A5%E9%87%91%E3%82%92%E6%B3%A8%E6%96%87%E3%81%AB%E5%85%85%E5%BD%93%E3%81%97%E3%81%BE%E3%81%97%E3%81%9F", () => pay.applyTransactionToOrder(getStore(), str(f, "txId"), str(f, "orderId")), undefined, { f, name: "applyTxAction" });
}
export async function dismissTxAction(f: FormData) {
  await requireRole("admin");
  return run("/admin/payments?done=%E5%AF%BE%E5%BF%9C%E6%B8%88%E3%81%BF%E3%81%AB%E3%81%97%E3%81%BE%E3%81%97%E3%81%9F", () => pay.dismissTransaction(getStore(), str(f, "txId"), str(f, "note")), undefined, { f, name: "dismissTxAction" });
}
export async function runJobsAction(f: FormData) {
  await requireRole("admin");
  let q = "";
  try {
    const day = (isDemoMode() && str(f, "today")) || todayJST();
    const r = await pay.runPaymentJobs(getStore(), day);
    const t = await tasting.runTastingJobs(getStore(), day);
    q = `reminded=${r.reminded.length}&expired=${r.expired.length}&followups=${t.followupsSent.length}`;
    await audit(getStore(), { ...(await currentActor()), action: ACTION_LABEL.runJobsAction, summary: `リマインド ${r.reminded.length}件・期限切れ ${r.expired.length}件・試飲フォロー ${t.followupsSent.length}件`, detail: { ...r, ...t } });
  } catch (e) { unstable_rethrow(e); return { error: errorText(e) }; }
  back(`/admin/payments?jobs=1&${q}`);
}
export async function simulatePaymentAction(f: FormData) {
  const user = str(f, "user");
  return run(`/dev/simulate?user=${encodeURIComponent(user)}&paid=1`, async () => {
    demoOnly();
    await pay.applyIncoming(getStore(), [{
      provider: "csv", externalId: crypto.randomUUID(), date: todayJST(), amount: num(f, "amount"),
      payerName: str(f, "payerName"), virtualAccount: str(f, "virtualAccount") || null,
    }], { sample: true });
  }, undefined, { f, name: "simulatePaymentAction" });
}

// ---- 取引先・特典 ----
export async function toggleTastingAction(f: FormData) {
  await requireRole("admin");
  return run("/admin/customers?done=%E8%A9%A6%E9%A3%B2%E3%83%9C%E3%83%88%E3%83%AB%E3%81%AE%E8%A8%AD%E5%AE%9A%E3%82%92%E5%A4%89%E6%9B%B4%E3%81%97%E3%81%BE%E3%81%97%E3%81%9F", async () => {
    const c = await getStore().getCustomer(str(f, "id"));
    if (c) await getStore().saveCustomer({ ...c, tastingEnabled: !c.tastingEnabled });
  }, undefined, { f, name: "toggleTastingAction" });
}
export async function toggleListedAction(f: FormData) {
  await requireRole("admin");
  return run(`/admin/customers/${str(f, "id")}?done=%E5%85%AC%E5%BC%8F%E3%82%B5%E3%82%A4%E3%83%88%E3%81%B8%E3%81%AE%E6%8E%B2%E8%BC%89%E3%82%92%E5%88%87%E3%82%8A%E6%9B%BF%E3%81%88%E3%81%BE%E3%81%97%E3%81%9F`, async () => {
    const c = await getStore().getCustomer(str(f, "id"));
    if (!c) return;
    const shopId = str(f, "shopId");
    const shop = c.shops.find((s) => s.id === shopId);
    if (shop && !shop.listed && !c.approved) throw new Error("取引承認前の取引先は公式サイトに載せられません");
    if (shop && !shop.listed && !shop.listingConsent) throw new Error("掲載に同意していない店舗は公式サイトに載せられません");
    if (shop && !shop.listed && !shop.category) throw new Error(`「${shop.name}」の業態が未入力です。編集から業態を選んでください`);
    await getStore().saveCustomer({ ...c, shops: c.shops.map((s) => (s.id === shopId ? { ...s, listed: !s.listed } : s)) });
  }, undefined, { f, name: "toggleListedAction" });
}

// ---- 仕込み計画 ----
import * as prod from "@/lib/production-service";
import type { BatchStatus } from "@/lib/types";

export async function createBatchAction(f: FormData) {
  await requireRole("admin");
  return run("/admin/production?done=%E4%BB%95%E8%BE%BC%E3%81%BF%E3%82%92%E8%A8%88%E7%94%BB%E3%81%AB%E8%BF%BD%E5%8A%A0%E3%81%97%E3%81%BE%E3%81%97%E3%81%9F", () => prod.createBatch(getStore(), str(f, "completionDate"), num(f, "bottles"), str(f, "note")), undefined, { f, name: "createBatchAction" });
}
export async function issueProductionOrderAction(f: FormData) {
  await requireRole("admin");
  return run("/admin/production?done=%E4%BB%95%E8%BE%BC%E3%81%BF%E7%99%BA%E6%B3%A8%E3%82%92%E5%87%BA%E3%81%97%E3%81%BE%E3%81%97%E3%81%9F%EF%BC%88%E9%85%92%E9%80%A0%E3%83%9D%E3%83%BC%E3%82%BF%E3%83%AB%E3%81%AB%E8%A1%A8%E7%A4%BA%EF%BC%89", () => prod.issueProductionOrder(getStore(), str(f, "id")), undefined, { f, name: "issueProductionOrderAction" });
}
export async function setBatchStatusAction(f: FormData) {
  await requireRole("kura"); // 酒造も更新できる（酒造と共有の画面）
  return run("/admin/production?done=%E4%BB%95%E8%BE%BC%E3%81%BF%E3%81%AE%E7%8A%B6%E6%85%8B%E3%82%92%E6%9B%B4%E6%96%B0%E3%81%97%E3%81%BE%E3%81%97%E3%81%9F", () => prod.setBatchStatus(getStore(), str(f, "id"), str(f, "status") as BatchStatus, str(f, "date")), undefined, { f, name: "setBatchStatusAction" });
}
export async function publishForecastAction(f: FormData) {
  await requireRole("admin");
  const rows = [...f.keys()].filter((k) => k.startsWith("fc:")).map((k) => {
    const [, month, product] = k.split(":");
    return { month, product: product as ProductCode, quantity: Math.max(0, num(f, k)) };
  });
  return run("/admin/production?published=1", () => prod.publishForecast(getStore(), rows), undefined, { f, name: "publishForecastAction" });
}
export async function kuraAcceptAction(f: FormData) {
  await requireRole("kura");
  return run("/admin/production?done=%E5%8F%97%E8%AB%BE%E3%81%97%E3%81%BE%E3%81%97%E3%81%9F", () => prod.kuraAcceptBatch(getStore(), str(f, "id")), undefined, { f, name: "kuraAcceptAction" });
}

export async function markPaidRowAction(f: FormData) {
  await requireRole("admin");
  return run("/admin/payments?done=%E5%85%A5%E9%87%91%E7%A2%BA%E8%AA%8D%E3%81%97%E3%81%BE%E3%81%97%E3%81%9F", async () => {
    const o = await getStore().getOrder(str(f, "id"));
    if (!o) throw new Error("注文が見つかりません");
    await svc.markPaid(getStore(), o.id, o.total, "管理者が入金確認（振込）");
  }, undefined, { f, name: "markPaidRowAction" });
}

// ---- 試飲（注文・取引登録とは別の流れ） ----
export async function createTastingAdminAction(f: FormData) {
  await requireRole("admin");
  const { readTastingForm, validateTastingInput } = await import("@/lib/tasting-form");
  const input = readTastingForm(f);
  const errs = validateTastingInput(input, false);
  if (errs.length) return { error: errs.join(" ／ ") };
  const { confirmBusiness: _b, confirmAdult: _a, ...rest } = input;
  return run("/admin/tastings", () => tasting.createTasting(getStore(), rest, {
    lineUserId: null, source: "管理画面", createdOn: str(f, "createdOn") || undefined, shipDate: str(f, "shipDate") || undefined,
    arrivalDate: str(f, "arrivalDate") || undefined, deductStock: f.get("deductStock") === "on",
  }), `「${rest.shopName}」の試飲を手動登録しました`, { f, name: "createTastingAdminAction" });
}
export async function approveTastingAction(f: FormData) {
  await requireRole("admin");
  return run("/admin/tastings", () => tasting.approveTasting(getStore(), str(f, "id")), "承認しました（発送準備）", { f, name: "approveTastingAction" });
}
export async function declineTastingAction(f: FormData) {
  await requireRole("admin");
  return run("/admin/tastings", () => tasting.declineTasting(getStore(), str(f, "id"), str(f, "reason")), "見送りにしました", { f, name: "declineTastingAction" });
}
export async function shipTastingAction(f: FormData) {
  await requireRole("admin");
  return run("/admin/tastings", () => tasting.shipTasting(getStore(), str(f, "id"), str(f, "shipDate"), str(f, "trackingNo"), str(f, "arrivalDate") || undefined), "発送済みにしてお客様へLINEでお知らせしました", { f, name: "shipTastingAction" });
}
export async function setTastingDatesAction(f: FormData) {
  await requireRole("admin");
  return run("/admin/tastings", () => tasting.setTastingDates(getStore(), str(f, "id"), str(f, "shipDate"), str(f, "arrivalDate")), "発送日・到着日を変更しました", { f, name: "setTastingDatesAction" });
}
export async function markTastingFollowedAction(f: FormData) {
  await requireRole("admin");
  return run("/admin/tastings", () => tasting.markFollowedUp(getStore(), str(f, "id"), str(f, "note")), "フォロー済にしました", { f, name: "markTastingFollowedAction" });
}
export async function sendTastingFollowupAction(f: FormData) {
  await requireRole("admin");
  return run("/admin/tastings", () => tasting.sendFollowup(getStore(), str(f, "id")), "フォローのLINEを送りました", { f, name: "sendTastingFollowupAction" });
}
export async function saveTastingNoteAction(f: FormData) {
  await requireRole("admin");
  return run("/admin/tastings", async () => {
    const t = (await getStore().listTastings()).find((x) => x.id === str(f, "id"));
    if (!t) throw new Error("試飲の申込が見つかりません");
    await getStore().saveTasting({ ...t, adminNote: str(f, "adminNote"), updatedAt: new Date().toISOString() });
  }, "メモを保存しました", { f, name: "saveTastingNoteAction" });
}

// ---- 削除（画面で必ず確認。削除前の内容は作業ログに残す） ----
async function runDelete(back_: string, done: string, fn: (who: { actor: string; role: string }) => Promise<unknown>) {
  const who = await currentActor();
  try { await fn(who); } catch (e) { unstable_rethrow(e); return { error: errorText(e) }; }
  back(`${back_}${back_.includes("?") ? "&" : "?"}done=${encodeURIComponent(done)}`);
}
export async function deleteOrderAction(f: FormData) {
  await requireRole("admin");
  return runDelete("/admin", "注文を削除しました（内容は作業ログに残っています）", (who) => del.deleteOrder(getStore(), str(f, "id"), who));
}
export async function deleteCustomerAction(f: FormData) {
  await requireRole("admin");
  return runDelete("/admin/customers", "取引先を削除しました（内容は作業ログに残っています）", (who) => del.deleteCustomer(getStore(), str(f, "id"), who));
}
export async function deleteTastingAction(f: FormData) {
  await requireRole("admin");
  return runDelete("/admin/tastings", "試飲の申込を削除しました（内容は作業ログに残っています）", (who) => del.deleteTasting(getStore(), str(f, "id"), who));
}

// ---- TT在庫の入荷履歴（1件ずつ修正・削除。作業ログに残す） ----
export async function editReceiptAction(f: FormData) {
  await requireRole("admin");
  const who = await currentActor();
  let msg = "入荷履歴を修正しました";
  try {
    const r = await stockOps.editReceipt(getStore(), str(f, "id"), {
      product: str(f, "product") as ProductCode, quantity: num(f, "quantity"), receivedOn: str(f, "receivedOn"), note: str(f, "note"),
      location: (str(f, "location") || undefined) as StockLocation | undefined,
    }, who);
    if (r.returnedToBatch) msg += `（減らした ${r.returnedToBatch}本分は、原酒の残量へは自動で戻していません。必要なら仕込み計画で確認してください）`;
  } catch (e) { unstable_rethrow(e); return { error: errorText(e) }; }
  back(`/admin/stock?done=${encodeURIComponent(msg)}`);
}
export async function deleteReceiptAction(f: FormData) {
  await requireRole("admin");
  return runDelete("/admin/stock", "入荷履歴を削除しました（内容は作業ログに残っています）", (who) => stockOps.deleteReceipt(getStore(), str(f, "id"), who));
}
export async function setBatchRemainingAction(f: FormData) {
  const as = await requireRole("kura"); // 酒造も棚卸しで直せる
  const who = await currentActor(as === "kura" ? "kura" : "admin");
  try { await prodSvc.setBatchRemaining(getStore(), str(f, "id"), num(f, "remaining"), str(f, "reason"), who); }
  catch (e) { unstable_rethrow(e); return { error: errorText(e) }; }
  back(`/admin/production?done=${encodeURIComponent("原酒の残量を修正しました")}`);
}
export async function registerExistingStockAction(f: FormData) {
  await requireRole("admin");
  const who = await currentActor();
  const bottles = num(f, "bottles");
  try {
    await prodSvc.registerExistingStock(getStore(), { completedOn: str(f, "completedOn"), bottles, remaining: str(f, "remaining") ? num(f, "remaining") : bottles, note: str(f, "note") }, who);
  } catch (e) { unstable_rethrow(e); return { error: errorText(e) }; }
  back(`/admin/production?done=${encodeURIComponent("蔵にある原酒を登録しました")}`);
}

// ---- LINE リッチメニュー（全員用・取引先用）を作成・反映 ----
export async function setupRichMenuAction(f: FormData) {
  await requireRole("admin");
  const who = await currentActor();
  let msg = "";
  try {
    const { setupRichMenus } = await import("@/lib/richmenu");
    const base = (process.env.APP_BASE_URL || "").replace(/\/$/, "");
    if (!base) throw new Error("APP_BASE_URL が設定されていません");
    const r = await setupRichMenus(getStore(), base);
    msg = `LINEのメニューを反映しました（取引先用に切り替えた取引先: ${r.linked.length}件）`;
    await audit(getStore(), { ...who, action: "LINEメニューの反映", summary: msg, detail: { ...r, form: formDetail(f) } });
  } catch (e) {
    unstable_rethrow(e);
    await audit(getStore(), { ...who, action: "LINEメニューの反映", summary: `失敗: ${errorText(e)}` });
    return { error: errorText(e) };
  }
  back(`/admin/settings?done=${encodeURIComponent(msg)}`);
}

// ---- 公式サイトのお問い合わせ ----
export async function setInquiryStatusAction(f: FormData) {
  await requireRole("admin");
  return run(`/admin/inquiries?done=${encodeURIComponent("お問い合わせの状態を変更しました")}`, async () => {
    const q = (await getStore().listInquiries(2000)).find((x) => x.id === str(f, "id"));
    if (!q) throw new Error("お問い合わせが見つかりません");
    const status = str(f, "status") as "新規" | "対応済み" | "営業・迷惑";
    if (!["新規", "対応済み", "営業・迷惑"].includes(status)) throw new Error("状態を選んでください");
    await getStore().saveInquiry({ ...q, status, adminNote: str(f, "adminNote") || q.adminNote });
  }, undefined, { f, name: "setInquiryStatusAction" });
}
export async function deleteInquiryAction(f: FormData) {
  await requireRole("admin");
  return runDelete("/admin/inquiries", "お問い合わせを削除しました（内容は作業ログに残っています）", async (who) => {
    const q = (await getStore().listInquiries(2000)).find((x) => x.id === str(f, "id"));
    if (!q) throw new Error("お問い合わせが見つかりません（すでに削除されています）");
    await getStore().deleteInquiry(q.id);
    await audit(getStore(), { ...who, action: "お問い合わせの削除", summary: `${q.category}｜${q.name}`, detail: { inquiry: q } });
  });
}

// ---- お問い合わせへの返信（下書き→確認→info@ から送信） ----
import * as reply from "@/lib/inquiry-reply";
const inquiryBack = (f: FormData, msg: string) => {
  const st = str(f, "st");
  return `/admin/inquiries?${st ? `st=${encodeURIComponent(st)}&` : ""}done=${encodeURIComponent(msg)}&open=${encodeURIComponent(str(f, "id"))}#q-${str(f, "id")}`;
};
const findInquiry = async (id: string) => {
  const q = (await getStore().listInquiries(2000)).find((x) => x.id === id);
  if (!q) throw new Error("お問い合わせが見つかりません");
  return q;
};
export async function draftInquiryReplyAction(f: FormData) {
  await requireRole("admin");
  return run(inquiryBack(f, "返信の下書きを入れました。内容を確認・修正してから送ってください"), async () => {
    const q = await findInquiry(str(f, "id"));
    if (q.repliedAt) throw new Error("このお問い合わせにはすでに返信しています");
    const d = await reply.draftReply(q);
    await getStore().saveInquiry({ ...q, replyDraft: d.text });
  }, undefined, { f, name: "draftInquiryReplyAction" });
}
export async function inquiryReplyAction(f: FormData) {
  await requireRole("admin");
  const body = String(f.get("body") ?? "");
  if (str(f, "intent") === "send") {
    const who = await currentActor();
    try {
      await reply.sendReply(getStore(), await findInquiry(str(f, "id")), body, who);
    } catch (e) { unstable_rethrow(e); return { error: errorText(e) }; }
    back(inquiryBack(f, "返信を送りました（info@ にも控えが届きます）"));
  }
  return run(inquiryBack(f, "下書きを保存しました"), async () => {
    const q = await findInquiry(str(f, "id"));
    if (q.repliedAt) throw new Error("このお問い合わせにはすでに返信しています");
    await getStore().saveInquiry({ ...q, replyDraft: body });
  }, undefined, { f, name: "inquiryReplyAction" });
}

/** 管理者が「酒造の見え方」を確認する切り替え（Cookie） */
export async function setViewAction(f: FormData) {
  await requireRole("kura");
  const jar = await cookies();
  if (str(f, "view") === "kura") jar.set(VIEW_COOKIE, "kura", { path: "/", httpOnly: true, sameSite: "lax", maxAge: 60 * 60 * 8 });
  else jar.delete(VIEW_COOKIE);
  redirect(str(f, "view") === "kura" ? "/admin/shipping" : "/admin");
}
