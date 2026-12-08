import type { Customer } from "./types";
import { cityOf } from "./shops";

export interface PublicStore { name: string; prefecture: string; city: string; address?: string }

/** 公開してよい店舗のみ: 取引承認済み × 本人の掲載同意 × 管理者が掲載中。担当者・電話・メールは出さない */
export function publicStores(customers: Customer[], showAddress: boolean): PublicStore[] {
  return customers.filter((c) => c.approved).flatMap((c) => c.shops
    .filter((s) => s.listingConsent && s.listed)
    .map((s) => ({
      name: s.name.replace(/（サンプル）/, ""), prefecture: s.prefecture, city: cityOf(s.address),
      ...(showAddress ? { address: `${s.prefecture}${s.address}` } : {}),
    })));
}
