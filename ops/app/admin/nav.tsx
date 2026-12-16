"use client";
import { usePathname } from "next/navigation";

type Item = { href: string; label: string; match: (p: string) => boolean };
type Group = { title: string; note?: string; items: Item[]; kura?: boolean };

/** サイドメニュー。「酒造と共有」は酒造のアカウントでも見える。ほかは管理者だけ */
const GROUPS: Group[] = [
  { title: "注文・取引", items: [
    { href: "/admin", label: "注文", match: (p) => p === "/admin" || p.startsWith("/admin/orders") },
    { href: "/admin/schedule", label: "配送スケジュール", match: (p) => p.startsWith("/admin/schedule") },
    { href: "/admin/payments", label: "入金・消込", match: (p) => p.startsWith("/admin/payments") },
    { href: "/admin/customers", label: "取引先", match: (p) => p.startsWith("/admin/customers") },
    { href: "/admin/tastings", label: "試飲", match: (p) => p.startsWith("/admin/tastings") },
    { href: "/admin/inquiries", label: "お問い合わせ", match: (p) => p.startsWith("/admin/inquiries") },
  ] },
  { title: "酒造と共有", note: "酒造も見られます", kura: true, items: [
    { href: "/admin/production", label: "仕込み計画", match: (p) => p.startsWith("/admin/production") },
    { href: "/admin/stock", label: "在庫", match: (p) => p.startsWith("/admin/stock") },
    { href: "/admin/shipping", label: "出荷指示", match: (p) => p.startsWith("/admin/shipping") },
  ] },
  { title: "分析・管理", items: [
    { href: "/admin/summary", label: "集計・グラフ", match: (p) => p.startsWith("/admin/summary") },
    { href: "/admin/settings", label: "設定", match: (p) => p.startsWith("/admin/settings") },
    { href: "/admin/logs", label: "作業ログ", match: (p) => p.startsWith("/admin/logs") },
  ] },
];

/** サイドメニュー（今いる画面の項目を強調） */
export function AdminNav({ demo, role, badges = {} }: { demo: boolean; role: "admin" | "kura"; badges?: Record<string, number> }) {
  const path = usePathname() ?? "";
  const groups = GROUPS.filter((g) => role === "admin" || g.kura);
  return (
    <nav>
      {groups.map((g) => (
        <div key={g.title} className="nav-group">
          {role === "admin" && <div className="nav-title">{g.title}{g.note && <small>{g.note}</small>}</div>}
          {g.items.map((i) => (
            <a key={i.href} href={i.href} className={i.match(path) ? "on" : undefined} aria-current={i.match(path) ? "page" : undefined}>
              {i.label}{badges[i.href] ? <span className="nav-badge">{badges[i.href]}</span> : null}
            </a>
          ))}
        </div>
      ))}
      {demo && role === "admin" && <div className="nav-group"><div className="nav-title">開発用</div><a href="/dev/simulate">LINEシミュレーター</a></div>}
    </nav>
  );
}
