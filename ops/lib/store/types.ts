import type {
  BankTransaction, Batch, Customer, ForecastRow, Order, OutboxMessage, Settings, ShippingInstruction, StockReceipt, Tasting, AuditEntry, Inquiry, StockTransfer,
} from "../types";

export interface Store {
  readonly mode: "demo" | "supabase";
  getSettings(): Promise<Settings>;
  saveSettings(s: Settings): Promise<void>;
  listCustomers(): Promise<Customer[]>;
  getCustomer(id: string): Promise<Customer | null>;
  getCustomerByLine(lineUserId: string): Promise<Customer | null>;
  saveCustomer(c: Customer): Promise<void>;
  listOrders(): Promise<Order[]>;
  getOrder(id: string): Promise<Order | null>;
  saveOrder(o: Order): Promise<void>;
  nextOrderNo(date: string): Promise<string>;
  listInstructions(): Promise<ShippingInstruction[]>;
  getInstruction(id: string): Promise<ShippingInstruction | null>;
  getInstructionByOrder(orderId: string): Promise<ShippingInstruction | null>;
  saveInstruction(i: ShippingInstruction): Promise<void>;
  listReceipts(): Promise<StockReceipt[]>;
  updateReceipt(r: StockReceipt): Promise<void>;
  deleteReceipt(id: string): Promise<void>;
  addReceipt(r: StockReceipt): Promise<void>;
  listTransfers(): Promise<StockTransfer[]>;
  saveTransfer(t: StockTransfer): Promise<void>;
  getForecast(): Promise<ForecastRow[]>;
  saveForecast(rows: ForecastRow[]): Promise<void>;
  nextPayRef(): Promise<string>;
  listTransactions(): Promise<BankTransaction[]>;
  saveTransaction(t: BankTransaction): Promise<void>;
  listBatches(): Promise<Batch[]>;
  saveBatch(b: Batch): Promise<void>;
  listTastings(): Promise<Tasting[]>;
  deleteTasting(id: string): Promise<void>;
  deleteOrder(id: string): Promise<void>;
  deleteCustomer(id: string): Promise<void>;
  addAudit(e: AuditEntry): Promise<void>;
  listInquiries(limit?: number): Promise<Inquiry[]>;
  saveInquiry(i: Inquiry): Promise<void>;
  deleteInquiry(id: string): Promise<void>;
  listAudit(limit?: number): Promise<AuditEntry[]>;
  saveTasting(t: Tasting): Promise<void>;
  addOutbox(m: OutboxMessage): Promise<void>;
  listOutbox(limit?: number): Promise<OutboxMessage[]>;
}
