import type { Customer, Order, OrderItem, OrderStatus, ProductCode, Route, Settings, ShippingInstruction } from "./types";
import { ROUTE_LABEL, EQ720, DELIVERY_TIMES, TT_LOCATIONS, type TTLocation } from "./types";
import type { Store } from "./store/types";
import { decideRoute, estimateDate, paymentSchedule } from "./routing";
const estimateDateFor = (r: Route, today: string, s: Settings) => estimateDate(r, today, null, s);
import { fitsInStock, stockLevels, shipFromOf, defaultShipFrom, type StockLevel, type LocationScope } from "./stock";
import { computePricing, yen } from "./pricing";
import { assertTransition } from "./status";
import { formatJa, todayJST } from "./dates";
import { parseOrder } from "./parser";
import { myPageFlex, orderFlex, registrationLinkFlex, shopSelectFlex, tastingLinkFlex } from "./flex";
import { deliveryShops, findShopInText, fullAddress, shipToLabel, shipToShop } from "./shops";
import { sendMail } from "./mail";
import { invoiceEmail } from "./invoice-mail";
import { myUrl, registerUrl, tastingUrl } from "./regtoken";
import { recordCustomerMessage } from "./tastings";
import { audit } from "./audit";
import { push, reply, type LineMessage } from "./line";
import { AGE_NOTICE } from "./settings";
import { providerOf } from "./payments/provider";
import { invoiceUrl } from "./invoice";
import { MAX_QTY, intIn, isIsoDate, notFuture, notPast, requireDate } from "./check";
import { linkLineUser, parseLinkMessage } from "./admin-ops";

const text = (t: string): LineMessage => ({ type: "text", text: t });
const now = () => new Date().toISOString();

export const LICENSE_MESSAGE =
  "お問い合わせありがとうございます。TEGETEGEの業務用ご注文は、酒類販売業免許の取得後、2027年4月に受付開始予定です。開始の際はこちらのLINEでお知らせします。\n" + AGE_NOTICE;
export const REGISTRATION_PROMPT =
  "TEGETEGE業務用LINEです。ご注文の前にお取引登録（飲食店などの事業者様のみ・ご注文者は20歳以上）をお願いします。下のボタンから登録フォームを開いてください。";

/** 承認時の振り分け結果（純粋関数）。TTは在庫を引き当てて入金待ち、不足なら要確認。酒造は入金待ち */
export function confirmOutcome(route: Route, items: OrderItem[], levels: Record<ProductCode, StockLevel>):
  { status: OrderStatus; reserve: boolean } {
  if (route === "KURA") return { status: "入金待ち", reserve: false };
  return fitsInStock(items, levels) ? { status: "入金待ち", reserve: true } : { status: "要確認", reserve: false };
}

/** 価格・お届け予定・振込期限を再計算 */
export function priced(o: Order, s: Settings, today = todayJST()): Order {
  const p = computePricing(o.items, o.route, s);
  const sch = paymentSchedule(o.route, today, o.desiredDate, s);
  return {
    ...o, subtotal: p.subtotal, discount: p.discount, shippingFee: p.shippingFee, tax: p.tax, total: p.total,
    estimatedDate: sch.delivery, paymentDeadline: sch.deadline,
  };
}

async function levelsFor(store: Store, excludeId: string | undefined, loc: LocationScope) {
  const [receipts, orders] = await Promise.all([store.listReceipts(), store.listOrders()]);
  return stockLevels(receipts, orders.filter((o) => o.id !== excludeId), loc);
}

/** 酒造への出荷指示を作成（入金確認後にのみ呼ぶ） */
async function ensureInstruction(store: Store, o: Order, c: Customer) {
  const existing = await store.getInstructionByOrder(o.id);
  const si: ShippingInstruction = {
    id: existing?.id ?? crypto.randomUUID(), orderId: o.id, deliveryNoteRef: o.orderNo,
    ...(() => {
      const shop = shipToShop(c, o);
      return shop
        ? { shipToName: shipToLabel(c, shop), shipToAddress: `〒${shop.postalCode} ${fullAddress(shop)}`, shipToPhone: shop.phone || c.phone }
        : { shipToName: c.storeName, shipToAddress: `〒${c.postalCode} ${c.address}`, shipToPhone: c.phone };
    })(),
    items: o.items, requestedDate: o.estimatedDate, status: "未発送", shippedOn: null, trackingNo: null,
    createdAt: existing?.createdAt ?? now(), sample: o.sample,
  };
  await store.saveInstruction(si);
}
async function cancelInstruction(store: Store, orderId: string) {
  const si = await store.getInstructionByOrder(orderId);
  if (si && si.status === "未発送") await store.saveInstruction({ ...si, status: "キャンセル" });
}

/** 管理者への通知（送信ログ + ADMIN_LINE_USER_ID があればLINE） */
export async function notifyAdmin(store: Store, message: string) {
  await store.addOutbox({ id: crypto.randomUUID(), to: "admin", kind: "admin", text: message, createdAt: now() });
  const admin = process.env.ADMIN_LINE_USER_ID;
  if (admin) await push(store, admin, [text("【管理者通知】" + message)]);
}

/** 請求（入金待ちへ）。振込先・期限・照合番号を設定し、お客様向け案内文を返す */
export async function requestPayment(store: Store, order: Order, customer: Customer, reserve: boolean): Promise<{ order: Order; message: string }> {
  const s = await store.getSettings();
  const today = todayJST();
  const sch = paymentSchedule(order.route, today, order.desiredDate, s);
  let next: Order = {
    ...priced(order, s, today), status: "入金待ち", stockReserved: reserve,
    payRef: order.payRef || (await store.nextPayRef()), reminderSentAt: null, updatedAt: now(),
  };
  const setup = await providerOf(s).setup(next, customer, s);
  next = { ...next, ...setup.orderPatch };
  if (setup.customerPatch) await store.saveCustomer({ ...customer, ...setup.customerPatch });
  await store.saveOrder(next);
  if (customer.billingEmail && next.total > 0) {
    await sendMail(store, invoiceEmail(next, { ...customer, ...setup.customerPatch }, s, setup.bankText, setup.needsRef));
  }
  const lines = [
    `ご注文を承りました（${next.orderNo}・${ROUTE_LABEL[next.route]}）。`,
    "",
    `■ご請求額 ${yen(next.total)}（税込）`,
    `■お振込期限 ${formatJa(next.paymentDeadline)}`,
    `■お振込先 ${setup.bankText}`,
    setup.needsRef ? `■振込依頼人名の前に照合番号「${next.payRef}」を付けてください（例: ${next.payRef} ${customer.kanaName || "タナカショクドウ"}）` : "",
    `■お届け予定 ${formatJa(next.estimatedDate)}`,
    sch.adjusted ? `※ご希望日はお振込確認の都合上、${formatJa(next.estimatedDate)}以降のお届けとなります。` : "",
    next.route === "KURA" ? "ご入金確認後、蔵元から直送します。発送日が決まり次第お知らせします。" : "ご入金確認後に発送します。",
    "※前払い（銀行振込）です。振込手数料はお客様負担でお願いします。",
    `請求書: ${invoiceUrl(next.id)}`,
    customer.billingEmail ? `（請求書は ${customer.billingEmail} にもメールでお送りしました）` : "",
    AGE_NOTICE,
  ].filter((l) => l !== "");
  return { order: next, message: lines.join("\n") };
}

export interface IncomingOptions { bypassSalesGate?: boolean }

/** LINEのテキストメッセージを処理（Webhook と /dev/simulate 共通） */
export async function handleText(store: Store, lineUserId: string, body: string, replyToken: string | null, opt: IncomingOptions = {}) {
  const s = await store.getSettings();
  const customer = await store.getCustomerByLine(lineUserId);
  const trimmed = body.trim();

  // 試飲フォローの「連絡あり」判定。失敗しても注文の受付は止めない
  try { await recordCustomerMessage(store, lineUserId); } catch (e) { console.error("tasting record failed", e); }
  // 試飲の申込（取引登録・注文とは別の流れ。LINEのメニュー「試飲を申し込む」から）
  if (/試飲/.test(trimmed) && !/^\d/.test(trimmed)) {
    if (!s.tastingEnabled) return reply(store, lineUserId, replyToken, [text("ただいま試飲のお申し込みは受け付けておりません。再開の際はこちらでお知らせします。")]);
    const mine = (await store.listTastings()).find((t) => t.lineUserId === lineUserId && t.status !== "見送り");
    if (mine) return reply(store, lineUserId, replyToken, [text(`試飲はお申し込み済みです（${mine.shopName} 様・状況: ${mine.status === "申込" || mine.status === "発送準備" ? "発送の準備中" : "発送済み"}）。ご不明な点はこちらにお送りください。`)]);
    return reply(store, lineUserId, replyToken, [tastingLinkFlex(tastingUrl(lineUserId))]);
  }
  const code = parseLinkMessage(trimmed);
  if (code && !customer) {
    const linked = await linkLineUser(store, lineUserId, code);
    if (linked) {
      await notifyAdmin(store, `LINE連携: ${linked.storeName}`);
      await audit(store, { actor: "お客様（LINE）", action: "LINE連携", summary: linked.storeName, detail: { customerId: linked.id } });
      return reply(store, lineUserId, replyToken, [text(`${linked.storeName} 様のLINE連携が完了しました。` +
        (linked.approved ? (s.salesEnabled ? "ご注文はこちらのLINEに「720を6本、来週金曜までに」のようにお送りください。" : "ご注文の受付は2027年4月開始予定です。開始時にお知らせします。") : "お取引登録の確認が済みましたらお知らせします。") + "\n" + AGE_NOTICE)]);
    }
    return reply(store, lineUserId, replyToken, [text("連携コードが見つかりませんでした。コードをご確認のうえ「連携 ABC123」の形でもう一度お送りください。")]);
  }
  const isBusiness = !!customer && customer.isBusiness && customer.isAdultConfirmed;
  const registration = () => reply(store, lineUserId, replyToken, [registrationLinkFlex(REGISTRATION_PROMPT, registerUrl(lineUserId), s.tastingEnabled ? tastingUrl(lineUserId) : null)]);
  const pending = () => reply(store, lineUserId, replyToken, [text("お取引登録の確認中です。承認が完了しましたらこちらでお知らせします。")]);
  // リッチメニュー「事業者の方」: 取引の申し込み（審査）
  if (/^(事業者の方|事業者|取引申し?込み?|お取引|取引登録|お取引登録)$/.test(trimmed)) {
    // 一度申し込んだ方（審査中・承認済み）が押しても返信しない
    if (!isBusiness) return registration();
    return;
  }
  // 取引先メニュー「注文履歴」「注文する」
  if (/^(注文履歴|マイページ|注文する|発注する|発注)$/.test(trimmed)) {
    if (!isBusiness) return registration();
    if (!customer!.approved) return pending();
    const ordering = !/履歴|マイページ/.test(trimmed);
    return reply(store, lineUserId, replyToken, [myPageFlex(
      ordering ? "ご注文" : "注文履歴",
      ordering ? (s.salesEnabled ? "マイページの注文フォームからご注文いただけます。このトークに「720を6本、来週金曜までに」のように送っても注文できます。" : "ご注文の受付は2027年4月開始予定です。マイページで過去の注文・請求書をご覧いただけます。")
        : "これまでのご注文・請求書・発送状況をご覧いただけます。",
      myUrl(lineUserId), ordering && s.salesEnabled ? "注文フォームを開く" : "マイページを開く")]);
  }
  // 「お問い合わせ」: 担当者が手動で対応（管理者に通知）
  if (/^お問い?合わせ$/.test(trimmed)) {
    await notifyAdmin(store, `お問い合わせ: ${customer?.storeName ?? "（未登録の方）"} がLINEのメニューから「お問い合わせ」を押しました。LINEのチャットで対応してください。`);
    return reply(store, lineUserId, replyToken, [text("お問い合わせありがとうございます。ご用件をこのトークにお送りください。担当者が確認してご連絡します。")]);
  }
  // 一般のお客様（事業者登録のない方）の自由なメッセージには自動で返信しない（担当者がLINEのチャットで対応）
  if (!isBusiness) return;
  if (!customer!.approved)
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
  const shops = deliveryShops(customer);
  const shop = shops.length <= 1 ? shops[0] ?? null : findShopInText(customer, trimmed);
  const route = decideRoute(items, shop ? fullAddress(shop) : customer.address, s);
  const base: Order = {
    id: crypto.randomUUID(), orderNo: await store.nextOrderNo(today), kind: "通常", customerId: customer.id, shopId: shop?.id ?? null, items,
    shipFrom: defaultShipFrom(shop ? fullAddress(shop) : customer.address),
    desiredDate: parsed.desiredDate, estimatedDate: null, route, routeOverridden: false, status: "下書き",
    stockReserved: false, subtotal: 0, discount: 0, shippingFee: 0, tax: 0, total: 0, payRef: "",
    paymentDeadline: null, paidAmount: 0, paidAt: null, reminderSentAt: null, stripePaymentIntentId: null,
    sourceText: trimmed, parser: parsed.parser, shipDate: null, trackingNo: null, adminNote: "", createdAt: now(), updatedAt: now(),
  };
  if (!shop) {
    // 複数店舗で配送先が分からない → 店舗を選んでもらう（下書きのまま）
    const draft = priced(base, s, today);
    await store.saveOrder(draft);
    await reply(store, lineUserId, replyToken, [shopSelectFlex(draft, customer)]);
    return draft;
  }
  const order = { ...priced(base, s, today), status: "承認待ち" as OrderStatus };
  await store.saveOrder(order);
  await audit(store, { actor: "お客様（LINE）", action: "LINEで注文", summary: `${order.orderNo} ${customer.storeName}（承認待ち）`, detail: { orderId: order.id, text: trimmed } });
  await reply(store, lineUserId, replyToken, [orderFlex(order, customer, s, paymentSchedule(route, today, parsed.desiredDate, s).adjusted)]);
  return order;
}

/** postback（承認・修正・登録確認） */
export async function handlePostback(store: Store, lineUserId: string, data: string, replyToken: string | null, opt: IncomingOptions = {}) {
  const params = new URLSearchParams(data);
  const action = params.get("action");
  const customer = await store.getCustomerByLine(lineUserId);
  if (!customer) return reply(store, lineUserId, replyToken, [registrationLinkFlex(REGISTRATION_PROMPT, registerUrl(lineUserId))]);

  const s = await store.getSettings();
  if (!s.salesEnabled && !opt.bypassSalesGate) return reply(store, lineUserId, replyToken, [text(LICENSE_MESSAGE)]);
  const order = await store.getOrder(params.get("order") ?? "");
  if (!order || order.customerId !== customer.id) return reply(store, lineUserId, replyToken, [text("該当するご注文が見つかりません。")]);
  if (action === "shop" && order.status === "下書き") {
    const shop = deliveryShops(customer).find((x) => x.id === params.get("shop"));
    if (!shop) return reply(store, lineUserId, replyToken, [text("店舗が見つかりません。")]);
    const today = todayJST();
    const routed = { ...order, shopId: shop.id, route: decideRoute(order.items, fullAddress(shop), s), shipFrom: defaultShipFrom(fullAddress(shop)) };
    const next = { ...priced(routed, s, today), status: "承認待ち" as OrderStatus, updatedAt: now() };
    await store.saveOrder(next);
    return reply(store, lineUserId, replyToken, [orderFlex(next, customer, s, paymentSchedule(next.route, today, next.desiredDate, s).adjusted)]);
  }
  if (order.status !== "承認待ち") return reply(store, lineUserId, replyToken, [text(`このご注文（${order.orderNo}）はすでに「${order.status}」です。`)]);

  if (action === "fix") {
    await store.saveOrder({ ...order, status: "キャンセル", adminNote: "お客様が修正を選択", updatedAt: now() });
    await audit(store, { actor: "お客様（LINE）", action: "注文書を修正（キャンセル）", summary: `${order.orderNo} ${customer.storeName}`, detail: { orderId: order.id } });
    return reply(store, lineUserId, replyToken, [text("お手数ですが、修正後のご注文内容をもう一度お送りください。\n" + AGE_NOTICE)]);
  }
  if (action === "approve") {
    const r = await confirmOrder(store, order, customer);
    await audit(store, { actor: "お客様（LINE）", action: "注文書を承認", summary: `${order.orderNo} ${customer.storeName} → ${r.order.status}`, detail: { orderId: order.id } });
    return reply(store, lineUserId, replyToken, [text(r.message)]);
  }
}

/** お客様の承認: 在庫引当 → 入金待ち（請求）、TT在庫不足は要確認 */
export async function confirmOrder(store: Store, order: Order, customer: Customer): Promise<{ order: Order; message: string }> {
  const out = confirmOutcome(order.route, order.items, await levelsFor(store, order.id, shipFromOf(order)));
  assertTransition(order.status, out.status);
  if (out.status === "要確認") {
    const next = { ...order, status: out.status, updatedAt: now() };
    await store.saveOrder(next);
    await notifyAdmin(store, `${order.orderNo}（${customer.storeName}）はTT在庫が不足しています。対応してください。`);
    return { order: next, message: `ご注文を承りました（${order.orderNo}）。在庫を確認してご連絡します。\n${AGE_NOTICE}` };
  }
  return requestPayment(store, order, customer, out.reserve);
}

/** 入金確認 → 出荷を解放（TTは発送可能に、酒造は出荷指示を作成して酒造ポータルに表示） */
export async function markPaid(store: Store, id: string, amount: number, source: string) {
  const o = await store.getOrder(id);
  if (!o) throw new Error("注文が見つかりません");
  assertTransition(o.status, "入金確認済");
  const c = await store.getCustomer(o.customerId);
  let next: Order = { ...o, status: "入金確認済", paidAmount: Math.max(o.paidAmount, amount), paidAt: now(), updatedAt: now(),
    adminNote: [o.adminNote, `入金確認: ${source}`].filter(Boolean).join(" / ") };
  if (o.route === "TT" && !o.stockReserved) {
    if (fitsInStock(o.items, await levelsFor(store, id, shipFromOf(o)))) next = { ...next, stockReserved: true };
    else await notifyAdmin(store, `${o.orderNo} は入金済みですがTT在庫が不足しています。酒造直送への切替等を行ってください。`);
  }
  await store.saveOrder(next);
  if (next.route === "KURA" && c) await ensureInstruction(store, next, c);
  await push(store, c?.lineUserId ?? null, [text(
    `ご入金を確認しました（${o.orderNo}・${yen(amount)}）。ありがとうございます。\n` +
    (o.route === "KURA" ? "蔵元からの発送日が決まり次第お知らせします。" : `お届け予定は ${formatJa(next.estimatedDate)} です。`))]);
  return next;
}

// ---- 管理画面の操作 ----

export async function changeStatus(store: Store, id: string, to: OrderStatus) {
  const o = await store.getOrder(id);
  if (!o) throw new Error("注文が見つかりません");
  if (to === "入金確認済") return markPaid(store, id, o.total, "管理者が手動で確認");
  if (to === "入金待ち") {
    const c = await store.getCustomer(o.customerId);
    if (!c) throw new Error("取引先が見つかりません");
    assertTransition(o.status, to);
    const reserve = o.route === "TT" && (o.stockReserved || fitsInStock(o.items, await levelsFor(store, id, shipFromOf(o))));
    if (o.route === "TT" && !reserve) throw new Error("TT在庫が不足しています。酒造直送への切替か分割を行ってください");
    const r = await requestPayment(store, o, c, reserve);
    await push(store, c.lineUserId, [text(r.message)]);
    return r.order;
  }
  assertTransition(o.status, to);
  const next: Order = { ...o, status: to, updatedAt: now() };
  if (to === "キャンセル" || to === "期限切れ") { next.stockReserved = false; await cancelInstruction(store, id); }
  await store.saveOrder(next);
  return next;
}

/** 配送ルートの手動変更。在庫引当・出荷指示を付け替え、未入金なら請求をやり直す */
export async function overrideRoute(store: Store, id: string, route: Route) {
  const o = await store.getOrder(id);
  if (!o) throw new Error("注文が見つかりません");
  if (["発送済み", "納品済み", "キャンセル"].includes(o.status)) throw new Error("発送後・キャンセル後は変更できません");
  const s = await store.getSettings();
  const c = await store.getCustomer(o.customerId);
  if (!c) throw new Error("取引先が見つかりません");
  const paid = !!o.paidAt;
  let next: Order = { ...o, route, routeOverridden: true, stockReserved: false, updatedAt: now() };
  if (["承認待ち", "下書き"].includes(o.status)) { next = priced(next, s); await store.saveOrder(next); return next; }
  if (paid) {
    // 入金済みは金額を変えずにルートだけ変更
    if (route === "KURA") { await store.saveOrder(next); await ensureInstruction(store, next, c); }
    else {
      await cancelInstruction(store, id);
      if (!fitsInStock(next.items, await levelsFor(store, id, shipFromOf(next)))) throw new Error("TT在庫が不足しています");
      await store.saveOrder({ ...next, stockReserved: true });
    }
    return next;
  }
  if (route === "TT") {
    await cancelInstruction(store, id);
    if (!fitsInStock(next.items, await levelsFor(store, id, shipFromOf(next)))) {
      next = { ...priced(next, s), status: "要確認" };
      await store.saveOrder(next);
      return next;
    }
  }
  const r = await requestPayment(store, { ...next, status: o.status === "期限切れ" ? "期限切れ" : o.status }, c, route === "TT");
  await push(store, c.lineUserId, [text(r.message)]);
  return r.order;
}

/** 要確認の注文を、TT在庫分と残り（酒造直送）に分割し、それぞれ請求 */
export async function splitOrder(store: Store, id: string) {
  const o = await store.getOrder(id);
  if (!o || o.status !== "要確認" || o.paidAt) throw new Error("未入金の要確認注文のみ分割できます");
  const s = await store.getSettings();
  const c = await store.getCustomer(o.customerId);
  if (!c) throw new Error("取引先が見つかりません");
  const levels = await levelsFor(store, id, shipFromOf(o));
  const ttItems: OrderItem[] = [], kuraItems: OrderItem[] = [];
  for (const i of o.items) {
    const tt = Math.min(i.quantity, Math.max(0, levels[i.product].available));
    if (tt > 0) ttItems.push({ product: i.product, quantity: tt });
    if (i.quantity - tt > 0) kuraItems.push({ product: i.product, quantity: i.quantity - tt });
  }
  if (!ttItems.length) throw new Error("TT在庫がないため分割できません。酒造直送に切り替えてください");
  const msgs: string[] = [];
  msgs.push((await requestPayment(store, { ...o, items: ttItems, adminNote: o.adminNote + "（分割: TT分）" }, c, true)).message);
  if (kuraItems.length) {
    const second: Order = {
      ...o, id: crypto.randomUUID(), orderNo: o.orderNo + "-2", items: kuraItems, route: "KURA", routeOverridden: true,
      payRef: "", adminNote: "（分割: 酒造直送分）", createdAt: now(), updatedAt: now(),
    };
    msgs.push((await requestPayment(store, priced(second, s), c, false)).message);
  }
  await push(store, c.lineUserId, [text(`ご注文（${o.orderNo}）の在庫確認が完了しました。一部を当社から、残りを蔵元から直送します。お支払いは注文ごとにお願いします。`), ...msgs.map(text)]);
}

export async function updateOrderDetails(store: Store, id: string, items: OrderItem[], desiredDate: string | null, adminNote: string) {
  const o = await store.getOrder(id);
  if (!o) throw new Error("注文が見つかりません");
  const s = await store.getSettings();
  const today = todayJST();
  items.forEach((i) => intIn(i.quantity, 1, MAX_QTY, `${i.product}mlの数量`));
  const sameItems = JSON.stringify([...o.items].sort((a, b) => a.product.localeCompare(b.product))) === JSON.stringify([...items].sort((a, b) => a.product.localeCompare(b.product)));
  if (o.paidAt && !sameItems) throw new Error("入金済みの注文は数量を変えられません（金額が合わなくなるため）。数量を変える場合はキャンセルして注文を作り直してください");
  if (desiredDate && desiredDate !== o.desiredDate) { requireDate(desiredDate, "希望日"); notPast(desiredDate, today, "希望日"); }
  // 入金済みの注文は金額を変えない（数量は上で止めている）
  let next: Order = o.paidAt ? { ...o, desiredDate, adminNote, updatedAt: now() }
    : { ...priced({ ...o, items, desiredDate }, s), adminNote, updatedAt: now() };
  if (o.stockReserved && !fitsInStock(items, await levelsFor(store, id, shipFromOf(o)))) next = { ...next, stockReserved: false, status: "要確認" };
  await store.saveOrder(next);
  const si = await store.getInstructionByOrder(id);
  if (si && si.status === "未発送") await store.saveInstruction({ ...si, items, requestedDate: next.estimatedDate });
  return next;
}

export async function markShipped(store: Store, id: string, shipDate: string, trackingNo: string) {
  const o = await store.getOrder(id);
  if (!o) throw new Error("注文が見つかりません");
  if (!o.paidAt) throw new Error("入金確認前は発送できません");
  assertTransition(o.status, "発送済み");
  requireDate(shipDate, "発送日"); notFuture(shipDate, todayJST(), "発送日");
  trackingNo = trackingNo.trim();
  if (!trackingNo) throw new Error("伝票番号を入力してください");
  const next = { ...o, status: "発送済み" as OrderStatus, shipDate, trackingNo, updatedAt: now() };
  await store.saveOrder(next);
  const c = await store.getCustomer(o.customerId);
  await push(store, c?.lineUserId ?? null, [text(
    `ご注文（${o.orderNo}）を${formatJa(shipDate)}に発送しました（${ROUTE_LABEL[o.route]}）。\n伝票番号: ${trackingNo || "—"}\n到着まで今しばらくお待ちください。`)]);
  return next;
}

/** 酒造ポータルに表示する出荷指示（入金確認済みの注文のみ） */
export async function kuraVisibleInstructions(store: Store) {
  const [list, orders] = await Promise.all([store.listInstructions(), store.listOrders()]);
  const paid = new Set(orders.filter((o) => !!o.paidAt && o.status !== "キャンセル").map((o) => o.id));
  return list.filter((i) => paid.has(i.orderId));
}

/** 酒造ポータルからの発送登録 */
export async function kuraMarkShipped(store: Store, instructionId: string, shipDate: string, trackingNo: string) {
  const si = (await kuraVisibleInstructions(store)).find((i) => i.id === instructionId);
  if (!si || si.status !== "未発送") throw new Error("この出荷指示は発送登録できません（すでに発送済みか、取り消されています）");
  requireDate(shipDate, "発送日"); notFuture(shipDate, todayJST(), "発送日");
  trackingNo = trackingNo.trim();
  if (!trackingNo) throw new Error("伝票番号を入力してください");
  await store.saveInstruction({ ...si, status: "発送済み", shippedOn: shipDate, trackingNo });
  // 酒造の瓶詰め在庫から先に出し、足りない分は原酒から
  const { takeFromKura } = await import("./stock-ops");
  await takeFromKura(store, si.items, `出荷 ${si.deliveryNoteRef}`, shipDate);
  const o = await store.getOrder(si.orderId);
  if (o && o.status !== "発送済み") await markShipped(store, o.id, shipDate, trackingNo);
}

/** 取引承認: ウェルカムメッセージ（試飲は取引登録とは別の流れ。lib/tastings.ts） */
export async function approveCustomer(store: Store, id: string) {
  const c = await store.getCustomer(id);
  if (!c) throw new Error("取引先が見つかりません");
  if (!c.isBusiness || !c.isAdultConfirmed) throw new Error("事業者・20歳以上の確認が済んでいません");
  const s = await store.getSettings();
  await store.saveCustomer({ ...c, approved: true });
  // LINEのメニューを取引先用（注文する・注文履歴・試飲・お問い合わせ）に切り替える
  const { linkBusinessMenu } = await import("./richmenu");
  await linkBusinessMenu(store, c.lineUserId);
  await push(store, c.lineUserId, [text(
    `${c.storeName} 様、お取引登録を承認しました。TEGETEGEをよろしくお願いいたします。\n下のメニューが取引先用に変わりました。「注文履歴」からマイページ（注文・請求書）を開けます。\n` +
    (s.salesEnabled
      ? "ご注文はこちらのLINEに「720を6本、来週金曜までに」のようにお送りください。"
      : "ご注文の受付は2027年4月開始予定です。開始時にお知らせします。") + "\n" + AGE_NOTICE)]);
}

/** 試飲用（0円・入金済扱い）注文。通常と同じルールで振り分け、酒造なら出荷指示を作成 */
export async function createTastingOrder(store: Store, c: Customer, s: Settings): Promise<Order> {
  const today = todayJST();
  const shop = shipToShop(c, null);
  const items = s.tastingItems.filter((i) => i.quantity > 0);
  let route = decideRoute(items, shop ? fullAddress(shop) : c.address, s);
  const shipFrom = defaultShipFrom(shop ? fullAddress(shop) : c.address);
  const levels = await levelsFor(store, undefined, shipFrom);
  const reserve = route === "TT" && fitsInStock(items, levels);
  if (route === "TT" && !reserve) route = "KURA"; // TT在庫がなければ蔵から
  const o: Order = {
    id: crypto.randomUUID(), orderNo: await store.nextOrderNo(today), kind: "試飲", customerId: c.id, shopId: shop?.id ?? null,
    items, desiredDate: null, estimatedDate: estimateDateFor(route, today, s), route, routeOverridden: false, status: "入金確認済",
    stockReserved: reserve, subtotal: 0, discount: 0, shippingFee: 0, tax: 0, total: 0, payRef: "", paymentDeadline: null,
    paidAmount: 0, paidAt: now(), reminderSentAt: null, stripePaymentIntentId: null, sourceText: "（取引承認時の試飲用ボトル・無償）",
    parser: "manual", shipDate: null, trackingNo: null, adminNote: "試飲用・初回無料（事業者向けサンプル）", createdAt: now(), updatedAt: now(),
  };
  await store.saveOrder(o);
  if (route === "KURA") await ensureInstruction(store, o, c);
  return o;
}

/**
 * 管理画面からの注文入力（電話・FAX・対面で受けた注文）。
 * mode=confirm: その場で確定して請求（入金待ち／TT在庫不足なら要確認）。LINE連携済みなら請求内容をLINEでも送る。
 * mode=ask: 「承認待ち」で作り、LINEで注文書を送ってお客様に承認してもらう（LINE連携済みのみ）。
 */
export async function createOrderByAdmin(store: Store, p: {
  customerId: string; shopId: string; items: OrderItem[]; desiredDate: string | null; adminNote: string; mode: "confirm" | "ask"; sourceText?: string;
  desiredTime?: string | null; shipFrom?: TTLocation | null;
}): Promise<Order> {
  checkDeliveryTime(p.desiredTime);
  const s = await store.getSettings();
  if (!s.salesEnabled) throw new Error("販売受付がオフです（設定 > LINEからの注文受付）。免許取得後にオンにしてください");
  const c = await store.getCustomer(p.customerId);
  if (!c) throw new Error("取引先が見つかりません");
  if (!c.approved) throw new Error("取引承認前の取引先です。先に取引承認してください");
  const shop = c.shops.find((x) => x.id === p.shopId) ?? deliveryShops(c)[0];
  if (!shop) throw new Error("配送先の店舗が登録されていません");
  if (!p.items.length) throw new Error("数量を1本以上入力してください");
  p.items.forEach((i) => intIn(i.quantity, 1, MAX_QTY, `${i.product}mlの数量`));
  if (p.desiredDate) { requireDate(p.desiredDate, "希望お届け日"); notPast(p.desiredDate, todayJST(), "希望お届け日"); }
  if (p.mode === "ask" && !c.lineUserId) throw new Error("LINE未連携の取引先です。「その場で確定」を選んでください");
  const today = todayJST();
  const route = decideRoute(p.items, fullAddress(shop), s);
  const order: Order = {
    ...priced({
      id: crypto.randomUUID(), orderNo: await store.nextOrderNo(today), kind: "通常", customerId: c.id, shopId: shop.id, items: p.items,
      desiredDate: p.desiredDate, desiredTime: p.desiredTime ?? null, shipFrom: p.shipFrom ?? defaultShipFrom(fullAddress(shop)), estimatedDate: null, route, routeOverridden: false, status: "承認待ち",
      stockReserved: false, subtotal: 0, discount: 0, shippingFee: 0, tax: 0, total: 0, payRef: "",
      paymentDeadline: null, paidAmount: 0, paidAt: null, reminderSentAt: null, stripePaymentIntentId: null,
      sourceText: p.sourceText ?? "（管理画面から入力）", parser: "manual", shipDate: null, trackingNo: null, adminNote: p.adminNote,
      createdAt: now(), updatedAt: now(),
    }, s, today),
  };
  await store.saveOrder(order);
  if (p.mode === "ask") {
    await push(store, c.lineUserId, [orderFlex(order, c, s, paymentSchedule(route, today, p.desiredDate, s).adjusted)]);
    return order;
  }
  const r = await confirmOrder(store, order, c);
  await push(store, c.lineUserId, [text(r.message)]);
  return r.order;
}

/** 友だち追加（ブロック解除を含む）のあいさつ。一般のお客様と事業者の両方に届く */
export const GREETING =
  "友だち追加ありがとうございます！\nとうもろこし焼酎「TEGETEGE」の公式LINEです。新商品やお知らせをお届けします。\n\n" +
  "飲食店・酒販店など事業者の方は、下のメニュー「事業者の方」からお取引をお申し込みください。内容を確認のうえ、こちらのLINEでご連絡します。\n\n" + AGE_NOTICE;
export async function handleFollow(store: Store, lineUserId: string, replyToken: string | null) {
  const c = await store.getCustomerByLine(lineUserId);
  if (c?.approved) {
    const { linkBusinessMenu } = await import("./richmenu");
    await linkBusinessMenu(store, lineUserId);
    return reply(store, lineUserId, replyToken, [text(`${c.storeName} 様、ふたたびのご登録ありがとうございます。下の取引先メニューから注文・注文履歴をご利用いただけます。\n${AGE_NOTICE}`)]);
  }
  await audit(store, { actor: "お客様（LINE）", action: "友だち追加", summary: c ? `${c.storeName}（審査中）` : "新しい友だち" });
  return reply(store, lineUserId, replyToken, [text(GREETING)]);
}

/** マイページ（LINEから開く取引先のページ）からの注文。その場で確定して請求（LINEでも請求内容を送る） */
export async function createOrderByCustomer(store: Store, lineUserId: string, p: { shopId: string; items: OrderItem[]; desiredDate: string | null; desiredTime?: string | null; note: string }) {
  const c = await store.getCustomerByLine(lineUserId);
  if (!c || !c.approved) throw new Error("お取引登録が承認されていません");
  const s = await store.getSettings();
  if (!s.salesEnabled) throw new Error("ご注文の受付は2027年4月開始予定です");
  const o = await createOrderByAdmin(store, {
    customerId: c.id, shopId: p.shopId, items: p.items, desiredDate: p.desiredDate, desiredTime: p.desiredTime ?? null, mode: "confirm",
    adminNote: p.note ? `お客様のメモ: ${p.note}` : "", sourceText: "（マイページから注文）",
  });
  await audit(store, { actor: "お客様（マイページ）", action: "マイページから注文", summary: `${o.orderNo} ${c.storeName}（${o.status}・${o.total.toLocaleString()}円）`, detail: { orderId: o.id } });
  await notifyAdmin(store, `マイページから注文: ${o.orderNo} ${c.storeName}`);
  return o;
}

/** お届け希望の時間帯（仮の区分）。空は指定なし */
export function checkDeliveryTime(t: string | null | undefined) {
  if (t && !(DELIVERY_TIMES as readonly string[]).includes(t)) throw new Error("お届け時間帯を選び直してください");
}

/** お届け希望日・時間帯と、TT直送の出荷元（福岡・大阪）の変更 */
export async function setDeliveryOptions(store: Store, id: string, p: { desiredDate: string | null; desiredTime: string | null; shipFrom: TTLocation | null }) {
  const o = await store.getOrder(id);
  if (!o) throw new Error("注文が見つかりません");
  if (["発送済み", "納品済み", "キャンセル"].includes(o.status)) throw new Error(`「${o.status}」の注文は変更できません`);
  checkDeliveryTime(p.desiredTime);
  if (p.desiredDate && p.desiredDate !== o.desiredDate) { requireDate(p.desiredDate, "希望お届け日"); notPast(p.desiredDate, todayJST(), "希望お届け日"); }
  if (p.shipFrom && !TT_LOCATIONS.includes(p.shipFrom)) throw new Error("出荷元を選んでください");
  let next: Order = { ...o, desiredDate: p.desiredDate, desiredTime: p.desiredTime, shipFrom: p.shipFrom ?? o.shipFrom ?? null, updatedAt: now() };
  if (o.route === "TT" && o.stockReserved && shipFromOf(next) !== shipFromOf(o) && !fitsInStock(o.items, await levelsFor(store, id, shipFromOf(next)))) {
    throw new Error(`${shipFromOf(next)}の在庫が足りないため、出荷元を変えられません`);
  }
  if (p.desiredDate !== o.desiredDate && !o.paidAt) next = priced(next, await store.getSettings());
  await store.saveOrder(next);
  if (next.route === "KURA") {
    const si = (await store.listInstructions()).find((i) => i.orderId === id && i.status === "未発送");
    if (si) await store.saveInstruction({ ...si, requestedDate: next.estimatedDate ?? si.requestedDate });
  }
  return next;
}
