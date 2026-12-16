import { getStore } from "@/lib/store";
import { receiveInquiry } from "@/lib/inquiries";

export const dynamic = "force-dynamic";
const ALLOWED = ["https://tegetege.co.jp", "https://www.tegetege.co.jp"];
const cors = (origin: string | null) => ({
  "Access-Control-Allow-Origin": origin && (ALLOWED.includes(origin) || origin.startsWith("http://localhost") || origin.startsWith("http://127.0.0.1")) ? origin : ALLOWED[0],
  "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Allow-Headers": "Content-Type", Vary: "Origin",
});

export function OPTIONS(req: Request) { return new Response(null, { status: 204, headers: cors(req.headers.get("origin")) }); }

/** 公式サイト（tegetege.co.jp/contact）のお問い合わせフォームの送信先 */
export async function POST(req: Request) {
  const h = cors(req.headers.get("origin"));
  let b: Record<string, unknown> = {};
  try { b = await req.json(); } catch { return Response.json({ ok: false, errors: ["送信内容を読み取れませんでした"] }, { status: 400, headers: h }); }
  const s = (k: string) => String(b[k] ?? "");
  const r = await receiveInquiry(getStore(), {
    category: s("category"), name: s("name"), company: s("company"), email: s("email"), phone: s("phone"), message: s("message"),
    agree: b.agree === true || b.agree === "on", website: s("website"), elapsedMs: Number(b.elapsedMs) || 0,
    ip: (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim(), userAgent: req.headers.get("user-agent") ?? "",
  });
  return Response.json(r, { status: r.ok ? 200 : 400, headers: h });
}
