import type { messagingApi } from "@line/bot-sdk";
import type { Customer, Order, Settings } from "./types";
import { PRODUCTS, ROUTE_LABEL } from "./types";
import { yen } from "./pricing";
import { formatJa } from "./dates";
import { AGE_NOTICE } from "./settings";
import { deliveryShops, fullAddress, shipToShop } from "./shops";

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
          { type: "text", text: `お届け先: ${(() => { const sh = shipToShop(c, o); return sh ? `${sh.name} ${fullAddress(sh)}` : c.address; })()}`, size: "xs", color: MUTED, wrap: true, margin: "md" },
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

export function registrationLinkFlex(message: string, url: string, tasting?: string | null): messagingApi.FlexMessage {
  return {
    type: "flex",
    altText: "お取引登録のお願い",
    contents: {
      type: "bubble",
      body: {
        type: "box", layout: "vertical", spacing: "sm", contents: [
          { type: "text", text: "お取引登録", weight: "bold", size: "lg", color: INK },
          { type: "text", text: message, size: "sm", color: INK, wrap: true },
          { type: "text", text: "会社情報・店舗（複数可）・振込名義・請求書送付先メールをご入力ください。審査後にLINEでお知らせします。", size: "xs", color: MUTED, wrap: true, margin: "md" },
        ],
      },
      footer: {
        type: "box", layout: "vertical", spacing: "sm", contents: [
          { type: "button", style: "primary", color: INK, action: { type: "uri", label: "登録フォームを開く", uri: url } },
          ...(tasting ? [{ type: "button" as const, style: "secondary" as const, action: { type: "uri" as const, label: "まずは試飲を申し込む", uri: tasting } }] : []),
        ],
      },
    },
  };
}

export function shopSelectFlex(o: Order, c: Customer): messagingApi.FlexMessage {
  return {
    type: "flex",
    altText: "お届け先の店舗を選んでください",
    contents: {
      type: "bubble",
      body: {
        type: "box", layout: "vertical", spacing: "sm", contents: [
          { type: "text", text: "お届け先の店舗", weight: "bold", size: "lg", color: INK },
          { type: "text", text: `ご注文（${o.items.map((i) => `${PRODUCTS[i.product]}×${i.quantity}本`).join("、")}）のお届け先を選んでください。`, size: "sm", color: INK, wrap: true },
        ],
      },
      footer: {
        type: "box", layout: "vertical", spacing: "sm", contents: deliveryShops(c).map((sh) => ({
          type: "button" as const, style: "secondary" as const,
          action: { type: "postback" as const, label: sh.name.slice(0, 20), data: `action=shop&order=${o.id}&shop=${sh.id}`, displayText: `${sh.name}へ` },
        })),
      },
    },
  };
}

/** 試飲の申込フォームへのリンク */
export function tastingLinkFlex(url: string): messagingApi.FlexMessage {
  return {
    type: "flex",
    altText: "試飲のお申し込み",
    contents: {
      type: "bubble",
      body: {
        type: "box", layout: "vertical", spacing: "sm", contents: [
          { type: "text", text: "試飲のお申し込み", weight: "bold", size: "lg", color: INK },
          { type: "text", text: "飲食店・酒販店などの事業者様に、試飲用のTEGETEGE（720ml）を無料でお送りします（1店舗1回まで）。下のボタンから店舗情報をご入力ください。", size: "sm", color: INK, wrap: true },
          { type: "text", text: "内容を確認のうえ発送します。20歳未満の者の飲酒は法律で禁止されています。", size: "xs", color: MUTED, wrap: true, margin: "md" },
        ],
      },
      footer: {
        type: "box", layout: "vertical", contents: [
          { type: "button", style: "primary", color: INK, action: { type: "uri", label: "試飲を申し込む", uri: url } },
        ],
      },
    },
  };
}

/** 取引先マイページ（注文履歴・注文）へのリンク */
export function myPageFlex(title: string, message: string, url: string, button = "マイページを開く"): messagingApi.FlexMessage {
  return {
    type: "flex",
    altText: title,
    contents: {
      type: "bubble",
      body: {
        type: "box", layout: "vertical", spacing: "sm", contents: [
          { type: "text", text: title, weight: "bold", size: "lg", color: INK },
          { type: "text", text: message, size: "sm", color: INK, wrap: true },
          { type: "text", text: "このリンクは30日間有効です。期限が切れたらメニューからもう一度開いてください。", size: "xs", color: MUTED, wrap: true, margin: "md" },
        ],
      },
      footer: { type: "box", layout: "vertical", contents: [{ type: "button", style: "primary", color: INK, action: { type: "uri", label: button, uri: url } }] },
    },
  };
}
