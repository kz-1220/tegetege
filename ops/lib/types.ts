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

/** 店舗（配送先・LP掲載の単位） */
export interface Shop {
  id: string;
  name: string;
  postalCode: string;
  prefecture: string;
  address: string; // 都道府県より後
  phone: string;
  isDelivery: boolean;
  /** 公式サイト・インスタへの掲載への同意（お客様） */
  listingConsent: boolean;
  /** 公式サイトに載せる（管理者が切替。同意がある店だけ） */
  listed: boolean;
  /** 公式サイトでの表示名（空なら name） */
  displayName: string;
  /** 業態（SHOP_CATEGORIES） */
  category: string;
  /** 写真のURL（なければLPでは商品写真） */
  photoUrl: string | null;
  instagramUrl: string;
  /** 空なら住所から Google マップの検索URLを作る */
  mapUrl: string;
}

export const SHOP_CATEGORIES = ["居酒屋", "バー", "バル", "レストラン", "酒販店", "その他"] as const;

/** 取引先（会社）。storeName/address/postalCode/phone は旧データ互換（代表店舗の値） */
export interface Customer {
  id: string;
  lineUserId: string | null;
  storeName: string; // 会社名
  companyKana: string;
  representative: string;
  contactEmail: string;
  billingEmail: string;
  invoiceRegNo: string;
  monthlyVolume: number; // 720ml換算 本/月
  shops: Shop[];
  termsAgreedAt: string | null;
  tastingEnabled: boolean;
  tastingOrderId: string | null;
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

export type OrderKind = "通常" | "試飲";
export interface Order {
  id: string;
  orderNo: string; // 納品書番号として利用
  kind: OrderKind;
  customerId: string;
  shopId: string | null;
  items: OrderItem[];
  desiredDate: string | null; // YYYY-MM-DD
  /** お届け希望の時間帯（仮。配送方法が決まったら見直す） */
  desiredTime?: string | null;
  /** TT直送の出荷元（福岡・大阪の倉庫）。酒造直送では使わない */
  shipFrom?: TTLocation | null;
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

/** 瓶詰めした商品の置き場所 */
export type StockLocation = "酒造" | "福岡" | "大阪";
export type TTLocation = "福岡" | "大阪";
export const STOCK_LOCATIONS: StockLocation[] = ["酒造", "福岡", "大阪"];
export const TT_LOCATIONS: TTLocation[] = ["福岡", "大阪"];
/** お届け希望の時間帯（仮。一般的な宅配便の区分） */
export const DELIVERY_TIMES = ["午前中", "14〜16時", "16〜18時", "18〜20時", "19〜21時"] as const;

/** 場所の間の移動（予定 → 発送済み → 到着）。数量は本 */
export interface StockTransfer {
  id: string;
  from: StockLocation;
  to: StockLocation;
  items: OrderItem[];
  plannedDate: string; // 発送予定日
  arrivalDate: string | null; // 到着予定日
  status: "予定" | "発送済み" | "到着" | "キャンセル";
  shippedOn: string | null;
  arrivedOn: string | null;
  note: string;
  createdAt: string;
}

/** 在庫の記録（入荷・瓶詰め・出庫・棚卸しの調整）。location が無い古い記録は大阪 */
export interface StockReceipt {
  id: string;
  location?: StockLocation;
  transferId?: string | null;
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
  tastingEnabled: boolean;
  tastingItems: OrderItem[];
  termsUrl: string;
  publicStoresShowAddress: boolean;
  realisationRate: number; // 月間取引予定数の実現率
  safetyStock: number; // 720ml換算本数（固定分）
  safetyRate: number; // 安全在庫 = 確定需要 × この割合 ＋ safetyStock
  productionLeadMonths: number;
  minBatchBottles: number;
  takeBackMonths: number;
  takeBackWarnDays: number;
  forecastPublishedAt: string | null;
  /** LINEリッチメニュー（全員用・取引先用）のID。設定から作成 */
  richMenuGeneralId?: string | null;
  richMenuBusinessId?: string | null;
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
  kind: "reply" | "push" | "incoming" | "admin" | "mail";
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

export type BatchStatus = "計画中" | "酒造へ発注済" | "仕込み中" | "完成・保管中" | "引取完了";
export const BATCH_STATUSES: BatchStatus[] = ["計画中", "酒造へ発注済", "仕込み中", "完成・保管中", "引取完了"];
/** 仕込み（原酒のバッチ）。数量は720ml換算本数 */
export interface Batch {
  id: string;
  batchNo: string;
  plannedDate: string; // 仕込み予定日
  expectedCompletion: string; // 完成予定日
  bottles: number;
  status: BatchStatus;
  completedOn: string | null;
  takeBackDeadline: string | null; // 完成 + takeBackMonths
  remaining: number;
  orderIssuedAt: string | null; // 仕込み発注（書面）発行日
  kuraAcceptedAt: string | null;
  note: string;
  sample?: boolean;
}
/** 720ml換算（容量比） */
export const EQ720: Record<ProductCode, number> = { "720": 1, "1800": 2.5 };

/** 試飲の申込（注文・取引登録とは別の流れ） */
export const TASTING_STATUSES = ["申込", "発送準備", "発送済", "連絡あり", "フォロー済", "見送り"] as const;
export type TastingStatus = (typeof TASTING_STATUSES)[number];
export interface Tasting {
  id: string;
  lineUserId: string | null;
  /** 取引登録したら紐づく */
  customerId: string | null;
  shopName: string;
  category: string;
  contactName: string;
  phone: string;
  postalCode: string;
  prefecture: string;
  address: string; // 都道府県より後
  note: string;
  items: OrderItem[];
  status: TastingStatus;
  source: "LINE" | "管理画面";
  shipDate: string | null;
  trackingNo: string;
  /** 到着日（発送登録時は予定日。管理画面で修正可） */
  arrivalDate: string | null;
  /** 到着日以降にお客様からLINEが来た日時 */
  customerMessagedAt: string | null;
  followupSentAt: string | null;
  adminNote: string;
  sample?: boolean;
  createdAt: string;
  updatedAt: string;
}

/** 作業ログ（誰が・いつ・何をしたか。削除した内容もここに残す） */
export interface AuditEntry {
  id: string;
  at: string;
  /** 操作した人（メールアドレス）。お客様・自動処理は「お客様（LINE）」「自動（日次ジョブ）」など */
  actor: string;
  role: string;
  action: string;
  summary: string;
  /** 入力内容・削除前のデータなど */
  detail?: unknown;
}

/** 公式サイトのお問い合わせ */
export const INQUIRY_CATEGORIES = ["商品について", "取材・メディア掲載", "卸・お取引のご相談", "その他"] as const;
export type InquiryStatus = "新規" | "対応済み" | "営業・迷惑";
export interface Inquiry {
  id: string; createdAt: string; category: string; name: string; company: string; email: string; phone: string; message: string;
  status: InquiryStatus; spamReason: string; ipHash: string; userAgent: string; mailed: boolean; adminNote: string;
  /** 返信の下書き（管理画面で作成・保存） */
  replyDraft?: string;
  /** 送った返信の本文と日時 */
  replyText?: string; repliedAt?: string | null;
}
