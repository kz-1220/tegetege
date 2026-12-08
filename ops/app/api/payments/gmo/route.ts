import { getStore } from "@/lib/store";
import { parseGmoNotification, verifyGmoRequest } from "@/lib/payments/gmo";
import { applyIncoming } from "@/lib/payments/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GMOあおぞらネット銀行 入金明細通知（スタブ。仕様は lib/payments/gmo.ts の TODO 参照） */
export async function POST(req: Request) {
  const body = await req.text();
  if (!verifyGmoRequest(body, req.headers)) return new Response("forbidden", { status: 403 });
  let json: unknown;
  try { json = JSON.parse(body); } catch { return new Response("bad request", { status: 400 }); }
  const results = await applyIncoming(getStore(), parseGmoNotification(json));
  return Response.json({ ok: true, count: results.length });
}
