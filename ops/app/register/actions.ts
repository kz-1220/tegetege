"use server";
import { getStore } from "@/lib/store";
import { readRegisterToken } from "@/lib/regtoken";
import { validateRegistration, type RegistrationInput, type ShopInput } from "@/lib/registration";
import { syncLegacy } from "@/lib/shops";
import { saveShopPhoto } from "@/lib/photos";
import { linkTastingCustomer } from "@/lib/tastings";
import { audit } from "@/lib/audit";
import { push } from "@/lib/line";
import { notifyAdmin } from "@/lib/orders";
import type { Customer } from "@/lib/types";

export interface RegisterState { errors: string[]; done: boolean; input: RegistrationInput | null }

function readForm(f: FormData): RegistrationInput {
  const g = (k: string) => String(f.get(k) ?? "");
  const n = Number(g("shopCount")) || 1;
  const shops: ShopInput[] = Array.from({ length: n }, (_, i) => ({
    name: g(`shop${i}.name`), postalCode: g(`shop${i}.postalCode`), prefecture: g(`shop${i}.prefecture`),
    address: g(`shop${i}.address`), phone: g(`shop${i}.phone`),
    isDelivery: f.get(`shop${i}.isDelivery`) === "on", listingConsent: f.get(`shop${i}.listingConsent`) === "on",
    displayName: g(`shop${i}.displayName`), category: g(`shop${i}.category`),
    instagramUrl: g(`shop${i}.instagramUrl`), mapUrl: g(`shop${i}.mapUrl`), photoData: g(`shop${i}.photoData`),
  }));
  return {
    companyName: g("companyName"), companyKana: g("companyKana"), representative: g("representative"),
    contactName: g("contactName"), contactPhone: g("contactPhone"), contactEmail: g("contactEmail"), billingEmail: g("billingEmail"),
    invoiceRegNo: g("invoiceRegNo"), transferKana: g("transferKana"), monthlyVolume: g("monthlyVolume"), shops,
    agreeTerms: f.get("agreeTerms") === "on", confirmBusiness: f.get("confirmBusiness") === "on", confirmAdult: f.get("confirmAdult") === "on",
  };
}

export async function registerAction(_prev: RegisterState, f: FormData): Promise<RegisterState> {
  const input = readForm(f);
  const lineUserId = readRegisterToken(String(f.get("token") ?? ""));
  if (!lineUserId) return { errors: ["登録リンクが無効です。LINEのトーク画面からもう一度開いてください。"], done: false, input };
  const v = validateRegistration(input);
  if (!v.ok) return { errors: v.errors, done: false, input };
  const store = getStore();
  const existing = await store.getCustomerByLine(lineUserId);
  if (existing?.approved) return { errors: ["すでにお取引登録済みです。"], done: false, input };
  const x = v.value;
  const now = new Date().toISOString();
  let shops: Customer["shops"];
  try {
    shops = await Promise.all(x.shops.map(async ({ photoData, ...sh }, i) => {
      const id = existing?.shops[i]?.id ?? crypto.randomUUID();
      return { ...sh, id, listed: false, photoUrl: photoData ? await saveShopPhoto(id, photoData) : existing?.shops[i]?.photoUrl ?? null };
    }));
  } catch (e) {
    return { errors: [e instanceof Error ? e.message : "写真を保存できませんでした"], done: false, input };
  }
  const c: Customer = syncLegacy({
    id: existing?.id ?? crypto.randomUUID(), lineUserId, storeName: x.companyName, companyKana: x.companyKana,
    representative: x.representative, contactName: x.contactName, phone: x.contactPhone, contactEmail: x.contactEmail,
    billingEmail: x.billingEmail, invoiceRegNo: x.invoiceRegNo, kanaName: x.transferKana, monthlyVolume: x.monthlyVolume,
    shops,
    postalCode: "", address: "", isBusiness: true, isAdultConfirmed: true, approved: false, usualItems: existing?.usualItems ?? [],
    virtualAccount: existing?.virtualAccount ?? null, stripeCustomerId: existing?.stripeCustomerId ?? null,
    termsAgreedAt: now, tastingEnabled: existing?.tastingEnabled ?? true, tastingOrderId: existing?.tastingOrderId ?? null,
    note: existing?.note ?? "", createdAt: existing?.createdAt ?? now,
  });
  await store.saveCustomer(c);
  await linkTastingCustomer(store, lineUserId, c.id);
  await audit(store, { actor: "お客様（LINE）", action: "取引登録の申請", summary: `${c.storeName}（店舗${c.shops.length}件）`, detail: { customerId: c.id } });
  await push(store, lineUserId, [{ type: "text", text: `${c.storeName} 様、お取引登録の申請を受け付けました（審査中）。承認しましたらこちらのLINEでお知らせします。` }]);
  await notifyAdmin(store, `取引登録の申請: ${c.storeName}（店舗${c.shops.length}件・月間予定${c.monthlyVolume}本）`);
  return { errors: [], done: true, input };
}
