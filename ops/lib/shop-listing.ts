import type { Shop } from "./types";
import { SHOP_CATEGORIES } from "./types";

/** 掲載項目の初期値（旧データ・新規行用） */
export const LISTING_DEFAULTS = { displayName: "", category: "", photoUrl: null as string | null, instagramUrl: "", mapUrl: "" };

/** Instagram の URL（instagram.com のみ）。不正なら null、空なら "" */
export function normalizeInstagram(raw: string): string | null {
  const s = raw.normalize("NFKC").trim();
  if (!s) return "";
  try {
    const u = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`);
    if (!/^(www\.)?instagram\.com$/i.test(u.hostname) || u.pathname.length < 2) return null;
    return `https://www.instagram.com${u.pathname}`;
  } catch { return null; }
}
/** Google マップの URL（google のマップ・短縮URLのみ）。不正なら null、空なら "" */
export function normalizeMapUrl(raw: string): string | null {
  const s = raw.normalize("NFKC").trim();
  if (!s) return "";
  try {
    const u = new URL(s);
    const ok = u.protocol === "https:" && (
      /^maps\.app\.goo\.gl$/i.test(u.hostname) || /^goo\.gl$/i.test(u.hostname) && u.pathname.startsWith("/maps") ||
      /^(www\.|maps\.)?google\.(com|co\.jp)$/i.test(u.hostname) && (u.hostname.startsWith("maps.") || u.pathname.startsWith("/maps")));
    return ok ? u.toString() : null;
  } catch { return null; }
}
export const shopDisplayName = (s: Pick<Shop, "displayName" | "name">) => (s.displayName || s.name).replace(/（サンプル）/, "");
/** 地図リンク（指定がなければ住所で検索） */
export const mapLink = (s: Pick<Shop, "mapUrl" | "prefecture" | "address">) =>
  s.mapUrl || `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(s.prefecture + s.address)}`;

/** 掲載項目の検証（errors に追記）。値は正規化して返す */
export function validateListing(i: { displayName: string; category: string; instagramUrl: string; mapUrl: string },
  label: string, errors: string[], opts: { requireDisplay: boolean }) {
  const displayName = i.displayName.trim();
  if (opts.requireDisplay && !displayName) errors.push(`${label}: 店名（表示用）を入力してください`);
  if (opts.requireDisplay && !SHOP_CATEGORIES.includes(i.category as never)) errors.push(`${label}: 業態を選んでください`);
  else if (i.category && !SHOP_CATEGORIES.includes(i.category as never)) errors.push(`${label}: 業態を選び直してください`);
  const instagramUrl = normalizeInstagram(i.instagramUrl);
  if (instagramUrl === null) errors.push(`${label}: Instagram は instagram.com のURLを入力してください（例: https://www.instagram.com/お店のID/）`);
  const mapUrl = normalizeMapUrl(i.mapUrl);
  if (mapUrl === null) errors.push(`${label}: Googleマップの共有URLを入力してください（空欄なら住所から自動で作ります）`);
  return {
    displayName, category: SHOP_CATEGORIES.includes(i.category as never) ? i.category : "",
    instagramUrl: instagramUrl ?? "", mapUrl: mapUrl ?? "",
  };
}
