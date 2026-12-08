import type { Customer, Order, PaymentProviderId, Settings } from "../types";
import { createBankTransferIntent, stripeConfigured } from "./stripe";

export interface PaymentSetup {
  bankText: string;
  /** 振込依頼人名の前に照合番号が必要か（専用口座なら不要） */
  needsRef: boolean;
  orderPatch?: Partial<Order>;
  customerPatch?: Partial<Customer>;
}

/** 入金方法の差し替え口。入金の取り込みは各プロバイダーの入口（管理画面・Webhook）から payments/service の applyIncoming へ流す */
export interface PaymentProvider {
  id: PaymentProviderId;
  label: string;
  /** 自動消込できるか */
  automatic: boolean;
  setup(order: Order, customer: Customer, s: Settings): Promise<PaymentSetup>;
}

const sharedAccount = (s: Settings): PaymentSetup => ({ bankText: s.bankAccountText, needsRef: true });

export const PROVIDERS: Record<PaymentProviderId, PaymentProvider> = {
  manual: { id: "manual", label: "手動（管理者が入金確認ボタン）", automatic: false, setup: async (_o, _c, s) => sharedAccount(s) },
  csv: { id: "csv", label: "CSV取込（入出金明細を自動照合）", automatic: true, setup: async (_o, _c, s) => sharedAccount(s) },
  gmo_aozora: {
    id: "gmo_aozora", label: "GMOあおぞらネット銀行（振込入金口座・入金通知）", automatic: true,
    // TODO: 顧客登録時に振込入金口座を API で発番して customer.virtualAccount に保存する
    setup: async (_o, c, s) => c.virtualAccount
      ? { bankText: `GMOあおぞらネット銀行 法人営業部 普通 ${c.virtualAccount}（お客様専用口座）`, needsRef: false }
      : sharedAccount(s),
  },
  stripe_bank_transfer: {
    id: "stripe_bank_transfer", label: "Stripe 銀行振込（顧客別口座・Webhook）", automatic: true,
    setup: async (o, c, s) => {
      if (!stripeConfigured()) return { ...sharedAccount(s), bankText: s.bankAccountText + "（Stripe未設定のため共通口座）" };
      const r = await createBankTransferIntent(o, c);
      return {
        bankText: r.bankText, needsRef: false,
        orderPatch: { stripePaymentIntentId: r.paymentIntentId },
        customerPatch: { stripeCustomerId: r.customerId, virtualAccount: c.virtualAccount ?? r.virtualAccount },
      };
    },
  },
};
export const providerOf = (s: Settings) => PROVIDERS[s.paymentProvider] ?? PROVIDERS.manual;
