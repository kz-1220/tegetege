import Stripe from "stripe";
import type { Customer, Order } from "../types";

export const stripeConfigured = () => !!process.env.STRIPE_SECRET_KEY;
let client: Stripe | null = null;
export function stripe(): Stripe {
  if (!client) client = new Stripe(process.env.STRIPE_SECRET_KEY!);
  return client;
}

/**
 * Stripe 銀行振込（jp_bank_transfer）。顧客ごとに専用の振込先口座が割り当てられる。
 * 入金されると payment_intent.succeeded（一部のみなら payment_intent.partially_funded）が届く。
 */
export async function createBankTransferIntent(order: Order, customer: Customer) {
  const s = stripe();
  let customerId = customer.stripeCustomerId;
  if (!customerId) {
    const c = await s.customers.create({ name: customer.storeName, phone: customer.phone, metadata: { ops_customer_id: customer.id } });
    customerId = c.id;
  }
  const pi = await s.paymentIntents.create({
    amount: order.total,
    currency: "jpy",
    customer: customerId,
    payment_method_types: ["customer_balance"],
    payment_method_data: { type: "customer_balance" },
    payment_method_options: { customer_balance: { funding_type: "bank_transfer", bank_transfer: { type: "jp_bank_transfer" } } },
    confirm: true,
    metadata: { order_id: order.id, order_no: order.orderNo },
  });
  const z = pi.next_action?.display_bank_transfer_instructions?.financial_addresses?.find((f) => f.type === "zengin")?.zengin;
  const bankText = z
    ? `${z.bank_name} ${z.branch_name} ${z.account_type === "futsu" ? "普通" : z.account_type ?? ""} ${z.account_number} ${z.account_holder_name}（お客様専用口座）`
    : "Stripeの振込先情報を取得できませんでした。管理者にお問い合わせください。";
  return { paymentIntentId: pi.id, customerId, bankText, virtualAccount: z?.account_number ?? null };
}

/** Webhook 署名を検証してイベントを返す */
export function verifyStripeEvent(body: string, signature: string | null): Stripe.Event {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret || !signature) throw new Error("STRIPE_WEBHOOK_SECRET または署名がありません");
  return stripe().webhooks.constructEvent(body, signature, secret);
}
