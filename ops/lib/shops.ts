import type { Customer, Order, Shop } from "./types";

export const fullAddress = (s: Shop) => `${s.prefecture}${s.address}`;
export const deliveryShops = (c: Customer) => c.shops.filter((s) => s.isDelivery);

/** 注文の配送先店舗（未指定なら最初の配送先店舗） */
export function shipToShop(c: Customer, o: Pick<Order, "shopId"> | null): Shop | null {
  return c.shops.find((s) => s.id === o?.shopId) ?? deliveryShops(c)[0] ?? c.shops[0] ?? null;
}
export function shipToLabel(c: Customer, shop: Shop | null): string {
  if (!shop) return c.storeName;
  return shop.name && shop.name !== c.storeName ? `${c.storeName} ${shop.name}` : c.storeName;
}

/** 本文から店舗名を探す（「梅田店に6本」→「炭火焼 なにわ 梅田店」）。店舗名の各語（共通語は除く）と「店」を除いた形で照合 */
export function findShopInText(c: Customer, text: string): Shop | null {
  const norm = (n: string) => n.normalize("NFKC").replace(/\s/g, "");
  const t = norm(text);
  const shops = deliveryShops(c);
  const words = (n: string) => n.normalize("NFKC").split(/[\s　]+/).filter(Boolean);
  const common = new Set(words(shops[0]?.name ?? "").filter((w) => shops.every((s) => words(s.name).includes(w))));
  const keys = (s: Shop) => {
    const ws = words(s.name).filter((w) => !common.has(w));
    return [norm(s.name), ...ws, ...ws.map((w) => w.replace(/(本店|支店|店)$/, ""))].filter((k) => k.length >= 2);
  };
  const hits = shops.filter((s) => keys(s).some((k) => t.includes(k)));
  return hits.length === 1 ? hits[0] : null;
}

/** 旧データ互換: 代表店舗の値を storeName/address 等に反映 */
export function syncLegacy(c: Customer): Customer {
  const s = deliveryShops(c)[0] ?? c.shops[0];
  return s ? { ...c, address: fullAddress(s), postalCode: s.postalCode, phone: s.phone || c.phone } : c;
}

export function cityOf(address: string): string {
  const m = address.match(/^(.+?[市区町村])/);
  return m ? m[1] : "";
}
