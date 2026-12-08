import { messagingApi, validateSignature } from "@line/bot-sdk";
import type { Store } from "./store/types";

export type LineMessage = messagingApi.Message;
export const lineConfigured = () => !!(process.env.LINE_CHANNEL_ACCESS_TOKEN && process.env.LINE_CHANNEL_SECRET);

let client: messagingApi.MessagingApiClient | null = null;
function api() {
  if (!client) client = new messagingApi.MessagingApiClient({ channelAccessToken: process.env.LINE_CHANNEL_ACCESS_TOKEN! });
  return client;
}

export function verifySignature(body: string, signature: string | null): boolean {
  const secret = process.env.LINE_CHANNEL_SECRET;
  if (!secret || !signature) return false;
  return validateSignature(body, secret, signature);
}

function textOf(m: LineMessage): string {
  if (m.type === "text") return m.text;
  if (m.type === "flex") return m.altText;
  return `[${m.type}]`;
}

async function log(store: Store, to: string, kind: "reply" | "push", messages: LineMessage[]) {
  for (const m of messages) {
    await store.addOutbox({
      id: crypto.randomUUID(), to, kind, text: textOf(m), flex: m.type === "flex" ? m.contents : undefined,
      createdAt: new Date().toISOString(),
    });
  }
}

/** LINE未設定（デモ）や送信先がサンプル顧客の場合は送信せず送信ログにだけ残す */
export async function reply(store: Store, to: string, replyToken: string | null, messages: LineMessage[]) {
  await log(store, to, "reply", messages);
  if (lineConfigured() && replyToken && !to.startsWith("U-sample") && !to.startsWith("U-demo")) {
    await api().replyMessage({ replyToken, messages });
  }
}
export async function push(store: Store, to: string | null, messages: LineMessage[]) {
  if (!to) return;
  await log(store, to, "push", messages);
  if (lineConfigured() && !to.startsWith("U-sample") && !to.startsWith("U-demo")) {
    try { await api().pushMessage({ to, messages }); } catch (e) { console.error("LINE push failed", e); }
  }
}
