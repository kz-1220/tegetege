import type { Customer, Order, OrderDraft, OrderItem, OrderStatus, ProductCode, Route, Settings, ShippingInstruction } from "./types";
import { ROUTE_LABEL, EQ720 } from "./types";
import type { Store } from "./store/types";
import { decideRoute, estimateDate, paymentSchedule } from "./routing";
const estimateDateFor = (r: Route, today: string, s: Settings) => estimateDate(r, today, null, s);
import { fitsInStock, stockLevels, type StockLevel } from "./stock";
import { computePricing, needsShippingQuote, yen } from "./pricing";
import { assertTransition } from "./status";
import { formatJa, todayJST } from "./dates";
import { OFF_TOPIC_MESSAGE, applyExtraction, askText, classifyAndExtract, draftSummary, isExpired, missingSlots, newDraft } from "./order-dialog";
import { orderFlex, registrationLinkFlex, shopSelectFlex, tastingLinkFlex } from "./flex";
import { deliveryShops, findShopInText, fullAddress, shipToLabel, shipToShop } from "./shops";
import { sendMail } from "./mail";
import { invoiceEmail } from "./invoice-mail";
import { registerUrl, tastingUrl } from "./regtoken";
import { recordCustomerMessage } from "./tastings";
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
  const p = computePricing(o.items, o.route, s, o.shippingQuote ?? null);
  const sch = paymentSchedule(o.route, today, o.desiredDate, s);
  return {
    ...o, subtotal: p.subtotal, discount: p.discount, shippingFee: p.shippingFee, tax: p.tax, total: p.total,
    estimatedDate: sch.delivery, paymentDeadline: sch.deadline,
  };
}

async function levelsFor(store: Store, excludeId?: string) {
  const [receipts, orders] = await Promise.all([store.listReceipts(), store.listOrders()]);
  return stockLevels(receipts, orders.filter((o) => o.id !== excludeId));
}

/** 酒造への出荷指示を作成（入金確認後にのみ呼ぶ） */
async function ensureInstruction(store: Store, o: Order, c: Customer) {
  const existing = await store.getInstructionByOrder(o.id);
  const si: ShippingInstruction = {
    id: existing?.id ?? crypto.randomUUID(), orderId: o.id, deliveryNoteRef: o.orderNo,
    ...(() => {
      const shop = shipToShop(c, o);
      if (o.shipToAddress) return { shipToName: shipToLabel(c, shop), shipToAddress: o.shipToAddress, shipToPhone: shop?.phone || c.phone };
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
      return reply(store, lineUserId, replyToken, [text(`${linked.storeName} 様のLINE連携が完了しました。` +
        (linked.approved ? (s.salesEnabled ? "ご注文はこちらのLINEに「720を6本、来週金曜までに」のようにお送りください。" : "ご注文の受付は2027年4月開始予定です。開始時にお知らせします。") : "お取引登録の確認が済みましたらお知らせします。") + "\n" + AGE_NOTICE)]);
    }
    return reply(store, lineUserId, replyToken, [text("連携コードが見つかりませんでした。コードをご確認のうえ「連携 ABC123」の形でもう一度お送りください。")]);
  }
  if (!customer || !customer.isBusiness || !customer.isAdultConfirmed)
    return reply(store, lineUserId, replyToken, [registrationLinkFlex(REGISTRATION_PROMPT, registerUrl(lineUserId), s.tastingEnabled ? tastingUrl(lineUserId) : null)]);
  if (!customer.approved)
    return reply(store, lineUserId, replyToken, [text("お取引登録の確認中です。承認が完了しましたらこちらでお知らせします。")]);
  if (!s.salesEnabled && !opt.bypassSalesGate) return reply(store, lineUserId, replyToken, [text(LICENSE_MESSAGE)]);

  return orderDialog(store, customer, s, trimmed, replyToken);
}

/** 進行中の下書き（期限切れは破棄） */
async function activeDraft(store: Store, customerId: string): Promise<OrderDraft | null> {
  const d = await store.getOrderDraft(customerId);
  if (d && isExpired(d)) { await store.deleteOrderDraft(customerId); return null; }
  return d;
}

/** 下書き中に別の話題が来たときの「続き」案内 */
function continueHint(d: OrderDraft, c: Customer): string {
  if (d.orderId) return "ご注文の続きは、お送りした注文書の「確定」「修正」「キャンセル」からお選びください。";
  const m = missingSlots(d);
  return m.length ? askText(m, c).replace(/^あと/, "ご注文の続きは") : "";
}

/** 確認中の注文を取り消す（内容変更・キャンセル時） */
async function dropPendingOrder(store: Store, d: OrderDraft, note: string) {
  if (!d.orderId) return;
  const o = await store.getOrder(d.orderId);
  if (o && (o.status === "承認待ち" || o.status === "下書き")) await store.saveOrder({ ...o, status: "キャンセル", adminNote: note, updatedAt: now() });
}

/**
 * 自然言語の注文を対話で受け付ける。
 * まず分類（注文／状況確認／取引登録／試飲／その他）し、注文なら足りない項目だけを聞き、
 * そろったら注文書（確定・修正・キャンセル）を出す。「その他」には固定文だけを返す。
 */
async function orderDialog(store: Store, customer: Customer, s: Settings, body: string, replyToken: string | null) {
  const lineUserId = customer.lineUserId ?? "";
  const today = todayJST();
  let draft = await activeDraft(store, customer.id);
  const ex = await classifyAndExtract(body, today, s, customer, !!draft);

  if (ex.intent === "other") {
    const hint = draft ? continueHint(draft, customer) : "";
    return reply(store, lineUserId, replyToken, [text(OFF_TOPIC_MESSAGE + (hint ? "\n\n" + hint : ""))]);
  }
  if (ex.intent === "order_status") {
    const mine = (await store.listOrders())
      .filter((o) => o.customerId === customer.id && !["下書き", "キャンセル"].includes(o.status))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 3);
    const lines = mine.map((o) => `・${o.orderNo} ${o.items.map((i) => `${i.product}ml ${i.quantity}本`).join("・")}：${o.status}（お届け予定 ${formatJa(o.estimatedDate)}）`);
    const hint = draft ? continueHint(draft, customer) : "";
    return reply(store, lineUserId, replyToken, [text((lines.length ? "最近のご注文の状況です。\n" + lines.join("\n") : "現在お手続き中のご注文はありません。") + (hint ? "\n\n" + hint : ""))]);
  }
  if (ex.intent === "registration") {
    return reply(store, lineUserId, replyToken, [text(`${customer.storeName} 様のお取引登録は完了しています。登録内容（店舗・住所・請求先など）の変更はお電話（080-8302-5974、平日10時〜19時）でお願いします。`)]);
  }
  if (ex.intent === "tasting") {
    if (!s.tastingEnabled) return reply(store, lineUserId, replyToken, [text("ただいま試飲のお申し込みは受け付けておりません。再開の際はこちらでお知らせします。")]);
    return reply(store, lineUserId, replyToken, [tastingLinkFlex(tastingUrl(lineUserId))]);
  }
  if (ex.intent === "order_cancel") {
    if (!draft) return reply(store, lineUserId, replyToken, [text("取り消す入力中のご注文はありません。確定済みのご注文の取り消しはお電話（080-8302-5974、平日10時〜19時）でお願いします。")]);
    await dropPendingOrder(store, draft, "お客様がLINEでキャンセル");
    await store.deleteOrderDraft(customer.id);
    return reply(store, lineUserId, replyToken, [text("ご注文の入力を取り消しました。またのご注文をお待ちしております。")]);
  }

  // 注文（新規・続き・修正）
  if (draft?.orderId) {
    await dropPendingOrder(store, draft, "お客様がLINEで内容を変更");
    draft = { ...draft, orderId: null };
  }
  const { draft: next, notes } = applyExtraction(draft ?? newDraft(customer), ex, customer, s, today, body);
  next.parser = ex.parser;
  const missing = missingSlots(next);
  const onlyShop = missing.length === 1 && missing[0] === "shop" && deliveryShops(customer).length > 1;
  if (missing.length && !onlyShop) {
    await store.saveOrderDraft(next);
    const summary = draftSummary(next, customer, s);
    return reply(store, lineUserId, replyToken, [text([...notes, summary, askText(missing, customer)].filter(Boolean).join("\n\n"))]);
  }
  // そろった → 注文書（複数店舗で届け先が未定なら店舗選択）
  const shop = next.shopId ? customer.shops.find((x) => x.id === next.shopId) ?? null : null;
  const items: OrderItem[] = [{ product: "720", quantity: next.bottles! }];
  const route = decideRoute(items, next.address ?? (shop ? fullAddress(shop) : customer.address), s);
  const base: Order = {
    id: crypto.randomUUID(), orderNo: await store.nextOrderNo(today), kind: "通常", customerId: customer.id, shopId: shop?.id ?? null,
    shipToAddress: next.address, items,
    desiredDate: next.desiredDate, estimatedDate: null, route, routeOverridden: false, status: "下書き",
    stockReserved: false, subtotal: 0, discount: 0, shippingFee: 0, tax: 0, total: 0, payRef: "",
    paymentDeadline: null, paidAmount: 0, paidAt: null, reminderSentAt: null, stripePaymentIntentId: null,
    sourceText: next.sourceTexts.join("\n"), parser: next.parser, shipDate: null, trackingNo: null, adminNote: "", createdAt: now(), updatedAt: now(),
  };
  const pre = notes.length ? [text(notes.join("\n"))] : [];
  if (onlyShop) {
    const draftOrder = priced(base, s, today);
    await store.saveOrder(draftOrder);
    await store.saveOrderDraft({ ...next, orderId: draftOrder.id });
    await reply(store, lineUserId, replyToken, [...pre, shopSelectFlex(draftOrder, customer)]);
    return draftOrder;
  }
  const order = { ...priced(base, s, today), status: "承認待ち" as OrderStatus };
  await store.saveOrder(order);
  await store.saveOrderDraft({ ...next, orderId: order.id });
  await reply(store, lineUserId, replyToken, [...pre, orderFlex(order, customer, s, paymentSchedule(route, today, next.desiredDate, s).adjusted)]);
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
    const routed = { ...order, shopId: shop.id, route: decideRoute(order.items, fullAddress(shop), s) };
    const next = { ...priced(routed, s, today), status: "承認待ち" as OrderStatus, updatedAt: now() };
    await store.saveOrder(next);
    return reply(store, lineUserId, replyToken, [orderFlex(next, customer, s, paymentSchedule(next.route, today, next.desiredDate, s).adjusted)]);
  }
  if (action === "accept_quote") {
    if (order.status !== "送料見積り待ち" || (order.shippingQuote ?? null) === null)
      return reply(store, lineUserId, replyToken, [text(`このご注文（${order.orderNo}）は送料のお見積りをお送りしている状態ではありません。`)]);
    const r = await confirmOrder(store, order, customer);
    return reply(store, lineUserId, replyToken, [text(r.message)]);
  }
  if (action === "cancel" && ["承認待ち", "下書き", "送料見積り待ち"].includes(order.status)) {
    await store.saveOrder({ ...order, status: "キャンセル", adminNote: "お客様がキャンセルを選択", updatedAt: now() });
    const d = await store.getOrderDraft(customer.id);
    if (d && (d.orderId === order.id || !d.orderId)) await store.deleteOrderDraft(customer.id);
    return reply(store, lineUserId, replyToken, [text(`ご注文（${order.orderNo}）を取り消しました。またのご注文をお待ちしております。`)]);
  }
  if (order.status !== "承認待ち") return reply(store, lineUserId, replyToken, [text(`このご注文（${order.orderNo}）はすでに「${order.status}」です。`)]);

  if (action === "fix") {
    await store.saveOrder({ ...order, status: "キャンセル", adminNote: "お客様が修正を選択", updatedAt: now() });
    // 下書きは残して（なければ注文から作り直して）変更点を聞く
    const d = (await activeDraft(store, customer.id)) ?? newDraft(customer);
    const back: OrderDraft = {
      ...d, orderId: null, updatedAt: now(),
      bottles: order.items.filter((i) => i.product === "720").reduce((a, i) => a + i.quantity, 0) || d.bottles,
      shopId: order.shopId ?? d.shopId, address: order.shipToAddress ?? d.address, desiredDate: order.desiredDate ?? d.desiredDate,
    };
    await store.saveOrderDraft(back);
    return reply(store, lineUserId, replyToken, [text([draftSummary(back, customer, s),
      "変更したい点（本数・お届け先・ご希望の着日）を教えてください。\n例:「12本に変更」「着日は12月26日で」"].filter(Boolean).join("\n\n"))]);
  }
  if (action === "approve") {
    const r = await confirmOrder(store, order, customer);
    const d = await store.getOrderDraft(customer.id);
    if (d && d.orderId === order.id) await store.deleteOrderDraft(customer.id);
    return reply(store, lineUserId, replyToken, [text(r.message)]);
  }
}

/** お客様の承認: 在庫引当 → 入金待ち（請求）、TT在庫不足は要確認 */
export async function confirmOrder(store: Store, order: Order, customer: Customer): Promise<{ order: Order; message: string }> {
  if (await awaitsShippingQuote(store, order)) return holdForShippingQuote(store, order, customer);
  if (customer.postpayEnabled && order.kind === "通常") return confirmPostpay(store, order, customer);
  const out = confirmOutcome(order.route, order.items, await levelsFor(store, order.id));
  assertTransition(order.status, out.status);
  if (out.status === "要確認") {
    const next = { ...order, status: out.status, updatedAt: now() };
    await store.saveOrder(next);
    await notifyAdmin(store, `${order.orderNo}（${customer.storeName}）はTT在庫が不足しています。対応してください。`);
    return { order: next, message: `ご注文を承りました（${order.orderNo}）。在庫を確認してご連絡します。\n${AGE_NOTICE}` };
  }
  return requestPayment(store, order, customer, out.reserve);
}

/** 送料の見積りが必要でまだ無い（1配送30本未満・通常注文） */
async function awaitsShippingQuote(store: Store, o: Order) {
  return o.kind === "通常" && (o.shippingQuote ?? null) === null && needsShippingQuote(o.items, await store.getSettings());
}
export const SHIPPING_QUOTE_NOTICE = "送料は別途お見積りしてご連絡します（お見積りの金額を確認いただいてから確定）。";

function shipToText(c: Customer, o: Order) {
  if (o.shipToAddress) return o.shipToAddress;
  const sh = shipToShop(c, o);
  return sh ? `${sh.name} ${fullAddress(sh)}` : c.address;
}

/** 30本未満の確定: 「送料見積り待ち」にして出荷・振込案内へは進めず、管理者にアラート */
async function holdForShippingQuote(store: Store, order: Order, customer: Customer): Promise<{ order: Order; message: string }> {
  const s = await store.getSettings();
  assertTransition(order.status, "送料見積り待ち");
  const next: Order = { ...priced(order, s), status: "送料見積り待ち", updatedAt: now() };
  await store.saveOrder(next);
  const bottles = next.items.map((i) => `${i.product}ml ${i.quantity}本`).join("・");
  await notifyAdmin(store, `送料見積りが必要な注文があります: ${next.orderNo}（${customer.storeName}・${bottles}・届け先 ${shipToText(customer, next)}）。管理画面の注文詳細で送料を入力して送ってください。`);
  return {
    order: next,
    message: [
      `ご注文を受け付けました（${next.orderNo}）。`,
      SHIPPING_QUOTE_NOTICE,
      `■商品代金 ${yen(next.total)}（税込・送料別）`,
      AGE_NOTICE,
    ].join("\n"),
  };
}

/** 管理者が送料（税抜）を入力 → お店に送料込みの合計をLINEで送る（お店の「承諾」で確定） */
export async function sendShippingQuote(store: Store, id: string, fee: number) {
  const o = await store.getOrder(id);
  if (!o) throw new Error("注文が見つかりません");
  if (o.status !== "送料見積り待ち") throw new Error("送料見積り待ちの注文ではありません");
  intIn(fee, 0, 1_000_000, "送料");
  const c = await store.getCustomer(o.customerId);
  if (!c) throw new Error("取引先が見つかりません");
  const s = await store.getSettings();
  const next: Order = { ...priced({ ...o, shippingQuote: fee }, s), updatedAt: now() };
  await store.saveOrder(next);
  await push(store, c.lineUserId, [orderFlex(next, c, s, false, "quote")]);
  return next;
}

/** 後払いの支払期限 = お届け月の翌月末（月末締め・翌月末払い） */
export function postpayDue(delivery: string): string {
  const [y, m] = delivery.split("-").map(Number);
  return new Date(Date.UTC(y, m + 1, 0)).toISOString().slice(0, 10); // 翌月の末日
}
export const POSTPAY_NOTICE = "お支払いは月末締め・翌月末払いです。月末に請求書をお送りします。";

/** 後払い可の取引先の確定: 入金を待たずに出荷の流れへ（TTは在庫引当、酒造は出荷指示） */
async function confirmPostpay(store: Store, order: Order, customer: Customer): Promise<{ order: Order; message: string }> {
  const s = await store.getSettings();
  const today = todayJST();
  const delivery = estimateDate(order.route, today, order.desiredDate, s);
  const base: Order = { ...priced(order, s, today), postpay: true, estimatedDate: delivery, paymentDeadline: postpayDue(delivery), updatedAt: now() };
  if (order.route === "TT" && !fitsInStock(order.items, await levelsFor(store, order.id))) {
    assertTransition(order.status, "要確認");
    const next = { ...base, status: "要確認" as OrderStatus };
    await store.saveOrder(next);
    await notifyAdmin(store, `${order.orderNo}（${customer.storeName}・後払い）はTT在庫が不足しています。対応してください。`);
    return { order: next, message: `ご注文を承りました（${order.orderNo}）。在庫を確認してご連絡します。\n${POSTPAY_NOTICE}\n${AGE_NOTICE}` };
  }
  // 後払いは入金を経ずに出荷待ちへ（この経路だけで許可。管理画面の状態変更では飛ばせない）
  if (!["承認待ち", "要確認", "送料見積り待ち"].includes(order.status)) throw new Error(`ステータスを「${order.status}」から「出荷待ち」へは変更できません`);
  const next: Order = { ...base, status: "出荷待ち", stockReserved: order.route === "TT" };
  await store.saveOrder(next);
  if (next.route === "KURA") await ensureInstruction(store, next, customer);
  const message = [
    `ご注文を承りました（${next.orderNo}・${ROUTE_LABEL[next.route]}）。`,
    "",
    `■ご請求額 ${yen(next.total)}（税込）`,
    `■お届け予定 ${formatJa(next.estimatedDate)}`,
    `■${POSTPAY_NOTICE}（今回分のお支払期限 ${formatJa(next.paymentDeadline)}）`,
    next.route === "KURA" ? "蔵元から直送します。発送日が決まり次第お知らせします。" : "準備ができ次第発送します。",
    AGE_NOTICE,
  ].join("\n");
  return { order: next, message };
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
    if (fitsInStock(o.items, await levelsFor(store, id))) next = { ...next, stockReserved: true };
    else await notifyAdmin(store, `${o.orderNo} は入金済みですがTT在庫が不足しています。酒造直送への切替等を行ってください。`);
  }
  await store.saveOrder(next);
  if (next.route === "KURA" && c) await ensureInstruction(store, next, c);
  // 初回（前払い）の入金が確認できたら、以降は後払い可にする
  if (c && o.kind === "通常" && !o.postpay && !c.postpayEnabled) {
    await store.saveCustomer({ ...c, postpayEnabled: true });
    await notifyAdmin(store, `${c.storeName} を後払い可（月末締め・翌月末払い）にしました（${o.orderNo} の入金確認）。`);
  }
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
    if (await awaitsShippingQuote(store, o)) throw new Error("送料の見積りが未入力です。先に「送料を入力して送る」を行ってください");
    const c = await store.getCustomer(o.customerId);
    if (!c) throw new Error("取引先が見つかりません");
    assertTransition(o.status, to);
    const reserve = o.route === "TT" && (o.stockReserved || fitsInStock(o.items, await levelsFor(store, id)));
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
      if (!fitsInStock(next.items, await levelsFor(store, id))) throw new Error("TT在庫が不足しています");
      await store.saveOrder({ ...next, stockReserved: true });
    }
    return next;
  }
  if (route === "TT") {
    await cancelInstruction(store, id);
    if (!fitsInStock(next.items, await levelsFor(store, id))) {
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
  const levels = await levelsFor(store, id);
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
  if (o.stockReserved && !fitsInStock(items, await levelsFor(store, id))) next = { ...next, stockReserved: false, status: "要確認" };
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
  const { consumeForBottling } = await import("./production-service");
  await consumeForBottling(store, si.items.reduce((x, i) => x + i.quantity * EQ720[i.product], 0), `出荷 ${si.deliveryNoteRef}`);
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
  await push(store, c.lineUserId, [text(
    `${c.storeName} 様、お取引登録を承認しました。TEGETEGEをよろしくお願いいたします。\n` +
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
  const levels = await levelsFor(store);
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
  customerId: string; shopId: string; items: OrderItem[]; desiredDate: string | null; adminNote: string; mode: "confirm" | "ask";
}): Promise<Order> {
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
      desiredDate: p.desiredDate, estimatedDate: null, route, routeOverridden: false, status: "承認待ち",
      stockReserved: false, subtotal: 0, discount: 0, shippingFee: 0, tax: 0, total: 0, payRef: "",
      paymentDeadline: null, paidAmount: 0, paidAt: null, reminderSentAt: null, stripePaymentIntentId: null,
      sourceText: "（管理画面から入力）", parser: "manual", shipDate: null, trackingNo: null, adminNote: p.adminNote,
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
