import type { Shop } from "./types";
import { validateListing } from "./shop-listing";

export const PREFECTURES = ["北海道","青森県","岩手県","宮城県","秋田県","山形県","福島県","茨城県","栃木県","群馬県","埼玉県","千葉県","東京都","神奈川県","新潟県","富山県","石川県","福井県","山梨県","長野県","岐阜県","静岡県","愛知県","三重県","滋賀県","京都府","大阪府","兵庫県","奈良県","和歌山県","鳥取県","島根県","岡山県","広島県","山口県","徳島県","香川県","愛媛県","高知県","福岡県","佐賀県","長崎県","熊本県","大分県","宮崎県","鹿児島県","沖縄県"];

export interface ShopInput {
  name: string; postalCode: string; prefecture: string; address: string; phone: string;
  isDelivery: boolean; listingConsent: boolean;
  displayName: string; category: string; instagramUrl: string; mapUrl: string;
  /** ブラウザで縮小した写真（data URL）。任意 */
  photoData: string;
}
export interface RegistrationInput {
  companyName: string; companyKana: string; representative: string;
  contactName: string; contactPhone: string; contactEmail: string; billingEmail: string;
  invoiceRegNo: string; transferKana: string; monthlyVolume: string | number;
  shops: ShopInput[];
  agreeTerms: boolean; confirmBusiness: boolean; confirmAdult: boolean;
}
export interface RegistrationValue {
  companyName: string; companyKana: string; representative: string;
  contactName: string; contactPhone: string; contactEmail: string; billingEmail: string;
  invoiceRegNo: string; transferKana: string; monthlyVolume: number;
  shops: (Omit<Shop, "id" | "listed" | "photoUrl"> & { photoData: string })[];
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const toKatakana = (s: string) => s.normalize("NFKC").replace(/[ぁ-ゖ]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 0x60)).trim();
const KANA = /^[ァ-ヶー・ 　()（）]+$/;
export function normalizeInvoiceNo(s: string): string {
  return s.normalize("NFKC").replace(/[\s\-‐－]/g, "").toUpperCase();
}
export const phoneOk = (s: string) => /^[0-9\-]{10,13}$/.test(s.normalize("NFKC").replace(/[()（）\s]/g, ""));

/** 取引登録フォームの検証 */
export function validateRegistration(i: RegistrationInput): { ok: true; value: RegistrationValue } | { ok: false; errors: string[] } {
  const e: string[] = [];
  const req = (v: string, label: string) => { if (!v?.trim()) e.push(`${label}を入力してください`); };
  req(i.companyName, "会社名"); req(i.companyKana, "会社名カナ"); req(i.representative, "代表者名");
  req(i.contactName, "担当者名"); req(i.contactPhone, "担当者の電話"); req(i.contactEmail, "担当者メール");
  req(i.transferKana, "振込名義（カナ）");
  const companyKana = toKatakana(i.companyKana ?? ""), transferKana = toKatakana(i.transferKana ?? "");
  if (companyKana && !KANA.test(companyKana)) e.push("会社名カナはカタカナで入力してください");
  if (transferKana && !KANA.test(transferKana)) e.push("振込名義はカタカナで入力してください");
  if (i.contactPhone && !phoneOk(i.contactPhone)) e.push("担当者の電話番号の形式が正しくありません");
  if (i.contactEmail && !EMAIL.test(i.contactEmail.trim())) e.push("担当者メールの形式が正しくありません");
  const billingEmail = (i.billingEmail?.trim() || i.contactEmail?.trim() || "");
  if (billingEmail && !EMAIL.test(billingEmail)) e.push("請求書送付先メールの形式が正しくありません");
  const invoiceRegNo = i.invoiceRegNo ? normalizeInvoiceNo(i.invoiceRegNo) : "";
  if (invoiceRegNo && !/^T\d{13}$/.test(invoiceRegNo)) e.push("適格請求書発行事業者登録番号は「T＋13桁の数字」で入力してください");
  const mv = Number(String(i.monthlyVolume ?? "").normalize("NFKC"));
  if (!Number.isInteger(mv) || mv < 0) e.push("月間取引予定数は0以上の整数（本）で入力してください");
  const shops = (i.shops ?? []).filter((s) => Object.values(s).some((v) => typeof v === "string" && v.trim()));
  if (!shops.length) e.push("店舗を1つ以上登録してください");
  shops.forEach((s, n) => {
    const l = `店舗${n + 1}`;
    if (!s.name?.trim()) e.push(`${l}: 店舗名を入力してください`);
    if (!/^\d{3}-?\d{4}$/.test((s.postalCode ?? "").normalize("NFKC").trim())) e.push(`${l}: 郵便番号は7桁で入力してください`);
    if (!PREFECTURES.includes(s.prefecture)) e.push(`${l}: 都道府県を選択してください`);
    if (!s.address?.trim()) e.push(`${l}: 住所を入力してください`);
    if (!phoneOk(s.phone ?? "")) e.push(`${l}: 店舗電話の形式が正しくありません`);
    validateListing({ displayName: s.displayName ?? "", category: s.category ?? "", instagramUrl: s.instagramUrl ?? "", mapUrl: s.mapUrl ?? "" }, l, e, { requireDisplay: true });
  });
  if (shops.length && !shops.some((s) => s.isDelivery)) e.push("配送先として使う店舗を1つ以上選んでください");
  if (!i.agreeTerms) e.push("取引条件への同意が必要です");
  if (!i.confirmBusiness) e.push("飲食店等の事業者であることの確認が必要です");
  if (!i.confirmAdult) e.push("ご注文者が20歳以上であることの確認が必要です");
  if (e.length) return { ok: false, errors: e };
  return {
    ok: true,
    value: {
      companyName: i.companyName.trim(), companyKana, representative: i.representative.trim(),
      contactName: i.contactName.trim(), contactPhone: i.contactPhone.normalize("NFKC").trim(), contactEmail: i.contactEmail.trim(),
      billingEmail, invoiceRegNo, transferKana, monthlyVolume: mv,
      shops: shops.map((s) => ({
        name: s.name.trim(), postalCode: s.postalCode.normalize("NFKC").trim(), prefecture: s.prefecture,
        address: s.address.trim(), phone: s.phone.normalize("NFKC").trim(), isDelivery: !!s.isDelivery, listingConsent: !!s.listingConsent,
        ...validateListing({ displayName: s.displayName ?? "", category: s.category ?? "", instagramUrl: s.instagramUrl ?? "", mapUrl: s.mapUrl ?? "" }, "", [], { requireDisplay: false }),
        photoData: s.photoData ?? "",
      })),
    },
  };
}
