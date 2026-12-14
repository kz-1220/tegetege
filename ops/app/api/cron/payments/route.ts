import { getStore } from "@/lib/store";
import { runPaymentJobs } from "@/lib/payments/service";
import { todayJST } from "@/lib/dates";
import { runTastingJobs } from "@/lib/tastings";

export const dynamic = "force-dynamic";

/** Vercel Cron（vercel.json）から毎日呼ばれる（振込リマインド・期限切れ・試飲フォロー）。Authorization: Bearer <CRON_SECRET> を検証 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) return new Response("unauthorized", { status: 401 });
  const result = await runPaymentJobs(getStore(), todayJST());
  // 試飲: 到着から7日・連絡のない申込にフォローのLINE
  const tasting = await runTastingJobs(getStore(), todayJST());
  return Response.json({ ok: true, ...result, ...tasting });
}
