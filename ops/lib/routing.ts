import type { OrderItem, Route, Settings } from "./types";
import { totalCases } from "./pricing";
import { addDays, laterOf } from "./dates";

const PREF_RE = /^(東京都|北海道|(?:京都|大阪)府|.{2,3}県)/;
export function prefectureOf(address: string): string | null {
  const m = address.replace(/^〒?\s*\d{3}-?\d{4}\s*/, "").trim().match(PREF_RE);
  return m ? m[1] : null;
}

/** TT直送: ケース数が閾値未満 かつ 配送先が対象府県。それ以外は酒造直送。 */
export function decideRoute(items: OrderItem[], address: string, s: Settings): Route {
  const pref = prefectureOf(address);
  const small = totalCases(items, s) < s.ttMaxCases;
  return small && pref !== null && s.ttPrefectures.includes(pref) ? "TT" : "KURA";
}

export function estimateDate(route: Route, today: string, desired: string | null, s: Settings): string {
  const earliest = addDays(today, route === "TT" ? s.ttLeadDays : s.kuraLeadDays);
  return laterOf(desired, earliest);
}

/**
 * 前払い（振込）の期限計算。
 * お届け日 = max(希望日 or ルートの最短日, 今日 + paymentLeadDays)。振込期限 = お届け日 − paymentLeadDays。
 * adjusted=true のときは希望日が近すぎたため繰り下げたことをお客様に伝える。
 */
export function paymentSchedule(route: Route, today: string, desired: string | null, s: Settings) {
  const est = estimateDate(route, today, desired, s);
  const minDelivery = addDays(today, s.paymentLeadDays);
  const delivery = laterOf(est, minDelivery);
  const adjusted = !!desired && desired < minDelivery;
  return { delivery, deadline: addDays(delivery, -s.paymentLeadDays), adjusted };
}
