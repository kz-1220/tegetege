import Anthropic from "@anthropic-ai/sdk";
import type { Inquiry } from "./types";
import type { Store } from "./store/types";
import { mailer } from "./mail";
import { audit } from "./audit";
import { inquiryTo } from "./inquiries";
import { CLAUDE_MODEL } from "./parser";

/** 返信の署名（すべての返信の末尾に付ける） */
export const REPLY_SIGNATURE = `――――――――――――
TT株式会社 TEGETEGE
担当：上田
info@tegetege.co.jp
https://tegetege.co.jp`;

export const replySubject = (q: Inquiry) => `【TEGETEGE】お問い合わせありがとうございます（${q.category}）`;

/** 下書きに使ってよい事実（公式サイトに載せている内容だけ。卸価格は書かない） */
const FACTS = `・商品: TEGETEGE（とうもろこし焼酎）。原料はとうもろこし・米こうじ。25度・720ml。
・2027年4月発売予定。
・製造: 佐藤焼酎製造場株式会社（宮崎県延岡市、1905年創業）。販売: TT株式会社。
・おすすめの飲み方（名前はこの表記のまま使う）:
  TEGETEGEとうもろこし茶割り（TT） 焼酎1：コーン茶3／TEGETEGEレモンサワー 焼酎1：ソーダ3＋レモン／ソーダ割り 焼酎1：ソーダ3／TEGETEGEとうもろこし茶割り ホット（TTホット） 焼酎1：温かいコーン茶2。1杯は焼酎45mlが目安。
・飲めるお店は公式サイトの取扱店一覧（https://tegetege.co.jp/#where）で順次ご案内。
・飲食店・酒販店の方には卸価格・カタログ（PDF）をお送りする。
・20歳未満の方には酒類を販売しない。`;

const SYSTEM = `あなたは焼酎ブランド「TEGETEGE」を運営するTT株式会社の担当者として、公式サイトのお問い合わせへの返信メールの下書きを書きます。
ルール:
- 丁寧で簡潔な日本語のビジネスメール。宛名「（会社名）（お名前）様」から始め、お問い合わせへのお礼を述べる。
- 次の「事実」に書かれていることだけを使う。価格（卸価格を含む）・納期・在庫・条件など、事実にない約束や数字は書かない。必要なところは［　］の空欄にして、担当者が埋められるようにする。
- 卸・お取引のご相談には、卸価格・カタログ（PDF）をお送りする旨を伝える（金額は書かない）。
- 取材・メディア掲載のご依頼には、内容を確認して改めて連絡する旨を伝える。掲載料・広告費が必要な提案はお受けしていない。
- 署名は書かない（後で自動で付ける）。件名も書かない。本文だけを出力する。
事実:
${FACTS}`;

const greet = (q: Inquiry) => `${q.company ? `${q.company}\n` : ""}${q.name} 様\n\nこの度はTEGETEGEへお問い合わせいただき、誠にありがとうございます。\nTT株式会社の上田です。\n\n`;
const close = "\n\n今後ともTEGETEGEをどうぞよろしくお願いいたします。";

/** Claude が使えないときのひな形 */
export function templateReply(q: Inquiry): string {
  const body: Record<string, string> = {
    "卸・お取引のご相談": "お取り扱いのご検討をいただき、ありがとうございます。\n卸価格とカタログ（PDF）をお送りいたします。\n［ご案内の内容］",
    "取材・メディア掲載": "取材・掲載のご依頼をいただき、ありがとうございます。\n内容を確認のうえ、改めてご連絡いたします。\n［ご回答の内容］",
  };
  return greet(q) + (body[q.category] ?? "お問い合わせの件につきまして、ご回答いたします。\n［ご回答の内容］") + close;
}

/** 返信の下書きを作る（Claude。キーがない・失敗したらひな形） */
export async function draftReply(q: Inquiry): Promise<{ text: string; by: "claude" | "template" }> {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) return { text: templateReply(q), by: "template" };
  try {
    const res = await new Anthropic({ apiKey: key }).messages.create({
      model: CLAUDE_MODEL, max_tokens: 1500, system: SYSTEM,
      messages: [{ role: "user", content: `お問い合わせの種類: ${q.category}\nお名前: ${q.name}\n会社名・店名・媒体名: ${q.company || "（なし）"}\n\nお問い合わせ内容:\n${q.message}` }],
    });
    const text = res.content.filter((b) => b.type === "text").map((b) => (b as { text: string }).text).join("").trim();
    if (!text) throw new Error("空の応答");
    return { text, by: "claude" };
  } catch (e) {
    console.error("draftReply failed", e);
    return { text: templateReply(q), by: "template" };
  }
}

/** 送る本文（本文＋署名＋お問い合わせの引用） */
export function replyBody(q: Inquiry, body: string): string {
  const quoted = q.message.split("\n").map((l) => `> ${l}`).join("\n");
  return `${body.trim()}\n\n${REPLY_SIGNATURE}\n\n――― お問い合わせ内容（${q.createdAt.slice(0, 10)}）―――\n${quoted}`;
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

/** 返信を送る。info@ から送信し、info@ にも控え（BCC）を届ける。失敗したらエラー（送ったことにしない） */
export async function sendReply(store: Store, q: Inquiry, body: string, who: { actor: string; role: string }) {
  if (!body.trim()) throw new Error("返信の本文を入力してください");
  if (/［[^］]*］/.test(body)) throw new Error("本文に［　］の空欄が残っています。埋めるか消してから送ってください");
  if (q.repliedAt) throw new Error("このお問い合わせにはすでに返信しています");
  if (!process.env.RESEND_API_KEY) throw new Error("メール送信の設定（RESEND_API_KEY）がないため送れません");
  const text = replyBody(q, body);
  try {
    await mailer().send({
      from: process.env.REPLY_FROM || "TEGETEGE <info@tegetege.co.jp>", to: q.email, subject: replySubject(q), text, replyTo: inquiryTo(), bcc: inquiryTo(),
      html: `<div style="font-family:sans-serif;line-height:1.8;white-space:pre-wrap">${esc(text)}</div>`,
    });
  } catch (e) {
    const m = String(e);
    if (/403|domain|verify/i.test(m)) throw new Error("送れませんでした：送信元ドメイン（tegetege.co.jp）の認証が済んでいない可能性があります。Resend のドメイン認証を確認してください");
    throw new Error(`送れませんでした：${m.slice(0, 200)}`);
  }
  const at = new Date().toISOString();
  await store.saveInquiry({ ...q, status: "対応済み", replyText: body.trim(), repliedAt: at, replyDraft: "" });
  await store.addOutbox({ id: crypto.randomUUID(), to: q.email, kind: "mail", text: `${replySubject(q)}\n${text}`, createdAt: at });
  await audit(store, { ...who, action: "お問い合わせに返信", summary: `${q.name} 様（${q.email}）`, detail: { inquiryId: q.id, body: body.trim() } });
}
