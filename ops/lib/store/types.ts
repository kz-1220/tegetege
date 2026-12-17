import type {
  BankTransaction, Batch, Customer, ForecastRow, Order, OutboxMessage, Settings, ShippingInstruction, StockReceipt, Tasting, OrderDraft,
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
  addReceipt(r: StockReceipt): Promise<void>;
  getForecast(): Promise<ForecastRow[]>;
  saveForecast(rows: ForecastRow[]): Promise<void>;
  nextPayRef(): Promise<string>;
  listTransactions(): Promise<BankTransaction[]>;
  saveTransaction(t: BankTransaction): Promise<void>;
  listBatches(): Promise<Batch[]>;
  saveBatch(b: Batch): Promise<void>;
  listTastings(): Promise<Tasting[]>;
  saveTasting(t: Tasting): Promise<void>;
  getOrderDraft(customerId: string): Promise<OrderDraft | null>;
  saveOrderDraft(d: OrderDraft): Promise<void>;
  deleteOrderDraft(customerId: string): Promise<void>;
  addOutbox(m: OutboxMessage): Promise<void>;
  listOutbox(limit?: number): Promise<OutboxMessage[]>;
}
