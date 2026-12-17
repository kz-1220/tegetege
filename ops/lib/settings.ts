import type { Settings } from "./types";
/** 価格は税抜。1,800ml単価・送料・振込先はサンプル（管理画面の設定で変更） */
export const DEFAULT_SETTINGS: Settings = {
  salesEnabled: false,
  priceByProduct: { "720": 1980, "1800": 3960 },
  bottlesPerCase: { "720": 6, "1800": 6 },
  taxRate: 0.1,
  tastingEnabled: true,
  tastingItems: [{ product: "720", quantity: 1 }],
  termsUrl: "/terms",
  publicStoresShowAddress: false,
  // 仕込み計画の前提は未確定のため0（管理画面 > 設定 で入力）
  realisationRate: 0,
  safetyStock: 0,
  safetyRate: 0.2, // 確定需要の20%
  productionLeadMonths: 0,
  minBatchBottles: 0,
  takeBackMonths: 12,
  takeBackWarnDays: 60,
  forecastPublishedAt: null,
  discountMinCases: 5, // 1配送30本（5ケース）以上で10%引き（当面の運用）
  discountRate: 0.1,
  ttShippingFee: 1000,
  kuraShippingFeePerCase: 1200,
  freeShippingMinCases: 5,
  ttMaxCases: 5,
  ttPrefectures: ["大阪府"],
  ttLeadDays: 2,
  kuraLeadDays: 21,
  paymentLeadDays: 7,
  reminderDaysBefore: 2,
  paymentProvider: "manual",
  bankAccountText: "（サンプル）〇〇銀行 〇〇支店 普通 1234567 ティーティー（カ",
  invoiceRegNo: "T［　　　　　　　　　　　　　］",
  issuerName: "TT株式会社",
  issuerAddress: "",
};
/** デモモード・テスト用の仕込み計画の仮の前提（本番には使わない） */
export const DEMO_PRODUCTION_SETTINGS = { realisationRate: 0.5, safetyStock: 120, safetyRate: 0, productionLeadMonths: 3, minBatchBottles: 1000 } as const;
export const AGE_NOTICE = "20歳未満の者の飲酒は法律で禁止されています";
