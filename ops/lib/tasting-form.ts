import { PREFECTURES, phoneOk } from "./registration";
import { SHOP_CATEGORIES } from "./types";

export interface TastingFormInput {
  shopName: string; category: string; contactName: string; phone: string; postalCode: string; prefecture: string; address: string; note: string;
  confirmBusiness: boolean; confirmAdult: boolean;
}
export interface TastingState { errors: string[]; done: boolean; input: TastingFormInput | null }

export function readTastingForm(f: FormData): TastingFormInput {
  const g = (k: string) => String(f.get(k) ?? "").trim();
  return {
    shopName: g("shopName"), category: g("category"), contactName: g("contactName"), phone: g("phone").normalize("NFKC"), postalCode: g("postalCode").normalize("NFKC"),
    prefecture: g("prefecture"), address: g("address"), note: g("note"), confirmBusiness: f.get("confirmBusiness") === "on", confirmAdult: f.get("confirmAdult") === "on",
  };
}
/** 試飲申込の検証（お客様のフォーム・管理画面で共通） */
export function validateTastingInput(i: TastingFormInput, requireConfirm = true): string[] {
  const e: string[] = [];
  if (!i.shopName) e.push("店名を入力してください");
  if (!SHOP_CATEGORIES.includes(i.category as never)) e.push("業態を選んでください");
  if (!i.contactName) e.push("ご担当者名を入力してください");
  // お客様のフォームでは必須。管理画面の手動登録では任意（ない場合はメモに書く）
  if (requireConfirm ? !phoneOk(i.phone) : i.phone.trim() !== "" && !phoneOk(i.phone)) e.push("電話番号の形式が正しくありません（数字とハイフン。ない場合は空欄にしてメモに書いてください）");
  if (!/^\d{3}-?\d{4}$/.test(i.postalCode)) e.push("郵便番号は7桁で入力してください");
  if (!PREFECTURES.includes(i.prefecture)) e.push("都道府県を選んでください");
  if (!i.address) e.push("住所（市区町村以降）を入力してください");
  if (requireConfirm && !i.confirmBusiness) e.push("飲食店・酒販店などの事業者であることの確認が必要です");
  if (requireConfirm && !i.confirmAdult) e.push("20歳以上であることの確認が必要です");
  return e;
}

