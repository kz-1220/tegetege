import { createHmac, timingSafeEqual } from "node:crypto";

const secret = () => process.env.LINE_CHANNEL_SECRET || process.env.INVOICE_SECRET || "demo-register-secret";
/** LINEユーザーIDを埋め込んだ署名付きトークン（取引登録フォーム用） */
export function registerToken(lineUserId: string): string {
  const id = Buffer.from(lineUserId).toString("base64url");
  return `${id}.${createHmac("sha256", secret()).update("register:" + lineUserId).digest("base64url").slice(0, 32)}`;
}
export function readRegisterToken(token: string | undefined): string | null {
  if (!token) return null;
  const [id] = token.split(".");
  try {
    const user = Buffer.from(id, "base64url").toString();
    const expect = registerToken(user);
    return token.length === expect.length && timingSafeEqual(Buffer.from(token), Buffer.from(expect)) ? user : null;
  } catch { return null; }
}
/** LINEから開くURL。LIFF_ID があれば LIFF、なければWebフォーム */
export function registerUrl(lineUserId: string): string {
  const t = registerToken(lineUserId);
  if (process.env.LIFF_ID) return `https://liff.line.me/${process.env.LIFF_ID}?token=${t}`;
  return `${(process.env.APP_BASE_URL || "").replace(/\/$/, "")}/register?token=${t}`;
}

/** 試飲申込フォーム用（取引登録とは別の署名） */
export function tastingToken(lineUserId: string): string {
  const id = Buffer.from(lineUserId).toString("base64url");
  return `${id}.${createHmac("sha256", secret()).update("tasting:" + lineUserId).digest("base64url").slice(0, 32)}`;
}
export function readTastingToken(token: string | undefined): string | null {
  if (!token) return null;
  const [id] = token.split(".");
  try {
    const user = Buffer.from(id, "base64url").toString();
    const expect = tastingToken(user);
    return token.length === expect.length && timingSafeEqual(Buffer.from(token), Buffer.from(expect)) ? user : null;
  } catch { return null; }
}
export const tastingUrl = (lineUserId: string) => `${(process.env.APP_BASE_URL || "").replace(/\/$/, "")}/tasting?token=${tastingToken(lineUserId)}`;
