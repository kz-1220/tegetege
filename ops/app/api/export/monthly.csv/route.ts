import { getStore, isDemoMode } from "@/lib/store";
import { exportKeyOk, monthlyCsv } from "@/lib/export";

export const dynamic = "force-dynamic";

/** Googleスプレッドシートの IMPORTDATA 用 月次実績CSV */
export async function GET(req: Request) {
  const key = new URL(req.url).searchParams.get("key");
  const expected = process.env.EXPORT_KEY;
  // デモモードで EXPORT_KEY 未設定ならサンプルデータをキーなしで返す
  const allowed = exportKeyOk(key, expected) || (isDemoMode() && !expected);
  if (!allowed) return new Response("forbidden", { status: 403 });
  const csv = monthlyCsv(await getStore().listOrders());
  return new Response(csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Cache-Control": "no-store" } });
}
