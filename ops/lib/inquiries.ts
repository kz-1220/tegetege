import { createHash } from "node:crypto";
import type { Inquiry } from "./types";
import { INQUIRY_CATEGORIES } from "./types";
import type { Store } from "./store/types";
import { sendMail } from "./mail";
import { audit } from "./audit";

/** お問い合わせの送り先（Vercel の INQUIRY_TO で変更可） */
export const inquiryTo = () => process.env.INQUIRY_TO || "info@tegetege.co.jp";
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export interface InquiryInput {
  category: string; name: string; company: string; email: string; phone: string; message: string;
  agree: boolean; website: string; elapsedMs: number; ip: string; userAgent: string;
}

/** 営業・勧誘でよく使われる言い回し。2つ以上当てはまれば「営業・迷惑」に振り分ける（メールは送らない） */
const SALES_WORDS = [
  /SEO|MEO|リスティング|広告運用/i, /集客/, /業務効率/, /資金調達|融資/, /補助金|助成金/, /ホームページ制作|Web\s?制作|サイト制作|LP制作/i,
  /営業代行|テレアポ/, /人材(紹介|派遣)|採用支援/, /無料(診断|相談会|トライアル)/, /ご提案(させて|をさせて|のご連絡)/, /弊社(サービス|では.*支援)/,
  /(お問い合わせ|問い合わせ)フォーム(より|から)(失礼|ご連絡)/, /突然のご連絡/, /代表者?様へ/, /DX|AI(導入|活用)/, /コスト削減/, /キャッシュレス|決済端末/,
];
export function salesScore(text: string) { return SALES_WORDS.filter((r) => r.test(text)).length; }
/** 有償記事・広告掲載の提案（1つでも当てはまればお断り） */
const PAID_MEDIA = /記事広告|タイアップ|掲載(料|費|プラン|枠)|有料(掲載|記事)|PR記事|広告掲載|掲載(の|を)?(ご案内|ご提案)|特集.*(費用|料金)|(費用|料金).*掲載/;

/** 入力の検証（エラーはお客様に見せる文言） */
export function validateInquiry(i: InquiryInput): string[] {
  const e: string[] = [];
  if (!INQUIRY_CATEGORIES.includes(i.category as never)) e.push("お問い合わせの種類を選んでください");
  if (!i.name.trim()) e.push("お名前を入力してください");
  if (!EMAIL.test(i.email.trim())) e.push("メールアドレスを正しく入力してください");
  if (i.phone.trim() && !/^[0-9０-９\-－() +]{10,16}$/.test(i.phone.trim())) e.push("電話番号の形式が正しくありません");
  if (i.message.trim().length < 5) e.push("お問い合わせ内容を入力してください");
  if (i.message.length > 4000) e.push("お問い合わせ内容は4,000文字以内でお願いします");
  if (!i.agree) e.push("プライバシーポリシーへの同意が必要です");
  return e;
}

/** 迷惑・営業の判定（空文字なら通常のお問い合わせ） */
export function spamReason(i: InquiryInput, recentFromSameIp: number): string {
  if (i.website.trim()) return "自動送信（隠し項目に入力あり）";
  if (i.elapsedMs > 0 && i.elapsedMs < 4000) return "自動送信（入力が速すぎる）";
  if (recentFromSameIp >= 3) return "短時間に同じ送信元から複数回";
  const text = `${i.company} ${i.name} ${i.message}`;
  if (!/[ぁ-んァ-ヶ一-龠]/.test(i.message)) return "日本語の本文がない";
  if ((i.message.match(/https?:\/\//g) ?? []).length >= 2) return "URLが多い";
  if (PAID_MEDIA.test(text)) return "有償記事・広告掲載の提案";
  if (salesScore(text) >= 2) return "営業・勧誘の可能性";
  return "";
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

/** お問い合わせを受け付ける。迷惑・営業は保存だけしてメールしない。お客様には常に「受け付けました」と返す */
export async function receiveInquiry(store: Store, i: InquiryInput): Promise<{ ok: true } | { ok: false; errors: string[] }> {
  const errors = validateInquiry(i);
  if (errors.length && !i.website.trim()) return { ok: false, errors };
  const ipHash = createHash("sha256").update(`inq:${i.ip}`).digest("hex").slice(0, 16);
  const hourAgo = new Date(Date.now() - 3600_000).toISOString();
  const recent = (await store.listInquiries(200)).filter((x) => x.ipHash === ipHash && x.createdAt > hourAgo).length;
  const reason = spamReason(i, recent);
  const q: Inquiry = {
    id: crypto.randomUUID(), createdAt: new Date().toISOString(), category: i.category, name: i.name.trim().slice(0, 100),
    company: i.company.trim().slice(0, 100), email: i.email.trim().slice(0, 200), phone: i.phone.trim().slice(0, 20), message: i.message.trim().slice(0, 4000),
    status: reason ? "営業・迷惑" : "新規", spamReason: reason, ipHash, userAgent: i.userAgent.slice(0, 200), mailed: false, adminNote: "",
  };
  if (!reason) {
    const body = `種類: ${q.category}\nお名前: ${q.name}\n会社名・店名: ${q.company || "—"}\nメール: ${q.email}\n電話: ${q.phone || "—"}\n\n${q.message}\n\n— 公式サイトのお問い合わせフォームより（このメールに返信するとお客様に届きます）`;
    await sendMail(store, {
      to: inquiryTo(), subject: `【お問い合わせ】${q.category}｜${q.company ? `${q.company} ` : ""}${q.name} 様`, text: body, replyTo: q.email,
      html: `<pre style="font-family:sans-serif;white-space:pre-wrap">${esc(body)}</pre>`,
    });
    q.mailed = !!process.env.RESEND_API_KEY;
  }
  await store.saveInquiry(q);
  await audit(store, { actor: "お客様（公式サイト）", action: "お問い合わせ", summary: `${q.category}｜${q.name}${reason ? `（${reason}のため通知なし）` : ""}`, detail: { inquiryId: q.id } });
  return { ok: true };
}
