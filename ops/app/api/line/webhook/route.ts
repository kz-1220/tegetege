import type { webhook } from "@line/bot-sdk";
import { verifySignature } from "@/lib/line";
import { getStore } from "@/lib/store";
import { handlePostback, handleText } from "@/lib/orders";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const body = await req.text();
  if (!verifySignature(body, req.headers.get("x-line-signature"))) {
    return new Response("invalid signature", { status: 401 });
  }
  const { events } = JSON.parse(body) as webhook.CallbackRequest;
  const store = getStore();
  for (const ev of events) {
    const userId = ev.source && "userId" in ev.source ? ev.source.userId : undefined;
    if (!userId) continue;
    try {
      if (ev.type === "message" && ev.message.type === "text") {
        await handleText(store, userId, ev.message.text, ev.replyToken ?? null);
      } else if (ev.type === "postback") {
        await handlePostback(store, userId, ev.postback.data, ev.replyToken ?? null);
      } else if (ev.type === "follow") {
        await handleText(store, userId, "こんにちは", ev.replyToken ?? null);
      }
    } catch (e) {
      console.error("webhook event failed", e);
    }
  }
  return Response.json({ ok: true });
}

export function GET() {
  return new Response("TEGETEGE LINE webhook");
}
