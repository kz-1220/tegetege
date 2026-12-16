import { requireRole } from "@/lib/auth";
import { redirect } from "next/navigation";
import { getStore } from "@/lib/store";
import { formatJa } from "@/lib/dates";
import { PREFECTURES } from "@/lib/registration";
import { Sample, ErrorBox } from "../../ui";
import { AutoSubmitSelect } from "../../auto-submit";

type Sort = "name" | "created" | "orders" | "last" | "volume";
const SORTS: Record<Sort, string> = { created: "登録日", name: "会社名", orders: "注文数", last: "最終注文", volume: "月間予定" };

/** 取引先一覧（表）。絞り込み・並べ替え。1社の詳細・編集は /admin/customers/[id] */
export default async function Customers({ searchParams }: {
  searchParams: Promise<{ error?: string; edit?: string; created?: string; q?: string; st?: string; line?: string; pref?: string; sort?: string; dir?: string }>;
}) {
  await requireRole("admin"); // 管理者だけの画面（酒造のアカウントは「酒造と共有」の画面へ）
  const sp = await searchParams;
  if (sp.edit) redirect(`/admin/customers/${sp.edit}?edit=1`);
  if (sp.created) redirect(`/admin/customers/${sp.created}?created=1`);
  const store = getStore();
  const [customers, orders] = await Promise.all([store.listCustomers(), store.listOrders()]);
  const sort = (sp.sort as Sort) in SORTS ? (sp.sort as Sort) : "created";
  const dir = sp.dir === "asc" ? 1 : sp.dir === "desc" ? -1 : sort === "name" ? 1 : -1;
  const stats = new Map(customers.map((c) => {
    const mine = orders.filter((o) => o.customerId === c.id && o.kind !== "試飲");
    return [c.id, { orders: mine.length, last: mine.map((o) => o.createdAt).sort().at(-1) ?? "" }];
  }));
  const kw = (sp.q ?? "").trim().normalize("NFKC").toLowerCase();
  const rows = customers
    .filter((c) => !sp.st || (sp.st === "pending" ? !c.approved : c.approved))
    .filter((c) => !sp.line || (sp.line === "yes" ? !!c.lineUserId : !c.lineUserId))
    .filter((c) => !sp.pref || c.shops.some((s) => s.prefecture === sp.pref))
    .filter((c) => !kw || [c.storeName, c.companyKana, c.contactName, c.phone, c.contactEmail, c.kanaName, ...c.shops.map((s) => `${s.name} ${s.displayName} ${s.address}`)]
      .join(" ").normalize("NFKC").toLowerCase().includes(kw))
    .sort((a, b) => {
      const A = stats.get(a.id)!, B = stats.get(b.id)!;
      const v = sort === "name" ? a.companyKana.localeCompare(b.companyKana, "ja") || a.storeName.localeCompare(b.storeName, "ja")
        : sort === "orders" ? A.orders - B.orders : sort === "last" ? A.last.localeCompare(B.last)
        : sort === "volume" ? a.monthlyVolume - b.monthlyVolume : a.createdAt.localeCompare(b.createdAt);
      return v * dir;
    });
  const pending = customers.filter((c) => !c.approved).length;
  const qs = (patch: Record<string, string | undefined>) => {
    const u = new URLSearchParams();
    for (const [k, v] of Object.entries({ q: sp.q, st: sp.st, line: sp.line, pref: sp.pref, sort, dir: sp.dir, ...patch })) if (v) u.set(k, v);
    return `/admin/customers?${u}`;
  };
  const Th = ({ k, label, num }: { k: Sort; label: string; num?: boolean }) => (
    <th className={num ? "num" : undefined}><a href={qs({ sort: k, dir: sort === k ? (dir === 1 ? "desc" : "asc") : undefined })} style={{ color: "inherit" }}>{label}{sort === k ? (dir === 1 ? " ▲" : " ▼") : ""}</a></th>
  );
  const prefs = PREFECTURES.filter((p) => customers.some((c) => c.shops.some((s) => s.prefecture === p)));
  return (
    <>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
        <h1>取引先</h1>
        <span><a className="btn" href="/admin/customers/new">＋ 取引先を登録</a> <a className="btn secondary" href="/admin/orders/new">＋ 注文を入力</a></span>
      </div>
      <ErrorBox error={sp.error} />
      {pending > 0 && <div className="notice">審査中の取引登録が {pending} 件あります。<a href={qs({ st: "pending" })}>審査中だけを見る</a></div>}
      <form className="card filters-form" method="get">
        <input name="q" defaultValue={sp.q} placeholder="会社名・店舗名・担当者・電話・メールで検索" style={{ width: 300 }} />
        <AutoSubmitSelect name="st" defaultValue={sp.st ?? ""}><option value="">状態: すべて</option><option value="pending">審査中</option><option value="active">取引中</option></AutoSubmitSelect>
        <AutoSubmitSelect name="line" defaultValue={sp.line ?? ""}><option value="">LINE: すべて</option><option value="yes">つながっている</option><option value="no">つながっていない</option></AutoSubmitSelect>
        <AutoSubmitSelect name="pref" defaultValue={sp.pref ?? ""}><option value="">都道府県: すべて</option>{prefs.map((p) => <option key={p}>{p}</option>)}</AutoSubmitSelect>
        <input type="hidden" name="sort" value={sort} />{sp.dir && <input type="hidden" name="dir" value={sp.dir} />}
        <button className="secondary">検索</button>
        {(sp.q || sp.st || sp.line || sp.pref) && <a className="small" href="/admin/customers">条件をクリア</a>}
        <span className="small muted" style={{ marginLeft: "auto" }}>{rows.length}件 / 全{customers.length}件</span>
      </form>
      <div className="table-wrap"><table className="rows-link">
        <thead><tr>
          <Th k="name" label="会社名" /><th>状態</th><th>LINE</th><th>店舗</th><th>担当者</th>
          <Th k="volume" label="月間予定" num /><Th k="orders" label="注文数" num /><Th k="last" label="最終注文" /><Th k="created" label="登録日" />
        </tr></thead>
        <tbody>{rows.map((c) => {
          const st = stats.get(c.id)!;
          const href = `/admin/customers/${c.id}`;
          return (
            <tr key={c.id}>
              <td><a href={href}><b>{c.storeName}</b></a> <Sample on={c.sample} /><div className="small muted">{c.companyKana}</div></td>
              <td>{c.approved ? <span className="badge b-入金確認済">取引中</span> : <span className="badge b-承認待ち">審査中</span>}</td>
              <td className="small">{c.lineUserId ? "○" : <span style={{ color: "var(--red)" }}>未連携</span>}</td>
              <td className="small">{c.shops.length}店舗<div className="muted">{[...new Set(c.shops.map((s) => s.prefecture))].join("・")}</div></td>
              <td className="small">{c.contactName || "—"}<div className="muted">{c.phone}</div></td>
              <td className="num">{c.monthlyVolume}本</td>
              <td className="num">{st.orders}</td>
              <td className="small">{st.last ? formatJa(st.last.slice(0, 10)) : "—"}</td>
              <td className="small">{formatJa(c.createdAt.slice(0, 10))}</td>
            </tr>
          );
        })}{!rows.length && <tr><td colSpan={9} className="muted">条件に合う取引先はありません</td></tr>}</tbody>
      </table></div>
      <p className="small muted">会社名を押すと、詳細（店舗・公式サイト掲載・LINEの連携・編集・注文の一覧）を開きます。列の見出しを押すと並べ替えます。</p>
    </>
  );
}
