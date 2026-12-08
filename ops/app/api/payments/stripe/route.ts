import type Stripe from "stripe";
import { getStore } from "@/lib/store";
import { stripeConfigured, verifyStripeEvent } from "@/lib/payments/stripe";
import { applyIncoming } from "@/lib/payments/service";
import { markPaid, notifyAdmin } from "@/lib/orders";
import { todayJST } from "@/lib/dates";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Stripe Webhook（銀行振込）。
 * - payment_intent.succeeded: 請求額が全額入金 → 入金確認済
 * - payment_intent.partially_funded: 一部入金 → 入金を要確認キューへ
 */
export async function POST(req: Request) {
  if (!stripeConfigured()) return new Response("stripe not configured", { status: 503 });
  const body = await req.text();
  let event: Stripe.Event;
  try { event = verifyStripeEvent(body, req.headers.get("stripe-signature")); } catch { return new Response("invalid signature", { status: 400 }); }
  const store = getStore();
  const pi = event.data.object as Stripe.PaymentIntent;
  const orderId = pi.metadata?.order_id;
  const order = orderId ? await store.getOrder(orderId) : null;
  if (event.type === "payment_intent.succeeded" && order) {
    if (!order.paidAt) await markPaid(store, order.id, pi.amount_received, `Stripe ${pi.id}`);
  } else if (event.type === "payment_intent.partially_funded") {
    const funded = pi.amount - (pi.next_action?.display_bank_transfer_instructions?.amount_remaining ?? pi.amount);
    await applyIncoming(store, [{
      provider: "stripe_bank_transfer", externalId: event.id, date: todayJST(), amount: funded,
      payerName: `Stripe ${order?.orderNo ?? pi.id}（一部入金）`, virtualAccount: null,
    }]);
    await notifyAdmin(store, `Stripe: ${order?.orderNo ?? pi.id} に一部入金がありました`);
  }
  return Response.json({ received: true });
}
