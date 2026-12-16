import type { webhook } from "@line/bot-sdk";
import { verifySignature } from "@/lib/line";
import { getStore } from "@/lib/store";
import { handleFollow, handlePostback, handleText } from "@/lib/orders";
import { recordCustomerMessage } from "@/lib/tastings";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const body = await req.text();
  if (!verifySignature(body, req.headers.get("x-line-signature"))) {
    // 原因の切り分け用（値は出さない）。Vercel のログに出る
    const secret = process.env.LINE_CHANNEL_SECRET ?? "";
    console.error("LINE webhook: invalid signature", { secretSet: !!secret, secretLength: secret.length, secretTrimmed: secret === secret.trim(), hasSignature: !!req.headers.get("x-line-signature") });
    return new Response("invalid signature", { status: 401 });
  }
  const { events } = JSON.parse(body) as webhook.CallbackRequest;
  const store = getStore();
  for (const ev of events) {
    const userId = ev.source && "userId" in ev.source ? ev.source.userId : undefined;
    if (!userId) continue;
    try {
      if (ev.type === "message") {
        // お客様からのメッセージを記録（試飲フォローの「連絡あり」判定・履歴用）
        await store.addOutbox({ id: crypto.randomUUID(), to: userId, kind: "incoming", text: ev.message.type === "text" ? ev.message.text : `[${ev.message.type}]`, createdAt: new Date().toISOString() });
        if (ev.message.type !== "text") await recordCustomerMessage(store, userId);
      }
      if (ev.type === "message" && ev.message.type === "text") {
        await handleText(store, userId, ev.message.text, ev.replyToken ?? null);
      } else if (ev.type === "postback") {
        await handlePostback(store, userId, ev.postback.data, ev.replyToken ?? null);
      } else if (ev.type === "follow") {
        await handleFollow(store, userId, ev.replyToken ?? null);
      }
    } catch (e) {
      console.error("webhook event failed", e);
    }
  }
  return Response.json({ ok: true });
}

/** 設定の確認用（鍵の値は出さず、入っているか・長さだけ） */
export function GET() {
  const secret = process.env.LINE_CHANNEL_SECRET ?? "";
  const token = process.env.LINE_CHANNEL_ACCESS_TOKEN ?? "";
  return Response.json({
    webhook: "TEGETEGE LINE webhook",
    channelSecret: secret ? { set: true, length: secret.length, looksRight: /^[0-9a-f]{32}$/.test(secret) } : { set: false },
    accessToken: token ? { set: true, length: token.length, hasSpaces: token !== token.trim() } : { set: false },
  });
}
