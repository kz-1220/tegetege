import type {
  BankTransaction, Batch, Customer, ForecastRow, Order, OutboxMessage, Settings, ShippingInstruction, StockReceipt, Tasting, AuditEntry, Inquiry, StockTransfer } from "../types";
import type { Store } from "./types";

export interface MemoryData {
  settings: Settings;
  customers: Customer[];
  orders: Order[];
  instructions: ShippingInstruction[];
  receipts: StockReceipt[];
  forecast: ForecastRow[];
  outbox: OutboxMessage[];
  transactions: BankTransaction[];
  batches: Batch[];
  tastings: Tasting[];
  audit?: AuditEntry[];
  inquiries?: Inquiry[];
  transfers?: StockTransfer[];
}

const clone = <T>(v: T): T => structuredClone(v);
function upsert<T extends { id: string }>(list: T[], v: T) {
  const i = list.findIndex((x) => x.id === v.id);
  if (i >= 0) list[i] = clone(v); else list.push(clone(v));
}

export class MemoryStore implements Store {
  readonly mode = "demo" as const;
  constructor(public data: MemoryData) {}
  async getSettings() { return clone(this.data.settings); }
  async saveSettings(s: Settings) { this.data.settings = clone(s); }
  async listCustomers() { return clone(this.data.customers); }
  async getCustomer(id: string) { return clone(this.data.customers.find((c) => c.id === id) ?? null); }
  async getCustomerByLine(l: string) { return clone(this.data.customers.find((c) => c.lineUserId === l) ?? null); }
  async saveCustomer(c: Customer) { upsert(this.data.customers, c); }
  async listOrders() { return clone(this.data.orders); }
  async getOrder(id: string) { return clone(this.data.orders.find((o) => o.id === id) ?? null); }
  async saveOrder(o: Order) { upsert(this.data.orders, o); }
  async nextOrderNo(date: string) {
    const prefix = "TT-" + date.replace(/-/g, "").slice(2) + "-";
    const n = Math.max(0, ...this.data.orders.filter((o) => o.orderNo.startsWith(prefix))
      .map((o) => parseInt(o.orderNo.slice(prefix.length), 10) || 0)) + 1;
    return prefix + String(n).padStart(3, "0");
  }
  async listInstructions() { return clone(this.data.instructions); }
  async getInstruction(id: string) { return clone(this.data.instructions.find((i) => i.id === id) ?? null); }
  async getInstructionByOrder(orderId: string) {
    return clone(this.data.instructions.find((i) => i.orderId === orderId) ?? null);
  }
  async saveInstruction(i: ShippingInstruction) { upsert(this.data.instructions, i); }
  async listReceipts() { return clone(this.data.receipts); }
  async addReceipt(r: StockReceipt) { this.data.receipts.push(clone(r)); }
  async updateReceipt(r: StockReceipt) { upsert(this.data.receipts, r); }
  async listTransfers() { return clone((this.data.transfers ?? []).slice().sort((a, b) => b.plannedDate.localeCompare(a.plannedDate))); }
  async saveTransfer(t: StockTransfer) { this.data.transfers ??= []; upsert(this.data.transfers, t); }
  async deleteReceipt(id: string) { this.data.receipts = this.data.receipts.filter((x) => x.id !== id); }
  async getForecast() { return clone(this.data.forecast); }
  async saveForecast(rows: ForecastRow[]) {
    for (const r of rows) {
      const i = this.data.forecast.findIndex((f) => f.month === r.month && f.product === r.product);
      if (i >= 0) this.data.forecast[i] = { ...r }; else this.data.forecast.push({ ...r });
    }
  }
  async nextPayRef() {
    return String(Math.max(1000, ...this.data.orders.map((o) => Number(o.payRef) || 0)) + 1);
  }
  async listTransactions() { return clone(this.data.transactions); }
  async saveTransaction(t: BankTransaction) { upsert(this.data.transactions, t); }
  async listBatches() { return clone(this.data.batches); }
  async saveBatch(b: Batch) { upsert(this.data.batches, b); }
  async listTastings() { return clone(this.data.tastings ?? []); }
  async saveTasting(t: Tasting) { this.data.tastings ??= []; upsert(this.data.tastings, t); }
  async deleteTasting(id: string) { this.data.tastings = (this.data.tastings ?? []).filter((t) => t.id !== id); }
  async deleteOrder(id: string) {
    this.data.orders = this.data.orders.filter((o) => o.id !== id);
    this.data.instructions = this.data.instructions.filter((i) => i.orderId !== id);
  }
  async deleteCustomer(id: string) {
    this.data.customers = this.data.customers.filter((c) => c.id !== id);
    for (const t of this.data.tastings ?? []) if (t.customerId === id) t.customerId = null;
  }
  async listInquiries(limit = 500) { return clone((this.data.inquiries ?? []).slice().sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, limit)); }
  async saveInquiry(i: Inquiry) { this.data.inquiries ??= []; upsert(this.data.inquiries, i); }
  async deleteInquiry(id: string) { this.data.inquiries = (this.data.inquiries ?? []).filter((x) => x.id !== id); }
  async addAudit(e: AuditEntry) { this.data.audit ??= []; this.data.audit.unshift(clone(e)); this.data.audit.splice(2000); }
  async listAudit(limit = 200) { return clone((this.data.audit ?? []).slice(0, limit)); }
  async addOutbox(m: OutboxMessage) { this.data.outbox.unshift(clone(m)); this.data.outbox.splice(100); }
  async listOutbox(limit = 30) { return clone(this.data.outbox.slice(0, limit)); }
}
