import type { messagingApi } from "@line/bot-sdk";
import type { Customer, Order, Settings } from "./types";
import { PRODUCTS, ROUTE_LABEL } from "./types";
import { yen } from "./pricing";
import { formatJa } from "./dates";
import { AGE_NOTICE } from "./settings";

const INK = "#2A2622", YELLOW = "#F0B323", MUTED = "#7a7065";

const row = (l: string, r: string, bold = false): messagingApi.FlexBox => ({
  type: "box", layout: "horizontal", contents: [
    { type: "text", text: l, size: "sm", color: bold ? INK : MUTED, flex: 3, weight: bold ? "bold" : "regular", wrap: true },
    { type: "text", text: r, size: "sm", color: INK, align: "end", flex: 2, weight: bold ? "bold" : "regular" },
  ],
});

export function orderFlex(o: Order, c: Customer, s: Settings, adjusted = false): messagingApi.FlexMessage {
  const items = o.items.map((i) =>
    row(`${PRODUCTS[i.product]}\n${yen(s.priceByProduct[i.product])}（税抜）× ${i.quantity}本`, yen(i.quantity * s.priceByProduct[i.product])));
  return {
    type: "flex",
    altText: `注文書 ${o.orderNo}（${AGE_NOTICE}）`,
    contents: {
      type: "bubble",
      header: {
        type: "box", layout: "vertical", backgroundColor: YELLOW, paddingAll: "16px", contents: [
          { type: "text", text: "注文書", weight: "bold", size: "xl", color: INK },
          { type: "text", text: `${o.orderNo}　${c.storeName} 様`, size: "xs", color: INK, wrap: true },
        ],
      },
      body: {
        type: "box", layout: "vertical", spacing: "sm", contents: [
          ...items,
          { type: "separator", margin: "md" },
          row("小計（税抜）", yen(o.subtotal)),
          ...(o.discount ? [row(`割引（${Math.round(s.discountRate * 100)}%）`, "−" + yen(o.discount))] : []),
          row("送料（税抜）", o.shippingFee === 0 ? "無料" : yen(o.shippingFee)),
          row(`消費税（${Math.round(s.taxRate * 100)}%）`, yen(o.tax)),
          row("合計（税込）", yen(o.total), true),
          { type: "separator", margin: "md" },
          row("配送", ROUTE_LABEL[o.route]),
          row("お届け予定", formatJa(o.estimatedDate)),
          row("お支払い", "前払い（銀行振込）"),
          row("お振込期限", formatJa(o.paymentDeadline)),
          ...(adjusted ? [{ type: "text" as const, text: `※ご希望日はお振込確認の都合上、${formatJa(o.estimatedDate)}以降のお届けとなります。`, size: "xs" as const, color: "#c0392b", wrap: true }] : []),
          ...(!o.discount ? [{ type: "text" as const, text: `${s.discountMinCases}ケース以上で${Math.round(s.discountRate * 100)}%引き・${s.freeShippingMinCases}ケース以上で送料無料`, size: "xxs" as const, color: MUTED, wrap: true }] : []),
          { type: "text", text: `お届け先: ${c.address}`, size: "xs", color: MUTED, wrap: true, margin: "md" },
          { type: "text", text: AGE_NOTICE, size: "xxs", color: MUTED, wrap: true, margin: "md" },
        ],
      },
      footer: {
        type: "box", layout: "horizontal", spacing: "md", contents: [
          { type: "button", style: "secondary", action: { type: "postback", label: "修正", data: `action=fix&order=${o.id}`, displayText: "修正" } },
          { type: "button", style: "primary", color: INK, action: { type: "postback", label: "承認", data: `action=approve&order=${o.id}`, displayText: "承認" } },
        ],
      },
    },
  };
}

export function registrationConfirmFlex(c: Customer): messagingApi.FlexMessage {
  return {
    type: "flex",
    altText: "お取引登録の確認",
    contents: {
      type: "bubble",
      body: {
        type: "box", layout: "vertical", spacing: "sm", contents: [
          { type: "text", text: "お取引登録の確認", weight: "bold", size: "lg", color: INK },
          row("店名", c.storeName), row("振込名義カナ", c.kanaName || "（未入力）"), row("ご担当", c.contactName), row("電話", c.phone),
          { type: "text", text: `住所: ${c.address}`, size: "sm", color: INK, wrap: true },
          { type: "text", text: "下のボタンを押すと、①飲食店等の事業者としてのお取引であること、②ご注文者が20歳以上であることを確認したものとします。", size: "xs", color: MUTED, wrap: true, margin: "md" },
        ],
      },
      footer: {
        type: "box", layout: "vertical", contents: [
          { type: "button", style: "primary", color: INK, action: { type: "postback", label: "事業者・20歳以上を確認して申請", data: "action=register_confirm", displayText: "確認して申請します" } },
        ],
      },
    },
  };
}
