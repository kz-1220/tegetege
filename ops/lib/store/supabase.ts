import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type {
  BankTransaction, Batch, Customer, Shop, ForecastRow, Order, OutboxMessage, Settings, ShippingInstruction, StockReceipt, Tasting, AuditEntry, Inquiry, StockTransfer } from "../types";
import { DEFAULT_SETTINGS } from "../settings";
import type { Store } from "./types";

/* eslint-disable @typescript-eslint/no-explicit-any */
type Row = Record<string, any>;

/** サーバー専用（service role キーを使用） */
export function serviceClient(): SupabaseClient {
  return createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { persistSession: false },
  });
}

function check<T>(r: { data: T; error: { message: string } | null }): T {
  if (r.error) throw new Error(r.error.message);
  return r.data;
}

const toShop = (r: Row): Shop => ({
  id: r.id, name: r.name, postalCode: r.postal_code, prefecture: r.prefecture, address: r.address, phone: r.phone,
  isDelivery: r.is_delivery, listingConsent: r.listing_consent, listed: r.listed,
  displayName: r.display_name ?? "", category: r.category ?? "", photoUrl: r.photo_url ?? null,
  instagramUrl: r.instagram_url ?? "", mapUrl: r.map_url ?? "",
});
const toCustomer = (r: Row): Customer => ({
  companyKana: r.company_kana ?? "", representative: r.representative ?? "", contactEmail: r.contact_email ?? "",
  billingEmail: r.billing_email ?? "", invoiceRegNo: r.invoice_reg_no ?? "", monthlyVolume: r.monthly_volume ?? 0,
  shops: ((r.shops ?? []) as Row[]).sort((a, b) => String(a.created_at).localeCompare(String(b.created_at))).map(toShop),
  termsAgreedAt: r.terms_agreed_at, tastingEnabled: r.tasting_enabled ?? true, tastingOrderId: r.tasting_order_id,
  id: r.id, lineUserId: r.line_user_id, storeName: r.store_name, contactName: r.contact_name, phone: r.phone,
  postalCode: r.postal_code, address: r.address, isBusiness: r.is_business, isAdultConfirmed: r.is_adult_confirmed,
  approved: r.approved, usualItems: r.usual_items ?? [], kanaName: r.kana_name ?? "", virtualAccount: r.virtual_account,
  stripeCustomerId: r.stripe_customer_id, note: r.note, createdAt: r.created_at,
});
const fromCustomer = (c: Customer): Row => ({
  company_kana: c.companyKana, representative: c.representative, contact_email: c.contactEmail, billing_email: c.billingEmail,
  invoice_reg_no: c.invoiceRegNo, monthly_volume: c.monthlyVolume, terms_agreed_at: c.termsAgreedAt,
  tasting_enabled: c.tastingEnabled, tasting_order_id: c.tastingOrderId,
  id: c.id, line_user_id: c.lineUserId, store_name: c.storeName, contact_name: c.contactName, phone: c.phone,
  postal_code: c.postalCode, address: c.address, is_business: c.isBusiness, is_adult_confirmed: c.isAdultConfirmed,
  approved: c.approved, usual_items: c.usualItems, kana_name: c.kanaName, virtual_account: c.virtualAccount,
  stripe_customer_id: c.stripeCustomerId, note: c.note,
});
const toOrder = (r: Row): Order => ({
  kind: r.kind ?? "通常", shopId: r.shop_id,
  id: r.id, orderNo: r.order_no, customerId: r.customer_id, items: r.items, desiredDate: r.desired_date, desiredTime: r.desired_time ?? null, shipFrom: r.ship_from ?? null,
  estimatedDate: r.estimated_date, route: r.route, routeOverridden: r.route_overridden, status: r.status,
  stockReserved: r.stock_reserved, subtotal: r.subtotal, discount: r.discount, shippingFee: r.shipping_fee, tax: r.tax,
  total: r.total, payRef: r.pay_ref ?? "", paymentDeadline: r.payment_deadline, paidAmount: r.paid_amount, paidAt: r.paid_at,
  reminderSentAt: r.reminder_sent_at, stripePaymentIntentId: r.stripe_payment_intent_id,
  sourceText: r.source_text, parser: r.parser, shipDate: r.ship_date, trackingNo: r.tracking_no,
  adminNote: r.admin_note, createdAt: r.created_at, updatedAt: r.updated_at,
});
const fromOrder = (o: Order): Row => ({
  kind: o.kind, shop_id: o.shopId,
  id: o.id, order_no: o.orderNo, customer_id: o.customerId, items: o.items, desired_date: o.desiredDate, desired_time: o.desiredTime ?? null, ship_from: o.shipFrom ?? null,
  estimated_date: o.estimatedDate, route: o.route, route_overridden: o.routeOverridden, status: o.status,
  stock_reserved: o.stockReserved, subtotal: o.subtotal, discount: o.discount, shipping_fee: o.shippingFee, tax: o.tax,
  total: o.total, pay_ref: o.payRef || null, payment_deadline: o.paymentDeadline, paid_amount: o.paidAmount, paid_at: o.paidAt,
  reminder_sent_at: o.reminderSentAt, stripe_payment_intent_id: o.stripePaymentIntentId,
  source_text: o.sourceText, parser: o.parser, ship_date: o.shipDate, tracking_no: o.trackingNo,
  admin_note: o.adminNote, updated_at: new Date().toISOString(),
});
const toInstr = (r: Row): ShippingInstruction => ({
  id: r.id, orderId: r.order_id, deliveryNoteRef: r.delivery_note_ref, shipToName: r.ship_to_name,
  shipToAddress: r.ship_to_address, shipToPhone: r.ship_to_phone, items: r.items, requestedDate: r.requested_date,
  status: r.status, shippedOn: r.shipped_on, trackingNo: r.tracking_no, createdAt: r.created_at,
});
const fromInstr = (i: ShippingInstruction): Row => ({
  id: i.id, order_id: i.orderId, delivery_note_ref: i.deliveryNoteRef, ship_to_name: i.shipToName,
  ship_to_address: i.shipToAddress, ship_to_phone: i.shipToPhone, items: i.items, requested_date: i.requestedDate,
  status: i.status, shipped_on: i.shippedOn, tracking_no: i.trackingNo,
});

export class SupabaseStore implements Store {
  readonly mode = "supabase" as const;
  private db = serviceClient();

  async getSettings(): Promise<Settings> {
    const r = check(await this.db.from("app_settings").select("value").eq("id", 1).maybeSingle());
    return { ...DEFAULT_SETTINGS, ...((r as Row | null)?.value ?? {}) };
  }
  async saveSettings(s: Settings) {
    check(await this.db.from("app_settings").upsert({ id: 1, value: s, updated_at: new Date().toISOString() }));
  }
  async listCustomers() {
    return (check(await this.db.from("customers").select("*, shops(*)").order("created_at")) as Row[]).map(toCustomer);
  }
  async getCustomer(id: string) {
    const r = check(await this.db.from("customers").select("*, shops(*)").eq("id", id).maybeSingle());
    return r ? toCustomer(r) : null;
  }
  async getCustomerByLine(l: string) {
    const r = check(await this.db.from("customers").select("*, shops(*)").eq("line_user_id", l).maybeSingle());
    return r ? toCustomer(r) : null;
  }
  async saveCustomer(c: Customer) {
    check(await this.db.from("customers").upsert(fromCustomer(c)));
    if (c.shops.length) check(await this.db.from("shops").upsert(c.shops.map((s) => ({
      id: s.id, customer_id: c.id, name: s.name, postal_code: s.postalCode, prefecture: s.prefecture, address: s.address,
      phone: s.phone, is_delivery: s.isDelivery, listing_consent: s.listingConsent, listed: s.listed,
      display_name: s.displayName, category: s.category, photo_url: s.photoUrl,
      instagram_url: s.instagramUrl, map_url: s.mapUrl,
    }))));
    const ids = c.shops.map((s) => s.id);
    const del = this.db.from("shops").delete().eq("customer_id", c.id);
    check(await (ids.length ? del.not("id", "in", `(${ids.join(",")})`) : del));
  }
  async listOrders() {
    return (check(await this.db.from("orders").select("*").order("created_at", { ascending: false })) as Row[]).map(toOrder);
  }
  async getOrder(id: string) {
    const r = check(await this.db.from("orders").select("*").eq("id", id).maybeSingle());
    return r ? toOrder(r) : null;
  }
  async saveOrder(o: Order) { check(await this.db.from("orders").upsert(fromOrder(o))); }
  async nextOrderNo(date: string) {
    const prefix = "TT-" + date.replace(/-/g, "").slice(2) + "-";
    const rows = check(await this.db.from("orders").select("order_no").like("order_no", prefix + "%")) as Row[];
    const n = Math.max(0, ...rows.map((r) => parseInt(String(r.order_no).slice(prefix.length), 10) || 0)) + 1;
    return prefix + String(n).padStart(3, "0");
  }
  async listInstructions() {
    return (check(await this.db.from("shipping_instructions").select("*").order("requested_date")) as Row[]).map(toInstr);
  }
  async getInstruction(id: string) {
    const r = check(await this.db.from("shipping_instructions").select("*").eq("id", id).maybeSingle());
    return r ? toInstr(r) : null;
  }
  async getInstructionByOrder(orderId: string) {
    const r = check(await this.db.from("shipping_instructions").select("*").eq("order_id", orderId).maybeSingle());
    return r ? toInstr(r) : null;
  }
  async saveInstruction(i: ShippingInstruction) { check(await this.db.from("shipping_instructions").upsert(fromInstr(i))); }
  async listReceipts() {
    return (check(await this.db.from("stock_receipts").select("*").order("received_on")) as Row[]).map((r) => ({
      id: r.id, location: r.location ?? "大阪", transferId: r.transfer_id ?? null, product: r.product, quantity: r.quantity, receivedOn: r.received_on, note: r.note,
    })) as StockReceipt[];
  }
  async addReceipt(r: StockReceipt) {
    check(await this.db.from("stock_receipts").insert({
      id: r.id, location: r.location ?? "大阪", transfer_id: r.transferId ?? null, product: r.product, quantity: r.quantity, received_on: r.receivedOn, note: r.note,
    }));
  }
  async updateReceipt(r: StockReceipt) {
    check(await this.db.from("stock_receipts").update({ location: r.location ?? "大阪", product: r.product, quantity: r.quantity, received_on: r.receivedOn, note: r.note }).eq("id", r.id));
  }
  async deleteReceipt(id: string) { check(await this.db.from("stock_receipts").delete().eq("id", id)); }
  async listTransfers() {
    return (check(await this.db.from("stock_transfers").select("*").order("planned_date", { ascending: false })) as Row[]).map((r): StockTransfer => ({
      id: r.id, from: r.from_location, to: r.to_location, items: r.items, plannedDate: r.planned_date, arrivalDate: r.arrival_date,
      status: r.status, shippedOn: r.shipped_on, arrivedOn: r.arrived_on, note: r.note ?? "", createdAt: r.created_at,
    }));
  }
  async saveTransfer(t: StockTransfer) {
    check(await this.db.from("stock_transfers").upsert({
      id: t.id, from_location: t.from, to_location: t.to, items: t.items, planned_date: t.plannedDate, arrival_date: t.arrivalDate,
      status: t.status, shipped_on: t.shippedOn, arrived_on: t.arrivedOn, note: t.note, created_at: t.createdAt,
    }));
  }
  async getForecast() {
    return (check(await this.db.from("forecasts").select("*").order("month")) as Row[]).map((r) => ({
      month: r.month, product: r.product, quantity: r.quantity,
    })) as ForecastRow[];
  }
  async saveForecast(rows: ForecastRow[]) {
    check(await this.db.from("forecasts").upsert(rows.map((r) => ({ ...r, updated_at: new Date().toISOString() }))));
  }
  async nextPayRef() {
    // 照合番号は数値で最大＋1（文字列の並びだと "999" > "1001" になるため全件から求める）
    const r = check(await this.db.from("orders").select("pay_ref").not("pay_ref", "is", null)) as Row[];
    return String(Math.max(1000, ...r.map((x) => Number(x.pay_ref) || 0)) + 1);
  }
  async listTransactions() {
    return (check(await this.db.from("bank_transactions").select("*").order("created_at", { ascending: false })) as Row[]).map((r) => ({
      id: r.id, provider: r.provider, externalId: r.external_id, date: r.date, amount: r.amount, payerName: r.payer_name,
      virtualAccount: r.virtual_account, status: r.status, reason: r.reason, matchedOrderIds: r.matched_order_ids ?? [],
      createdAt: r.created_at,
    })) as BankTransaction[];
  }
  async saveTransaction(t: BankTransaction) {
    check(await this.db.from("bank_transactions").upsert({
      id: t.id, provider: t.provider, external_id: t.externalId, date: t.date, amount: t.amount, payer_name: t.payerName,
      virtual_account: t.virtualAccount, status: t.status, reason: t.reason, matched_order_ids: t.matchedOrderIds,
    }));
  }
  async listBatches() {
    return (check(await this.db.from("batches").select("*").order("planned_date")) as Row[]).map((r) => ({
      id: r.id, batchNo: r.batch_no, plannedDate: r.planned_date, expectedCompletion: r.expected_completion, bottles: r.bottles,
      status: r.status, completedOn: r.completed_on, takeBackDeadline: r.take_back_deadline, remaining: r.remaining,
      orderIssuedAt: r.order_issued_at, kuraAcceptedAt: r.kura_accepted_at, note: r.note,
    })) as Batch[];
  }
  async saveBatch(b: Batch) {
    check(await this.db.from("batches").upsert({
      id: b.id, batch_no: b.batchNo, planned_date: b.plannedDate, expected_completion: b.expectedCompletion, bottles: b.bottles,
      status: b.status, completed_on: b.completedOn, take_back_deadline: b.takeBackDeadline, remaining: b.remaining,
      order_issued_at: b.orderIssuedAt, kura_accepted_at: b.kuraAcceptedAt, note: b.note,
    }));
  }
  async listTastings() {
    return (check(await this.db.from("tastings").select("*").order("created_at", { ascending: false })) as Row[]).map((r): Tasting => ({
      id: r.id, lineUserId: r.line_user_id, customerId: r.customer_id, shopName: r.shop_name, category: r.category ?? "", contactName: r.contact_name ?? "",
      phone: r.phone ?? "", postalCode: r.postal_code ?? "", prefecture: r.prefecture ?? "", address: r.address ?? "", note: r.note ?? "",
      items: r.items ?? [], status: r.status, source: r.source, shipDate: r.ship_date, trackingNo: r.tracking_no ?? "", arrivalDate: r.arrival_date,
      customerMessagedAt: r.customer_messaged_at, followupSentAt: r.followup_sent_at, adminNote: r.admin_note ?? "", createdAt: r.created_at, updatedAt: r.updated_at,
    }));
  }
  async saveTasting(t: Tasting) {
    check(await this.db.from("tastings").upsert({
      id: t.id, line_user_id: t.lineUserId, customer_id: t.customerId, shop_name: t.shopName, category: t.category, contact_name: t.contactName,
      phone: t.phone, postal_code: t.postalCode, prefecture: t.prefecture, address: t.address, note: t.note, items: t.items, status: t.status,
      source: t.source, ship_date: t.shipDate, tracking_no: t.trackingNo, arrival_date: t.arrivalDate, customer_messaged_at: t.customerMessagedAt,
      followup_sent_at: t.followupSentAt, admin_note: t.adminNote, created_at: t.createdAt, updated_at: t.updatedAt,
    }));
  }
  async deleteTasting(id: string) { check(await this.db.from("tastings").delete().eq("id", id)); }
  async deleteOrder(id: string) { check(await this.db.from("orders").delete().eq("id", id)); } // 出荷指示は on delete cascade
  async deleteCustomer(id: string) { check(await this.db.from("customers").delete().eq("id", id)); } // 店舗は cascade、試飲は set null
  async listInquiries(limit = 500) {
    return (check(await this.db.from("inquiries").select("*").order("created_at", { ascending: false }).limit(limit)) as Row[]).map((r): Inquiry => ({
      id: r.id, createdAt: r.created_at, category: r.category, name: r.name, company: r.company, email: r.email, phone: r.phone, message: r.message,
      status: r.status, spamReason: r.spam_reason, ipHash: r.ip_hash, userAgent: r.user_agent, mailed: r.mailed, adminNote: r.admin_note ?? "",
      replyDraft: r.reply_draft ?? "", replyText: r.reply_text ?? "", repliedAt: r.replied_at ?? null,
    }));
  }
  async saveInquiry(i: Inquiry) {
    check(await this.db.from("inquiries").upsert({
      id: i.id, created_at: i.createdAt, category: i.category, name: i.name, company: i.company, email: i.email, phone: i.phone, message: i.message,
      status: i.status, spam_reason: i.spamReason, ip_hash: i.ipHash, user_agent: i.userAgent, mailed: i.mailed, admin_note: i.adminNote,
      reply_draft: i.replyDraft ?? "", reply_text: i.replyText ?? "", replied_at: i.repliedAt ?? null,
    }));
  }
  async deleteInquiry(id: string) { check(await this.db.from("inquiries").delete().eq("id", id)); }
  async addAudit(e: AuditEntry) {
    check(await this.db.from("audit_log").insert({ id: e.id, at: e.at, actor: e.actor, role: e.role, action: e.action, summary: e.summary, detail: e.detail ?? null }));
  }
  async listAudit(limit = 200) {
    return (check(await this.db.from("audit_log").select("*").order("at", { ascending: false }).limit(limit)) as Row[])
      .map((r): AuditEntry => ({ id: r.id, at: r.at, actor: r.actor, role: r.role, action: r.action, summary: r.summary, detail: r.detail }));
  }
  async addOutbox(m: OutboxMessage) {
    check(await this.db.from("message_log").insert({ to_user: m.to, kind: m.kind, text: m.text, flex: m.flex ?? null }));
  }
  async listOutbox(limit = 30) {
    return (check(await this.db.from("message_log").select("*").order("created_at", { ascending: false }).limit(limit)) as Row[])
      .map((r) => ({ id: r.id, to: r.to_user, kind: r.kind, text: r.text, flex: r.flex, createdAt: r.created_at }));
  }
}
