import { createHmac } from "node:crypto";
import type { Customer, OrderItem, Shop } from "./types";
import type { Store } from "./store/types";
import { PREFECTURES, normalizeInvoiceNo, phoneOk, toKatakana } from "./registration";
import { syncLegacy } from "./shops";
import { validateListing } from "./shop-listing";
import { saveShopPhoto } from "./photos";

/** 管理画面から入力する店舗（空行は無視） */
export interface ShopRow {
  id: string; name: string; postalCode: string; prefecture: string; address: string; phone: string;
  isDelivery: boolean; listingConsent: boolean; remove: boolean;
  displayName: string; category: string; instagramUrl: string; mapUrl: string;
  /** 新しく選んだ写真（data URL）／写真を消す */
  photoData: string; photoRemove: boolean;
}
export interface AdminCustomerInput {
  companyName: string; companyKana: string; representative: string; contactName: string; contactPhone: string;
  contactEmail: string; billingEmail: string; invoiceRegNo: string; transferKana: string; monthlyVolume: string;
  note: string; shops: ShopRow[]; confirmed: boolean;
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const blankShop = (s: ShopRow) => !s.id && ![s.name, s.postalCode, s.address, s.phone].some((v) => v.trim());

/** 店舗行の検証（管理画面用。郵便番号・電話は入力があれば形式を確認） */
/** 住所の先頭に都道府県があれば分ける（都道府県欄が空なら補完、同じなら住所から除く） */
export function splitPrefecture(s: ShopRow): ShopRow {
  const addr = s.address.trim();
  const pref = PREFECTURES.find((p) => addr.startsWith(p));
  if (!pref || (s.prefecture && s.prefecture !== pref)) return s;
  return { ...s, prefecture: pref, address: addr.slice(pref.length).trim() };
}

export function validateShopRows(rows: ShopRow[]): { shops: ShopRow[]; errors: string[] } {
  const e: string[] = [];
  const shops = rows.filter((s) => !blankShop(s) && !s.remove).map(splitPrefecture);
  shops.forEach((s, n) => {
    const l = `店舗${n + 1}（${s.name.trim() || "店舗名なし"}）`;
    if (!s.name.trim()) e.push(`${l}: 店舗名を入力してください`);
    if (!PREFECTURES.includes(s.prefecture)) e.push(`${l}: 都道府県を選択してください（住所を「大阪府〜」から書けば自動で入ります）`);
    if (!s.address.trim()) e.push(`${l}: 住所を入力してください`);
    if (s.postalCode.trim() && !/^\d{3}-?\d{4}$/.test(s.postalCode.normalize("NFKC").trim())) e.push(`${l}: 郵便番号は7桁で入力してください`);
    if (s.phone.trim() && !phoneOk(s.phone)) e.push(`${l}: 電話番号の形式が正しくありません`);
    validateListing(s, l, e, { requireDisplay: false });
  });
  if (!shops.length) e.push("店舗（配送先）を1つ以上入力してください");
  else if (!shops.some((s) => s.isDelivery)) e.push("配送先として使う店舗を1つ以上選んでください");
  return { shops, errors: e };
}

export function toShops(rows: ShopRow[], existing: Shop[] = []): Shop[] {
  return rows.map((s) => {
    const old = existing.find((x) => x.id === s.id);
    const l = validateListing(s, "", [], { requireDisplay: false });
    return {
      id: old?.id ?? crypto.randomUUID(), name: s.name.trim(), postalCode: s.postalCode.normalize("NFKC").trim(), prefecture: s.prefecture,
      address: s.address.trim(), phone: s.phone.normalize("NFKC").trim(), isDelivery: s.isDelivery, listingConsent: s.listingConsent,
      listed: s.listingConsent && !!l.category ? old?.listed ?? false : false,
      ...l, photoUrl: s.photoRemove ? null : old?.photoUrl ?? null,
    };
  });
}

/** 新しく選ばれた写真を保存して photoUrl を差し替える（rows と shops は同じ並び） */
export async function attachPhotos(rows: ShopRow[], shops: Shop[]): Promise<Shop[]> {
  return Promise.all(shops.map(async (s, i) => (rows[i]?.photoData && !rows[i].photoRemove ? { ...s, photoUrl: await saveShopPhoto(s.id, rows[i].photoData) } : s)));
}

/**
 * 管理画面からの取引先登録（電話・対面で受けた申込など）。
 * 必須は会社名・振込名義・店舗（配送先）と、取引条件・事業者・20歳以上を確認済みであること。他は入力があれば形式を確認。
 * LINE は未連携（lineUserId = null）。連携コードをお客様にLINEで送ってもらうと紐づく。
 */
export function validateAdminCustomer(i: AdminCustomerInput): { ok: true; customer: Customer } | { ok: false; errors: string[] } {
  const e: string[] = [];
  if (!i.companyName.trim()) e.push("会社名を入力してください");
  const companyKana = toKatakana(i.companyKana), transferKana = toKatakana(i.transferKana);
  if (!transferKana) e.push("振込名義（カナ）を入力してください（入金の照合に使います）");
  if (i.contactPhone.trim() && !phoneOk(i.contactPhone)) e.push("担当者の電話番号の形式が正しくありません");
  for (const [v, l] of [[i.contactEmail, "担当者メール"], [i.billingEmail, "請求書送付先メール"]] as const) {
    if (v.trim() && !EMAIL.test(v.trim())) e.push(`${l}の形式が正しくありません`);
  }
  const invoiceRegNo = normalizeInvoiceNo(i.invoiceRegNo);
  if (invoiceRegNo && !/^T\d{13}$/.test(invoiceRegNo)) e.push("登録番号は「T＋13桁の数字」で入力してください");
  const mv = Number((i.monthlyVolume || "0").normalize("NFKC"));
  if (!Number.isInteger(mv) || mv < 0) e.push("月間取引予定数は0以上の整数（本）で入力してください");
  const { shops, errors } = validateShopRows(i.shops);
  e.push(...errors);
  if (!i.confirmed) e.push("取引条件への同意・事業者であること・20歳以上であることを確認したら、確認欄にチェックしてください");
  if (e.length) return { ok: false, errors: e };
  const contactEmail = i.contactEmail.trim();
  return {
    ok: true,
    customer: syncLegacy({
      id: crypto.randomUUID(), createdAt: new Date().toISOString(), lineUserId: null, storeName: i.companyName.trim(), companyKana, representative: i.representative.trim(),
      contactName: i.contactName.trim(), phone: i.contactPhone.normalize("NFKC").trim(), contactEmail,
      billingEmail: i.billingEmail.trim() || contactEmail, invoiceRegNo, kanaName: transferKana, monthlyVolume: mv,
      shops: toShops(shops), postalCode: "", address: "", isBusiness: true, isAdultConfirmed: true, approved: false,
      usualItems: [], virtualAccount: null, stripeCustomerId: null, termsAgreedAt: new Date().toISOString(),
      tastingEnabled: true, tastingOrderId: null, note: i.note.trim(),
    }),
  };
}

/** 取引先の会社情報の検証（管理画面の編集用）。新規登録と同じルール */
export function validateCompanyEdit(i: {
  storeName: string; companyKana: string; representative: string; contactName: string; phone: string; contactEmail: string;
  billingEmail: string; invoiceRegNo: string; kanaName: string; virtualAccount: string; monthlyVolume: string;
}): { ok: true; value: Pick<Customer, "storeName" | "companyKana" | "representative" | "contactName" | "phone" | "contactEmail" | "billingEmail" | "invoiceRegNo" | "kanaName" | "virtualAccount" | "monthlyVolume"> } | { ok: false; errors: string[] } {
  const e: string[] = [];
  if (!i.storeName.trim()) e.push("会社名を入力してください");
  const kanaName = toKatakana(i.kanaName);
  if (!kanaName) e.push("振込名義カナを入力してください（入金の照合に使います）");
  if (i.phone.trim() && !phoneOk(i.phone)) e.push("担当者電話の形式が正しくありません");
  for (const [v, l] of [[i.contactEmail, "担当者メール"], [i.billingEmail, "請求書送付先メール"]] as const) {
    if (v.trim() && !EMAIL.test(v.trim())) e.push(`${l}の形式が正しくありません`);
  }
  const invoiceRegNo = normalizeInvoiceNo(i.invoiceRegNo);
  if (invoiceRegNo && !/^T\d{13}$/.test(invoiceRegNo)) e.push("登録番号は「T＋13桁の数字」で入力してください");
  const va = i.virtualAccount.normalize("NFKC").trim();
  if (va && !/^\d{7}$/.test(va)) e.push("バーチャル口座番号は7桁の数字で入力してください");
  const mv = Number((i.monthlyVolume || "0").normalize("NFKC"));
  if (!Number.isInteger(mv) || mv < 0) e.push("月間取引予定数は0以上の整数（本）で入力してください");
  if (e.length) return { ok: false, errors: e };
  return { ok: true, value: {
    storeName: i.storeName.trim(), companyKana: toKatakana(i.companyKana), representative: i.representative.trim(), contactName: i.contactName.trim(),
    phone: i.phone.normalize("NFKC").trim(), contactEmail: i.contactEmail.trim(), billingEmail: i.billingEmail.trim() || i.contactEmail.trim(),
    invoiceRegNo, kanaName, virtualAccount: va || null, monthlyVolume: mv,
  } };
}

const linkSecret = () => process.env.LINE_CHANNEL_SECRET || process.env.INVOICE_SECRET || "demo-link-secret";
const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // 紛らわしい 0/O/1/I を除く
/** 取引先ごとのLINE連携コード（6文字、取引先IDから決まる） */
export function linkCode(customerId: string): string {
  const h = createHmac("sha256", linkSecret()).update("link:" + customerId).digest();
  return Array.from(h.subarray(0, 6), (b) => CODE_CHARS[b % CODE_CHARS.length]).join("");
}
/** 「連携 ABC123」形式のメッセージからコードを取り出す */
export function parseLinkMessage(text: string): string | null {
  const m = text.normalize("NFKC").trim().toUpperCase().match(/^連携\s*([A-Z0-9]{6})$/);
  return m ? m[1] : null;
}

/** LINEで連携コードが届いたら、未連携の取引先に LINE ユーザーを紐づける */
export async function linkLineUser(store: Store, lineUserId: string, code: string): Promise<Customer | null> {
  const target = (await store.listCustomers()).find((c) => !c.lineUserId && linkCode(c.id) === code);
  if (!target) return null;
  const linked = { ...target, lineUserId };
  await store.saveCustomer(linked);
  return linked;
}

export const readItems = (q720: number, q1800: number): OrderItem[] =>
  ([["720", q720], ["1800", q1800]] as const).filter(([, q]) => Number.isInteger(q) && q > 0).map(([product, quantity]) => ({ product, quantity }));
