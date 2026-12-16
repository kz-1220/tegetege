"use client";
import { usePathname } from "next/navigation";

const ITEMS: { href: string; label: string; match: (p: string) => boolean }[] = [
  { href: "/admin", label: "注文一覧", match: (p) => p === "/admin" || (p.startsWith("/admin/orders/") && p !== "/admin/orders/new") },
  { href: "/admin/orders/new", label: "注文を入力", match: (p) => p === "/admin/orders/new" },
  { href: "/admin/schedule", label: "配送スケジュール", match: (p) => p.startsWith("/admin/schedule") },
  { href: "/admin/payments", label: "入金・消込", match: (p) => p.startsWith("/admin/payments") },
  { href: "/admin/customers", label: "取引先", match: (p) => p.startsWith("/admin/customers") },
  { href: "/admin/tastings", label: "試飲", match: (p) => p.startsWith("/admin/tastings") },
  { href: "/admin/inquiries", label: "お問い合わせ", match: (p) => p.startsWith("/admin/inquiries") },
  { href: "/admin/production", label: "仕込み計画", match: (p) => p.startsWith("/admin/production") },
  { href: "/admin/stock", label: "TT在庫", match: (p) => p.startsWith("/admin/stock") },
  { href: "/admin/summary", label: "月次集計・予測", match: (p) => p.startsWith("/admin/summary") },
  { href: "/admin/settings", label: "設定", match: (p) => p.startsWith("/admin/settings") },
  { href: "/admin/logs", label: "作業ログ", match: (p) => p.startsWith("/admin/logs") },
];

/** サイドメニュー（今いる画面の項目を強調） */
export function AdminNav({ demo, badges = {} }: { demo: boolean; badges?: Record<string, number> }) {
  const path = usePathname() ?? "";
  return (
    <nav>
      {ITEMS.map((i) => (
        <a key={i.href} href={i.href} className={i.match(path) ? "on" : undefined} aria-current={i.match(path) ? "page" : undefined}>{i.label}{badges[i.href] ? <span className="nav-badge" title="1週間すぎて進んでいない件数">{badges[i.href]}</span> : null}</a>
      ))}
      <a href="/kura">酒造ポータル</a>
      {demo && <a href="/dev/simulate">LINEシミュレーター</a>}
    </nav>
  );
}
