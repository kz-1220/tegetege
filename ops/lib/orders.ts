import type { Customer, Order, OrderItem, OrderStatus, ProductCode, Route, Settings, ShippingInstruction } from "./types";
import { ROUTE_LABEL } from "./types";
import type { Store } from "./store/types";
import { decideRoute, estimateDate } from "./routing";
import { fitsInStock, stockLevels, type StockLevel } from "./stock";
import { subtotalOf, shippingFeeOf } from "./pricing";
import { assertTransition } from "./status";
import { formatJa, todayJST } from "./dates";
import { parseOrder } from "./parser";
import { orderFlex, registrationConfirmFlex } from "./flex";
import { push, reply, type LineMessage } from "./line";
import { AGE_NOTICE } from "./settings";

const text = (t: string): LineMessage => ({ type: "text", text: t });
const now = () => new Date().toISOString();

export const LICENSE_MESSAGE =
  "お問い合わせありがとうございます。TEGETEGEの業務用ご注文は、酒類販売業免許の取得後、2027年3月に受付開始予定です。開始の際はこちらのLINEでお知らせします。\n" + AGE_NOTICE;
export const REGISTRATION_PROMPT =
  "TEGETEGE業務用LINEです。ご注文の前にお取引登録をお願いします。\n" +
  "以下の形式でお送りください（飲食店などの事業者様のみ、ご注文者は20歳以上の方に限ります）。\n\n" +
  "登録\n店名：\n住所：〒\n電話：\nご担当：";

/** 承認時の振り分け結果（純粋関数） */
export function confirmOutcome(route: Route, items: OrderItem[], levels: Record<ProductCode, StockLevel>):
  { status: OrderStatus; reserve: boolean } {
  if (route === "KURA") return { status: "出荷待ち", reserve: false };
  return fitsInStock(items, levels) ? { status: "確定", reserve: true } : { status: "要確認", reserve: false };
}

function priced(o: Order, s: Settings, today = todayJST()): Order {
  const subtotal = subtotalOf(o.items, s);
  const shippingFee = shippingFeeOf(o.items, o.route, s);
  return { ...o, subtotal, shippingFee, total: subtotal + shippingFee, estimatedDate: estimateDate(o.route, today, o.desiredDate, s) };
}

async function levelsFor(store: Store, excludeId?: string) {
  const [receipts, orders] = await Promise.all([store.listReceipts(), store.listOrders()]);
  return stockLevels(receipts, orders.filter((o) => o.id !== excludeId));
}

async function ensureInstruction(store: Store, o: Order, c: Customer) {
  const existing = await store.getInstructionByOrder(o.id);
  const si: ShippingInstruction = {
    id: existing?.id ?? crypto.randomUUID(), orderId: o.id, deliveryNoteRef: o.orderNo,
    shipToName: c.storeName, shipToAddress: `〒${c.postalCode} ${c.address}`, shipToPhone: c.phone,
    items: o.items, requestedDate: o.estimatedDate, status: "未発送", shippedOn: null, trackingNo: null,
    createdAt: existing?.createdAt ?? now(), sample: o.sample,
  };
  await store.saveInstruction(si);
}
async function cancelInstruction(store: Store, orderId: string) {
  const si = await store.getInstructionByOrder(orderId);
  if (si && si.status === "未発送") await store.saveInstruction({ ...si, status: "キャンセル" });
}

function routeReply(o: Order): string {
  if (o.status === "確定") return `ご注文を確定しました（${o.orderNo}）。お届け予定は ${formatJa(o.estimatedDate)} です。`;
  if (o.status === "要確認") return `ご注文を承りました（${o.orderNo}）。在庫を確認してご連絡します。`;
  return `ご注文を承りました（${o.orderNo}）。蔵元から直送します。発送日が決まり次第お知らせします。（目安: ${formatJa(o.estimatedDate)}）`;
}

export interface IncomingOptions { bypassSalesGate?: boolean }

/** LINEのテキストメッセージを処理（Webhook と /dev/simulate 共通） */
export async function handleText(store: Store, lineUserId: string, body: string, replyToken: string | null, opt: IncomingOptions = {}) {
  const s = await store.getSettings();
  const customer = await store.getCustomerByLine(lineUserId);
  const trimmed = body.trim();

  if (/^登録/.test(trimmed)) return handleRegistration(store, lineUserId, trimmed, replyToken, customer);
  if (!customer) return reply(store, lineUserId, replyToken, [text(REGISTRATION_PROMPT)]);
  if (!customer.isBusiness || !customer.isAdultConfirmed)
    return reply(store, lineUserId, replyToken, [registrationConfirmFlex(customer)]);
  if (!customer.approved)
    return reply(store, lineUserId, replyToken, [text("お取引登録の確認中です。承認が完了しましたらこちらでお知らせします。")]);
  if (!s.salesEnabled && !opt.bypassSalesGate) return reply(store, lineUserId, replyToken, [text(LICENSE_MESSAGE)]);

  const today = todayJST();
  const parsed = await parseOrder(trimmed, today, s);
  let items = parsed.items;
  if (parsed.usual && customer.usualItems.length) {
    if (parsed.genericCases) {
      const p = customer.usualItems[0].product;
      items = [{ product: p, quantity: parsed.genericCases * s.bottlesPerCase[p] }];
    } else if (!items.length) items = customer.usualItems;
  }
  if (!items.length) {
    return reply(store, lineUserId, replyToken, [text(
      "ご注文内容を読み取れませんでした。お手数ですが、例のように送ってください。\n例:「720を6本、来週金曜までに」「1800を2ケース」\n" + AGE_NOTICE)]);
  }
  const route = decideRoute(items, customer.address, s);
  const base: Order = {
    id: crypto.randomUUID(), orderNo: await store.nextOrderNo(today), customerId: customer.id, items,
    desiredDate: parsed.desiredDate, estimatedDate: null, route, routeOverridden: false, status: "下書き",
    stockReserved: false, subtotal: 0, shippingFee: 0, total: 0, sourceText: trimmed, parser: parsed.parser,
    shipDate: null, trackingNo: null, adminNote: "", createdAt: now(), updatedAt: now(),
  };
  const order = { ...priced(base, s, today), status: "承認待ち" as OrderStatus };
  await store.saveOrder(order);
  await reply(store, lineUserId, replyToken, [orderFlex(order, customer, s)]);
  return order;
}

async function handleRegistration(store: Store, lineUserId: string, body: string, replyToken: string | null, existing: Customer | null) {
  if (existing?.approved) return reply(store, lineUserId, replyToken, [text("すでにお取引登録済みです。ご注文内容をそのままお送りください。")]);
  const pick = (label: RegExp) => body.match(new RegExp(`${label.source}\\s*[：:]\\s*(.+)`))?.[1]?.trim() ?? "";
  const storeName = pick(/店名/), addrRaw = pick(/住所/), phone = pick(/電話/), contact = pick(/(?:ご?担当|担当者)/);
  if (!storeName || !addrRaw || !phone) return reply(store, lineUserId, replyToken, [text("店名・住所・電話が読み取れませんでした。\n\n" + REGISTRATION_PROMPT)]);
  const pm = addrRaw.match(/〒?\s*(\d{3}-?\d{4})\s*(.*)/);
  const c: Customer = {
    id: existing?.id ?? crypto.randomUUID(), lineUserId, storeName, contactName: contact, phone,
    postalCode: pm ? pm[1] : "", address: pm ? pm[2] : addrRaw, isBusiness: false, isAdultConfirmed: false,
    approved: false, usualItems: [], note: "", createdAt: existing?.createdAt ?? now(),
  };
  await store.saveCustomer(c);
  return reply(store, lineUserId, replyToken, [registrationConfirmFlex(c)]);
}

/** postback（承認・修正・登録確認） */
export async function handlePostback(store: Store, lineUserId: string, data: string, replyToken: string | null, opt: IncomingOptions = {}) {
  const params = new URLSearchParams(data);
  const action = params.get("action");
  const customer = await store.getCustomerByLine(lineUserId);
  if (!customer) return reply(store, lineUserId, replyToken, [text(REGISTRATION_PROMPT)]);

  if (action === "register_confirm") {
    await store.saveCustomer({ ...customer, isBusiness: true, isAdultConfirmed: true });
    return reply(store, lineUserId, replyToken, [text("お取引登録の申請を受け付けました。確認後、こちらでお知らせします。")]);
  }
  const s = await store.getSettings();
  if (!s.salesEnabled && !opt.bypassSalesGate) return reply(store, lineUserId, replyToken, [text(LICENSE_MESSAGE)]);
  const order = await store.getOrder(params.get("order") ?? "");
  if (!order || order.customerId !== customer.id) return reply(store, lineUserId, replyToken, [text("該当するご注文が見つかりません。")]);
  if (order.status !== "承認待ち") return reply(store, lineUserId, replyToken, [text(`このご注文（${order.orderNo}）はすでに「${order.status}」です。`)]);

  if (action === "fix") {
    await store.saveOrder({ ...order, status: "キャンセル", adminNote: "お客様が修正を選択", updatedAt: now() });
    return reply(store, lineUserId, replyToken, [text("お手数ですが、修正後のご注文内容をもう一度お送りください。\n" + AGE_NOTICE)]);
  }
  if (action === "approve") {
    const confirmed = await confirmOrder(store, order, customer);
    return reply(store, lineUserId, replyToken, [text(routeReply(confirmed) + "\n" + AGE_NOTICE)]);
  }
}

export async function confirmOrder(store: Store, order: Order, customer: Customer): Promise<Order> {
  const levels = await levelsFor(store, order.id);
  const out = confirmOutcome(order.route, order.items, levels);
  assertTransition(order.status, out.status);
  const next: Order = { ...order, status: out.status, stockReserved: out.reserve, updatedAt: now() };
  await store.saveOrder(next);
  if (next.route === "KURA") await ensureInstruction(store, next, customer);
  return next;
}

// ---- 管理画面の操作 ----

export async function changeStatus(store: Store, id: string, to: OrderStatus) {
  const o = await store.getOrder(id);
  if (!o) throw new Error("注文が見つかりません");
  assertTransition(o.status, to);
  const next: Order = { ...o, status: to, updatedAt: now() };
  if (to === "キャンセル") { next.stockReserved = false; await cancelInstruction(store, id); }
  if (to === "確定" && o.route === "TT" && !o.stockReserved) {
    const levels = await levelsFor(store, id);
    if (!fitsInStock(o.items, levels)) throw new Error("TT在庫が不足しているため確定できません");
    next.stockReserved = true;
  }
  if (to === "出荷待ち" && o.route === "KURA") {
    const c = await store.getCustomer(o.customerId);
    if (c) await ensureInstruction(store, next, c);
  }
  await store.saveOrder(next);
  return next;
}

/** 配送ルートの手動変更。在庫引当・出荷指示を付け替える */
export async function overrideRoute(store: Store, id: string, route: Route) {
  const o = await store.getOrder(id);
  if (!o) throw new Error("注文が見つかりません");
  if (["発送済み", "納品済み", "キャンセル"].includes(o.status)) throw new Error("発送後・キャンセル後は変更できません");
  const s = await store.getSettings();
  const c = await store.getCustomer(o.customerId);
  let next = priced({ ...o, route, routeOverridden: true, stockReserved: false, updatedAt: now() }, s);
  if (["承認待ち", "下書き"].includes(o.status)) { await store.saveOrder(next); return next; }
  if (route === "KURA") {
    next.status = "出荷待ち";
    await store.saveOrder(next);
    if (c) await ensureInstruction(store, next, c);
    await push(store, c?.lineUserId ?? null, [text(`ご注文（${o.orderNo}）は蔵元から直送します。発送日が決まり次第お知らせします。`)]);
  } else {
    await cancelInstruction(store, id);
    const out = confirmOutcome("TT", next.items, await levelsFor(store, id));
    next = { ...next, status: out.status, stockReserved: out.reserve };
    await store.saveOrder(next);
  }
  return next;
}

/** 要確認の注文を、TT在庫分（確定）と残り（酒造直送）に分割 */
export async function splitOrder(store: Store, id: string) {
  const o = await store.getOrder(id);
  if (!o || o.status !== "要確認") throw new Error("要確認の注文のみ分割できます");
  const s = await store.getSettings();
  const c = await store.getCustomer(o.customerId);
  const levels = await levelsFor(store, id);
  const ttItems: OrderItem[] = [], kuraItems: OrderItem[] = [];
  for (const i of o.items) {
    const avail = Math.max(0, levels[i.product].available);
    const tt = Math.min(i.quantity, avail);
    if (tt > 0) ttItems.push({ product: i.product, quantity: tt });
    if (i.quantity - tt > 0) kuraItems.push({ product: i.product, quantity: i.quantity - tt });
  }
  if (!ttItems.length) throw new Error("TT在庫がないため分割できません。酒造直送に切り替えてください");
  const first = priced({ ...o, items: ttItems, status: "確定", stockReserved: true, adminNote: o.adminNote + "（分割: TT分）", updatedAt: now() }, s);
  await store.saveOrder(first);
  if (kuraItems.length) {
    const second = priced({
      ...o, id: crypto.randomUUID(), orderNo: o.orderNo + "-2", items: kuraItems, route: "KURA", routeOverridden: true,
      status: "出荷待ち", stockReserved: false, adminNote: "（分割: 酒造直送分）", createdAt: now(), updatedAt: now(),
    }, s);
    await store.saveOrder(second);
    if (c) await ensureInstruction(store, second, c);
  }
  await push(store, c?.lineUserId ?? null, [text(
    `ご注文（${o.orderNo}）の在庫確認が完了しました。一部を当社から ${formatJa(first.estimatedDate)} にお届けし、残りは蔵元から直送します。`)]);
}

export async function updateOrderDetails(store: Store, id: string, items: OrderItem[], desiredDate: string | null, adminNote: string) {
  const o = await store.getOrder(id);
  if (!o) throw new Error("注文が見つかりません");
  const s = await store.getSettings();
  let next = priced({ ...o, items, desiredDate, adminNote, updatedAt: now() }, s);
  if (o.stockReserved) {
    const ok = fitsInStock(items, await levelsFor(store, id));
    if (!ok) next = { ...next, stockReserved: false, status: "要確認" };
  }
  await store.saveOrder(next);
  if (next.route === "KURA") {
    const si = await store.getInstructionByOrder(id);
    if (si && si.status === "未発送") await store.saveInstruction({ ...si, items, requestedDate: next.estimatedDate });
  }
  return next;
}

export async function markShipped(store: Store, id: string, shipDate: string, trackingNo: string) {
  const o = await store.getOrder(id);
  if (!o) throw new Error("注文が見つかりません");
  assertTransition(o.status, "発送済み");
  const next = { ...o, status: "発送済み" as OrderStatus, shipDate, trackingNo, updatedAt: now() };
  await store.saveOrder(next);
  const c = await store.getCustomer(o.customerId);
  await push(store, c?.lineUserId ?? null, [text(
    `ご注文（${o.orderNo}）を${formatJa(shipDate)}に発送しました（${ROUTE_LABEL[o.route]}）。\n伝票番号: ${trackingNo || "—"}\n到着まで今しばらくお待ちください。`)]);
  return next;
}

/** 酒造ポータルからの発送登録 */
export async function kuraMarkShipped(store: Store, instructionId: string, shipDate: string, trackingNo: string) {
  const si = await store.getInstruction(instructionId);
  if (!si || si.status !== "未発送") throw new Error("この出荷指示は発送登録できません");
  await store.saveInstruction({ ...si, status: "発送済み", shippedOn: shipDate, trackingNo });
  const o = await store.getOrder(si.orderId);
  if (o && o.status !== "発送済み") await markShipped(store, o.id, shipDate, trackingNo);
}

export async function approveCustomer(store: Store, id: string) {
  const c = await store.getCustomer(id);
  if (!c) throw new Error("顧客が見つかりません");
  await store.saveCustomer({ ...c, approved: true });
  const s = await store.getSettings();
  await push(store, c.lineUserId, [text(
    s.salesEnabled
      ? `${c.storeName} 様、お取引登録が完了しました。ご注文はこちらのLINEに「720を6本、来週金曜までに」のようにお送りください。\n${AGE_NOTICE}`
      : `${c.storeName} 様、お取引登録が完了しました。ご注文の受付は2027年3月開始予定です。開始時にお知らせします。\n${AGE_NOTICE}`)]);
}
