import type { Customer } from "./types";
import { cityOf } from "./shops";
import { mapLink, shopDisplayName } from "./shop-listing";

/** LP「飲めるお店」に出す項目だけ（担当者・電話・メール・会社名は出さない） */
export interface PublicStore {
  name: string; category: string; prefecture: string; city: string; address: string;
  photoUrl: string | null; instagramUrl: string | null; mapUrl: string;
}

/** 公開してよい店舗のみ: 取引承認済み × お店の掲載同意 × 管理者が「公式サイトに載せる」 */
export function publicStores(customers: Customer[]): PublicStore[] {
  return customers.filter((c) => c.approved).flatMap((c) => c.shops
    .filter((s) => s.listingConsent && s.listed)
    .map((s) => ({
      name: shopDisplayName(s), category: s.category, prefecture: s.prefecture, city: cityOf(s.address), address: s.address,
      photoUrl: s.photoUrl && !s.photoUrl.startsWith("data:") ? s.photoUrl : null,
      instagramUrl: s.instagramUrl || null, mapUrl: mapLink(s),
    })));
}
