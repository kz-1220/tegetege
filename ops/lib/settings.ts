import type { Settings } from "./types";
/** 価格は税抜。1,800ml単価・送料・振込先はサンプル（管理画面の設定で変更） */
export const DEFAULT_SETTINGS: Settings = {
  salesEnabled: false,
  priceByProduct: { "720": 1980, "1800": 3960 },
  bottlesPerCase: { "720": 6, "1800": 6 },
  taxRate: 0.1,
  discountMinCases: 2,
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
  paymentProvider: "csv",
  bankAccountText: "（サンプル）〇〇銀行 〇〇支店 普通 1234567 ティーティー（カ",
  invoiceRegNo: "T［　　　　　　　　　　　　　］",
  issuerName: "TT株式会社",
  issuerAddress: "",
};
export const AGE_NOTICE = "20歳未満の者の飲酒は法律で禁止されています";
