import { createHmac, timingSafeEqual } from "node:crypto";
import type { IncomingPayment } from "./matching";

/**
 * GMOあおぞらネット銀行 入金明細通知（振込入金口座 = 顧客別バーチャル口座）のスタブ。
 *
 * TODO（本番接続前に要確認）: 公開APIドキュメント（https://api.gmo-aozora.com/ganb/developer/api-docs/）に
 * この環境から到達できなかったため、通知のペイロード項目名・署名方式は未確認。
 * 下記の型は想定であり、契約時に受け取る仕様書に合わせて parseGmoNotification と verifyGmoRequest を修正すること。
 * 通知が使えない場合は、振込入金口座APIの入金明細照会を cron でポーリングする実装に切り替える。
 */
export interface GmoDepositNotification {
  /** 想定: 入金明細ID（冪等キー） */
  itemKey: string;
  /** 想定: 振込入金口座番号（顧客別バーチャル口座） */
  virtualAccountNumber?: string;
  /** 想定: 入金日 YYYY-MM-DD */
  transactionDate: string;
  /** 想定: 入金額（円、文字列で来る可能性あり） */
  amount: string | number;
  /** 想定: 振込依頼人名（半角カナ） */
  remitterNameKana?: string;
}

/**
 * リクエスト検証。仕様未確認のため、以下の両方（設定されているもの）を満たすことを要求する:
 * - GMO_WEBHOOK_SECRET: 本文の HMAC-SHA256（hex）を X-Signature ヘッダーで送ってもらう想定
 * - GMO_ALLOWED_IPS: 送信元IPの許可リスト（カンマ区切り。Vercel では x-forwarded-for の先頭）
 * どちらも未設定なら拒否する。
 */
export function verifyGmoRequest(body: string, headers: Headers): boolean {
  const secret = process.env.GMO_WEBHOOK_SECRET;
  const ips = (process.env.GMO_ALLOWED_IPS ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  if (!secret && !ips.length) return false;
  if (ips.length) {
    const ip = (headers.get("x-forwarded-for") ?? "").split(",")[0].trim();
    if (!ips.includes(ip)) return false;
  }
  if (secret) {
    const sig = headers.get("x-signature") ?? "";
    const expect = createHmac("sha256", secret).update(body).digest("hex");
    if (sig.length !== expect.length || !timingSafeEqual(Buffer.from(sig), Buffer.from(expect))) return false;
  }
  return true;
}

export function parseGmoNotification(json: unknown): IncomingPayment[] {
  const list = (Array.isArray(json) ? json : (json as { items?: unknown[] })?.items ?? [json]) as GmoDepositNotification[];
  return list.map((n) => ({
    provider: "gmo_aozora" as const,
    externalId: n.itemKey,
    date: n.transactionDate,
    amount: Number(n.amount) || 0,
    payerName: n.remitterNameKana ?? "",
    virtualAccount: n.virtualAccountNumber ?? null,
  })).filter((p) => p.amount > 0);
}
