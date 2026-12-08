import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type {
  BankTransaction, Customer, ForecastRow, Order, OutboxMessage, Settings, ShippingInstruction, StockReceipt,
} from "../types";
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

const toCustomer = (r: Row): Customer => ({
  id: r.id, lineUserId: r.line_user_id, storeName: r.store_name, contactName: r.contact_name, phone: r.phone,
  postalCode: r.postal_code, address: r.address, isBusiness: r.is_business, isAdultConfirmed: r.is_adult_confirmed,
  approved: r.approved, usualItems: r.usual_items ?? [], kanaName: r.kana_name ?? "", virtualAccount: r.virtual_account,
  stripeCustomerId: r.stripe_customer_id, note: r.note, createdAt: r.created_at,
});
const fromCustomer = (c: Customer): Row => ({
  id: c.id, line_user_id: c.lineUserId, store_name: c.storeName, contact_name: c.contactName, phone: c.phone,
  postal_code: c.postalCode, address: c.address, is_business: c.isBusiness, is_adult_confirmed: c.isAdultConfirmed,
  approved: c.approved, usual_items: c.usualItems, kana_name: c.kanaName, virtual_account: c.virtualAccount,
  stripe_customer_id: c.stripeCustomerId, note: c.note,
});
const toOrder = (r: Row): Order => ({
  id: r.id, orderNo: r.order_no, customerId: r.customer_id, items: r.items, desiredDate: r.desired_date,
  estimatedDate: r.estimated_date, route: r.route, routeOverridden: r.route_overridden, status: r.status,
  stockReserved: r.stock_reserved, subtotal: r.subtotal, discount: r.discount, shippingFee: r.shipping_fee, tax: r.tax,
  total: r.total, payRef: r.pay_ref, paymentDeadline: r.payment_deadline, paidAmount: r.paid_amount, paidAt: r.paid_at,
  reminderSentAt: r.reminder_sent_at, stripePaymentIntentId: r.stripe_payment_intent_id,
  sourceText: r.source_text, parser: r.parser, shipDate: r.ship_date, trackingNo: r.tracking_no,
  adminNote: r.admin_note, createdAt: r.created_at, updatedAt: r.updated_at,
});
const fromOrder = (o: Order): Row => ({
  id: o.id, order_no: o.orderNo, customer_id: o.customerId, items: o.items, desired_date: o.desiredDate,
  estimated_date: o.estimatedDate, route: o.route, route_overridden: o.routeOverridden, status: o.status,
  stock_reserved: o.stockReserved, subtotal: o.subtotal, discount: o.discount, shipping_fee: o.shippingFee, tax: o.tax,
  total: o.total, pay_ref: o.payRef, payment_deadline: o.paymentDeadline, paid_amount: o.paidAmount, paid_at: o.paidAt,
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
    return (check(await this.db.from("customers").select("*").order("created_at")) as Row[]).map(toCustomer);
  }
  async getCustomer(id: string) {
    const r = check(await this.db.from("customers").select("*").eq("id", id).maybeSingle());
    return r ? toCustomer(r) : null;
  }
  async getCustomerByLine(l: string) {
    const r = check(await this.db.from("customers").select("*").eq("line_user_id", l).maybeSingle());
    return r ? toCustomer(r) : null;
  }
  async saveCustomer(c: Customer) { check(await this.db.from("customers").upsert(fromCustomer(c))); }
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
      id: r.id, product: r.product, quantity: r.quantity, receivedOn: r.received_on, note: r.note,
    })) as StockReceipt[];
  }
  async addReceipt(r: StockReceipt) {
    check(await this.db.from("stock_receipts").insert({
      id: r.id, product: r.product, quantity: r.quantity, received_on: r.receivedOn, note: r.note,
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
    const r = check(await this.db.from("orders").select("pay_ref").order("pay_ref", { ascending: false }).limit(1)) as Row[];
    return String(Math.max(1000, Number(r[0]?.pay_ref) || 0) + 1);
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
  async addOutbox(m: OutboxMessage) {
    check(await this.db.from("message_log").insert({ to_user: m.to, kind: m.kind, text: m.text, flex: m.flex ?? null }));
  }
  async listOutbox(limit = 30) {
    return (check(await this.db.from("message_log").select("*").order("created_at", { ascending: false }).limit(limit)) as Row[])
      .map((r) => ({ id: r.id, to: r.to_user, kind: r.kind, text: r.text, flex: r.flex, createdAt: r.created_at }));
  }
}
