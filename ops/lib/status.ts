import type { OrderStatus } from "./types";

export const TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  下書き: ["承認待ち", "キャンセル"],
  承認待ち: ["確定", "要確認", "出荷待ち", "キャンセル"],
  確定: ["出荷待ち", "要確認", "発送済み", "キャンセル"],
  要確認: ["確定", "出荷待ち", "キャンセル"],
  出荷待ち: ["発送済み", "要確認", "キャンセル"],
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
