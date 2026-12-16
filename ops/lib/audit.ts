import type { Store } from "./store/types";

/** 作業ログを残す。ログの失敗で本来の操作は止めない */
export async function audit(store: Store, e: { actor: string; role?: string; action: string; summary: string; detail?: unknown }) {
  try {
    await store.addAudit({ id: crypto.randomUUID(), at: new Date().toISOString(), role: e.role ?? "", ...e });
  } catch (err) { console.error("audit failed", err); }
}

/** フォームの入力内容をログ用に（大きい値・パスワードは除く） */
export function formDetail(f: FormData): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of f.entries()) {
    if (k.startsWith("$ACTION") || /password|photoData|^csv$|^file$/i.test(k) || typeof v !== "string") continue;
    out[k] = v.length > 300 ? v.slice(0, 300) + "…" : v;
  }
  return out;
}
