import type { OrderStatus } from "./types";

export const TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  下書き: ["承認待ち", "キャンセル"],
  承認待ち: ["入金待ち", "要確認", "送料見積り待ち", "キャンセル"],
  送料見積り待ち: ["入金待ち", "要確認", "キャンセル"], // 後払いの店は confirmPostpay で出荷待ちへ
  要確認: ["入金待ち", "入金確認済", "キャンセル"],
  入金待ち: ["入金確認済", "期限切れ", "要確認", "キャンセル"],
  期限切れ: ["入金待ち", "入金確認済", "キャンセル"],
  入金確認済: ["出荷待ち", "発送済み", "キャンセル"],
  出荷待ち: ["発送済み", "キャンセル"],
  発送済み: ["納品済み"],
  納品済み: [],
  キャンセル: [],
};

export function canTransition(from: OrderStatus, to: OrderStatus): boolean {
  return TRANSITIONS[from].includes(to);
}
export function assertTransition(from: OrderStatus, to: OrderStatus): void {
  if (!canTransition(from, to)) throw new Error(`ステータスを「${from}」から「${to}」へは変更できません`);
}
