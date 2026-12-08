export type ProductCode = "720" | "1800";
export const PRODUCTS: Record<ProductCode, string> = {
  "720": "TEGETEGE 720ml",
  "1800": "TEGETEGE 1,800ml",
};

export type OrderStatus =
  | "下書き" | "承認待ち" | "確定" | "要確認" | "出荷待ち" | "発送済み" | "納品済み" | "キャンセル";
export const ORDER_STATUSES: OrderStatus[] = [
  "下書き", "承認待ち", "確定", "要確認", "出荷待ち", "発送済み", "納品済み", "キャンセル",
];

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
  subtotal: number;
  shippingFee: number;
  total: number;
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
  priceByProduct: Record<ProductCode, number>; // 税込単価（円）
  bottlesPerCase: Record<ProductCode, number>;
  ttShippingFee: number;
  kuraShippingFeePerCase: number;
  freeShippingThreshold: number;
  ttMaxCases: number; // この数未満ならTT直送候補
  ttPrefectures: string[];
  ttLeadDays: number;
  kuraLeadDays: number;
}

export interface OutboxMessage {
  id: string;
  to: string;
  kind: "reply" | "push" | "incoming";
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
