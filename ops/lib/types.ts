export type ProductCode = "720" | "1800";
export const PRODUCTS: Record<ProductCode, string> = {
  "720": "TEGETEGE 720ml",
  "1800": "TEGETEGE 1,800ml",
};

export type OrderStatus =
  | "下書き" | "承認待ち" | "要確認" | "入金待ち" | "期限切れ" | "入金確認済" | "出荷待ち" | "発送済み" | "納品済み" | "キャンセル";
export const ORDER_STATUSES: OrderStatus[] = [
  "下書き", "承認待ち", "要確認", "入金待ち", "期限切れ", "入金確認済", "出荷待ち", "発送済み", "納品済み", "キャンセル",
];
/** 入金確認後（出荷を解放してよい）ステータス */
export const PAID_STATUSES: OrderStatus[] = ["入金確認済", "出荷待ち", "発送済み", "納品済み"];

export type PaymentProviderId = "manual" | "csv" | "gmo_aozora" | "stripe_bank_transfer";

export type Route = "TT" | "KURA";
export const ROUTE_LABEL: Record<Route, string> = { TT: "TT直送", KURA: "酒造直送" };

export interface OrderItem { product: ProductCode; quantity: number } // quantity in bottles

export interface Customer {
  id: string;
  lineUserId: string | null;
  storeName: string;
  contactName: string;
  phone: string;
  postalCode: string;
  address: string;
  isBusiness: boolean;
  isAdultConfirmed: boolean;
  approved: boolean;
  usualItems: OrderItem[];
  /** 振込依頼人名の照合用（カタカナ、例: タナカショクドウ） */
  kanaName: string;
  /** 顧客ごとのバーチャル口座番号（GMOあおぞら / Stripe） */
  virtualAccount: string | null;
  stripeCustomerId: string | null;
  note: string;
  sample?: boolean;
  createdAt: string;
}

export interface Order {
  id: string;
  orderNo: string; // 納品書番号として利用
  customerId: string;
  items: OrderItem[];
  desiredDate: string | null; // YYYY-MM-DD
  estimatedDate: string | null;
  route: Route;
  routeOverridden: boolean;
  status: OrderStatus;
  stockReserved: boolean;
  subtotal: number; // 税抜・割引前
  discount: number; // 税抜
  shippingFee: number; // 税抜
  tax: number;
  total: number; // 税込請求額
  /** 振込依頼人名の前に付けてもらう照合番号（4桁） */
  payRef: string;
  paymentDeadline: string | null;
  paidAmount: number;
  paidAt: string | null;
  reminderSentAt: string | null;
  stripePaymentIntentId: string | null;
  sourceText: string;
  parser: "claude" | "regex" | "manual";
  shipDate: string | null;
  trackingNo: string | null;
  adminNote: string;
  sample?: boolean;
  createdAt: string;
  updatedAt: string;
}

/** 酒造向けに見せる出荷指示（価格・在庫は含めない） */
export interface ShippingInstruction {
  id: string;
  orderId: string;
  deliveryNoteRef: string;
  shipToName: string;
  shipToAddress: string;
  shipToPhone: string;
  items: OrderItem[];
  requestedDate: string | null;
  status: "未発送" | "発送済み" | "キャンセル";
  shippedOn: string | null;
  trackingNo: string | null;
  sample?: boolean;
  createdAt: string;
}

export interface StockReceipt {
  id: string;
  product: ProductCode;
  quantity: number;
  receivedOn: string;
  note: string;
  sample?: boolean;
}

export interface ForecastRow { month: string; product: ProductCode; quantity: number } // month YYYY-MM

export interface Settings {
  salesEnabled: boolean;
  priceByProduct: Record<ProductCode, number>; // 税抜単価（円）
  bottlesPerCase: Record<ProductCode, number>;
  taxRate: number; // 0.1
  discountMinCases: number; // この数以上で割引（ケース換算）
  discountRate: number; // 0.1
  ttShippingFee: number; // 税抜
  kuraShippingFeePerCase: number; // 税抜
  freeShippingMinCases: number; // この数以上で送料無料（ケース換算）
  paymentLeadDays: number; // 振込期限 = 希望配送日 − この日数
  reminderDaysBefore: number;
  paymentProvider: PaymentProviderId;
  bankAccountText: string; // 振込先
  invoiceRegNo: string; // 適格請求書発行事業者登録番号
  issuerName: string;
  issuerAddress: string;
  ttMaxCases: number; // この数未満ならTT直送候補
  ttPrefectures: string[];
  ttLeadDays: number;
  kuraLeadDays: number;
}

export interface OutboxMessage {
  id: string;
  to: string;
  kind: "reply" | "push" | "incoming" | "admin";
  text: string;
  flex?: unknown;
  createdAt: string;
}

export interface ParsedOrder {
  items: OrderItem[];
  desiredDate: string | null;
  usual: boolean;
  genericCases: number | null;
  confident: boolean;
}

/** 銀行入金（CSV・Webhook等から取り込んだ1件） */
export interface BankTransaction {
  id: string;
  provider: PaymentProviderId;
  externalId: string | null;
  date: string;
  amount: number;
  payerName: string;
  virtualAccount: string | null;
  status: "照合済み" | "要確認" | "対応済み";
  reason: string;
  matchedOrderIds: string[];
  sample?: boolean;
  createdAt: string;
}
