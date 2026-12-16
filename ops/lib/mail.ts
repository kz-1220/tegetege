import type { Store } from "./store/types";

export interface Mail { to: string; subject: string; html: string; text: string; replyTo?: string; bcc?: string; from?: string }
export interface Mailer { send(m: Mail): Promise<void> }

/** Resend（RESEND_API_KEY）。https://resend.com/docs/api-reference/emails/send-email */
class ResendMailer implements Mailer {
  async send(m: Mail) {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: m.from || process.env.MAIL_FROM || "TEGETEGE <onboarding@resend.dev>", to: [m.to], subject: m.subject, html: m.html, text: m.text, ...(m.replyTo ? { reply_to: m.replyTo } : {}), ...(m.bcc ? { bcc: [m.bcc] } : {}) }),
    });
    if (!res.ok) throw new Error(`Resend ${res.status}: ${await res.text()}`);
  }
}
class ConsoleMailer implements Mailer {
  async send(m: Mail) { console.log(`[mail] to=${m.to} subject=${m.subject}\n${m.text}`); }
}
export const mailer = (): Mailer => (process.env.RESEND_API_KEY ? new ResendMailer() : new ConsoleMailer());

/** 送信（送信ログにも残す）。失敗しても注文処理は止めない */
export async function sendMail(store: Store, m: Mail) {
  try {
    await mailer().send(m);
    await store.addOutbox({ id: crypto.randomUUID(), to: m.to, kind: "mail", text: `${m.subject}\n${m.text}`, createdAt: new Date().toISOString() });
  } catch (e) {
    console.error("mail failed", e);
    await store.addOutbox({ id: crypto.randomUUID(), to: "admin", kind: "admin", text: `メールの送信に失敗しました（${m.to}・${m.subject}）: ${e}`, createdAt: new Date().toISOString() });
  }
}
