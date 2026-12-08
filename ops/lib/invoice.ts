import { createHmac, timingSafeEqual } from "node:crypto";

const secret = () => process.env.INVOICE_SECRET || process.env.CRON_SECRET || process.env.LINE_CHANNEL_SECRET || "demo-invoice-secret";
export function invoiceToken(orderId: string): string {
  return createHmac("sha256", secret()).update("invoice:" + orderId).digest("hex").slice(0, 24);
}
export function checkInvoiceToken(orderId: string, t: string | undefined): boolean {
  if (!t) return false;
  const e = invoiceToken(orderId);
  return t.length === e.length && timingSafeEqual(Buffer.from(t), Buffer.from(e));
}
export function invoiceUrl(orderId: string): string {
  const base = (process.env.APP_BASE_URL || "").replace(/\/$/, "");
  return `${base}/invoice/${orderId}?t=${invoiceToken(orderId)}`;
}
