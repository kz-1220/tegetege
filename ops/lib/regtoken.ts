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

/** 取引先マイページ（注文履歴・注文）用。LINEで送るリンクに付ける。30日有効 */
const MY_DAYS = 30;
export function myToken(lineUserId: string, issued = Date.now()): string {
  const id = Buffer.from(lineUserId).toString("base64url");
  const ts = Math.floor(issued / 1000).toString(36);
  return `${id}.${ts}.${createHmac("sha256", secret()).update(`my:${lineUserId}:${ts}`).digest("base64url").slice(0, 32)}`;
}
export function readMyToken(token: string | undefined): string | null {
  if (!token) return null;
  const [id, ts] = token.split(".");
  try {
    const user = Buffer.from(id, "base64url").toString();
    const issued = parseInt(ts, 36) * 1000;
    if (!Number.isFinite(issued) || Date.now() - issued > MY_DAYS * 86400000) return null;
    const expect = myToken(user, issued);
    return token.length === expect.length && timingSafeEqual(Buffer.from(token), Buffer.from(expect)) ? user : null;
  } catch { return null; }
}
export const myUrl = (lineUserId: string) => `${(process.env.APP_BASE_URL || "").replace(/\/$/, "")}/my?token=${myToken(lineUserId)}`;
