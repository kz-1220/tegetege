import type { messagingApi } from "@line/bot-sdk";
import type { Customer, Order, Settings } from "./types";
import { PRODUCTS, ROUTE_LABEL } from "./types";
import { needsShippingQuote, yen } from "./pricing";
import { formatJa, todayJST } from "./dates";
import { estimateDate } from "./routing";
import { AGE_NOTICE } from "./settings";
import { deliveryShops, fullAddress, shipToShop } from "./shops";

const INK = "#2A2622", YELLOW = "#F0B323", MUTED = "#7a7065";

const row = (l: string, r: string, bold = false): messagingApi.FlexBox => ({
  type: "box", layout: "horizontal", contents: [
    { type: "text", text: l, size: "sm", color: bold ? INK : MUTED, flex: 3, weight: bold ? "bold" : "regular", wrap: true },
    { type: "text", text: r, size: "sm", color: INK, align: "end", flex: 2, weight: bold ? "bold" : "regular" },
  ],
});

export function orderFlex(o: Order, c: Customer, s: Settings, adjusted = false, mode: "order" | "quote" = "order"): messagingApi.FlexMessage {
  const quotePending = o.kind === "通常" && (o.shippingQuote ?? null) === null && needsShippingQuote(o.items, s);
  const items = o.items.map((i) => {
    const per = s.bottlesPerCase[i.product], cs = Math.floor(i.quantity / per), rest = i.quantity % per;
    const cases = rest ? `${cs}ケース＋${rest}本` : `${cs}ケース`;
    return row(`${PRODUCTS[i.product]}\n${yen(s.priceByProduct[i.product])}（税抜）× ${i.quantity}本（${cases}）`, yen(i.quantity * s.priceByProduct[i.product]));
  });
  const postpay = !!c.postpayEnabled && o.kind === "通常";
  return {
    type: "flex",
    altText: mode === "quote" ? `送料のお見積り ${o.orderNo}：合計 ${yen(o.total)}（税込）。内容をご確認のうえ「承諾」を押してください` : `注文書 ${o.orderNo}（${AGE_NOTICE}）`,
    contents: {
      type: "bubble",
      header: {
        type: "box", layout: "vertical", backgroundColor: YELLOW, paddingAll: "16px", contents: [
          { type: "text", text: mode === "quote" ? "送料のお見積り" : "注文書", weight: "bold", size: "xl", color: INK },
          { type: "text", text: `${o.orderNo}　${c.storeName} 様`, size: "xs", color: INK, wrap: true },
        ],
      },
      body: {
        type: "box", layout: "vertical", spacing: "sm", contents: [
          ...items,
          { type: "separator", margin: "md" },
          row("小計（税抜）", yen(o.subtotal)),
          ...(o.discount ? [row(`割引（${Math.round(s.discountRate * 100)}%）`, "−" + yen(o.discount))] : []),
          row("送料（税抜）", quotePending ? "お見積り中" : o.shippingFee === 0 ? "無料" : yen(o.shippingFee)),
          row(`消費税（${Math.round(s.taxRate * 100)}%）`, yen(o.tax)),
          row(quotePending ? "商品代金合計（税込・送料別）" : "合計（税込）", yen(o.total), true),
          ...(quotePending ? [{ type: "text" as const, text: "送料は別途お見積りしてご連絡します（お見積りの金額を確認いただいてから確定）。", size: "xs" as const, color: "#c0392b", wrap: true }] : []),
          { type: "separator", margin: "md" },
          row("配送", ROUTE_LABEL[o.route]),
          ...(o.desiredDate ? [row("ご希望の着日", formatJa(o.desiredDate))] : []),
          row("お届け予定", formatJa(postpay ? estimateDate(o.route, todayJST(), o.desiredDate, s) : o.estimatedDate)),
          ...(postpay
            ? [row("お支払い", "後払い（月末締め・翌月末払い）"),
              { type: "text" as const, text: "月末に請求書をお送りします。ご入金を待たずに出荷の手配をします。", size: "xxs" as const, color: MUTED, wrap: true }]
            : [row("お支払い", "前払い（銀行振込）"), row("お振込期限", formatJa(o.paymentDeadline))]),
          ...(!postpay && adjusted ? [{ type: "text" as const, text: `※ご希望日はお振込確認の都合上、${formatJa(o.estimatedDate)}以降のお届けとなります。`, size: "xs" as const, color: "#c0392b", wrap: true }] : []),
          ...(!o.discount ? [{ type: "text" as const, text: `${s.discountMinCases}ケース以上で${Math.round(s.discountRate * 100)}%引き・${s.freeShippingMinCases}ケース以上で送料無料`, size: "xxs" as const, color: MUTED, wrap: true }] : []),
          { type: "text", text: "※卸価格は月60本以上かつ1配送30本以上が条件です。1配送30本以上は送料無料、30本未満の送料は実費（別途お見積り）です。", size: "xxs", color: MUTED, wrap: true },
          { type: "text", text: `お届け先: ${o.shipToAddress ? o.shipToAddress : (() => { const sh = shipToShop(c, o); return sh ? `${sh.name} ${fullAddress(sh)}` : c.address; })()}`, size: "xs", color: MUTED, wrap: true, margin: "md" },
          { type: "text", text: AGE_NOTICE, size: "xxs", color: MUTED, wrap: true, margin: "md" },
        ],
      },
      footer: {
        type: "box", layout: "horizontal", spacing: "md", contents: [
          { type: "button", style: "secondary", action: { type: "postback", label: "キャンセル", data: `action=cancel&order=${o.id}`, displayText: "キャンセル" } },
          ...(mode === "quote" ? [
            { type: "button" as const, style: "primary" as const, color: INK, action: { type: "postback" as const, label: "承諾", data: `action=accept_quote&order=${o.id}`, displayText: "承諾" } },
          ] : [
          { type: "button" as const, style: "secondary" as const, action: { type: "postback" as const, label: "修正", data: `action=fix&order=${o.id}`, displayText: "修正" } },
          { type: "button" as const, style: "primary" as const, color: INK, action: { type: "postback" as const, label: "確定", data: `action=approve&order=${o.id}`, displayText: "確定" } },
          ]),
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
