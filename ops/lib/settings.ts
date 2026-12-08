import type { Settings } from "./types";
/** 初期値はすべてサンプル。管理画面の設定で変更する。 */
export const DEFAULT_SETTINGS: Settings = {
  salesEnabled: false,
  priceByProduct: { "720": 1650, "1800": 3300 },
  bottlesPerCase: { "720": 6, "1800": 6 },
  ttShippingFee: 1100,
  kuraShippingFeePerCase: 1320,
  freeShippingThreshold: 33000,
  ttMaxCases: 5,
  ttPrefectures: ["大阪府"],
  ttLeadDays: 2,
  kuraLeadDays: 21,
};
export const AGE_NOTICE = "20歳未満の者の飲酒は法律で禁止されています";
