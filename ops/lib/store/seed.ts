import type { Customer, Order, OrderItem, Route, OrderStatus, ShippingInstruction } from "../types";
import { DEFAULT_SETTINGS, DEMO_PRODUCTION_SETTINGS } from "../settings";
import { LISTING_DEFAULTS } from "../shop-listing";
import { addDays, addMonths, todayJST } from "../dates";
import { computePricing } from "../pricing";
import { prefectureOf } from "../routing";
import { PAID_STATUSES } from "../types";
import type { MemoryData } from "./memory";

/** デモ用サンプルデータ（すべて架空。画面上は「サンプル」と表示） */
export function seedData(today = todayJST()): MemoryData {
  const s = { ...DEFAULT_SETTINGS, ...DEMO_PRODUCTION_SETTINGS, forecastPublishedAt: addDays(today, -8) + "T18:00:00+09:00" };
  const created = addDays(today, -40) + "T09:00:00+09:00";
  const cust = (id: string, storeName: string, kanaName: string, contactName: string, phone: string, postalCode: string, address: string,
    usual: OrderItem[], approved = true, virtualAccount: string | null = null, monthlyVolume = 24, listed = false): Customer => {
    const pref = prefectureOf(address) ?? "";
    return {
      id, lineUserId: `U-sample-${id}`, storeName: `${storeName}（サンプル）`, kanaName, contactName, phone, postalCode, address,
      isBusiness: true, isAdultConfirmed: true, approved, usualItems: usual, virtualAccount, stripeCustomerId: null,
      companyKana: kanaName, representative: contactName, contactEmail: `${id}@example.com`, billingEmail: `${id}@example.com`,
      invoiceRegNo: "", monthlyVolume, termsAgreedAt: created, tastingEnabled: true, tastingOrderId: approved ? "done" : null,
      shops: [{ id: `${id}-s1`, name: storeName, postalCode, prefecture: pref, address: address.slice(pref.length), phone,
        isDelivery: true, listingConsent: listed, listed, ...LISTING_DEFAULTS, displayName: storeName, category: /バル/.test(storeName) ? "バル" : "居酒屋" }],
      note: "", sample: true, createdAt: created,
    };
  };
  const customers: Customer[] = [
    cust("c1", "居酒屋 てげてげ亭", "テゲテゲテイ", "山田 太郎", "06-6000-0001", "530-0001", "大阪府大阪市北区梅田1-1-1", [{ product: "720", quantity: 6 }], true, null, 24, true),
    cust("c2", "炭火焼 なにわ", "スミビヤキナニワ", "佐藤 花子", "06-6000-0002", "542-0076", "大阪府大阪市中央区難波2-2-2", [{ product: "720", quantity: 12 }]),
    cust("c3", "割烹 堺すじ", "カツポウサカイスジ", "鈴木 一郎", "072-000-0003", "590-0014", "大阪府堺市堺区田出井町3-3", [{ product: "1800", quantity: 6 }], true, null, 12),
    cust("c4", "京の酒場 ゆるり", "キヨウノサカバユルリ", "高橋 次郎", "075-000-0004", "600-8216", "京都府京都市下京区東塩小路町4-4", [{ product: "720", quantity: 6 }]),
    cust("c5", "日本酒バル 恵比寿", "ニホンシユバルエビス", "田中 美咲", "03-0000-0005", "150-0013", "東京都渋谷区恵比寿5-5-5", [{ product: "720", quantity: 12 }], true, "3001005", 900),
    cust("c6", "鉄板 たこ八", "テツパンタコハチ", "伊藤 健", "06-6000-0006", "556-0011", "大阪府大阪市浪速区難波中6-6", [{ product: "720", quantity: 6 }], false),
  ];
  // 複数店舗の例: 炭火焼 なにわ（難波店・梅田店）
  const c2 = customers.find((c) => c.id === "c2")!;
  c2.storeName = "株式会社なにわ炭火（サンプル）";
  c2.monthlyVolume = 240;
  c2.shops = [
    { ...c2.shops[0], name: "炭火焼 なにわ 難波店", displayName: "炭火焼 なにわ 難波店", listingConsent: true, listed: true, instagramUrl: "https://www.instagram.com/example/" },
    { id: "c2-s2", name: "炭火焼 なにわ 梅田店", postalCode: "530-0012", prefecture: "大阪府", address: "大阪市北区芝田2-2-2",
      phone: "06-6000-0022", isDelivery: true, listingConsent: true, listed: false, ...LISTING_DEFAULTS, displayName: "炭火焼 なにわ 梅田店", category: "居酒屋" },
  ];
  customers.find((c) => c.id === "c6")!.tastingEnabled = true;

  const orders: Order[] = [];
  const instructions: ShippingInstruction[] = [];
  let seq = 0;
  const mk = (customerId: string, items: OrderItem[], route: Route, status: OrderStatus, daysAgo: number,
    desiredIn: number | null, extra: Partial<Order> = {}) => {
    seq++;
    const c = customers.find((x) => x.id === customerId)!;
    const createdDate = addDays(today, -daysAgo);
    const lead = route === "TT" ? s.ttLeadDays : s.kuraLeadDays;
    const desired = desiredIn === null ? null : addDays(today, desiredIn);
    const est = desired && desired > addDays(createdDate, lead) ? desired : addDays(createdDate, lead);
    const p = computePricing(items, route, s);
    const paid = PAID_STATUSES.includes(status);
    const o: Order = {
      id: `o${seq}`, kind: "通常", shopId: c.shops[0].id, orderNo: `TT-${createdDate.replace(/-/g, "").slice(2)}-${String(seq).padStart(3, "0")}`,
      customerId, items, desiredDate: desired, estimatedDate: est, route, routeOverridden: false, status,
      stockReserved: route === "TT" && ["入金待ち", "入金確認済", "出荷待ち", "発送済み", "納品済み"].includes(status),
      subtotal: p.subtotal, discount: p.discount, shippingFee: p.shippingFee, tax: p.tax, total: p.total,
      payRef: String(1000 + seq), paymentDeadline: ["承認待ち", "要確認"].includes(status) ? null : addDays(est, -s.paymentLeadDays), paidAmount: paid ? p.total : 0,
      paidAt: paid ? addDays(createdDate, 1) + "T11:00:00+09:00" : null, reminderSentAt: null, stripePaymentIntentId: null,
      sourceText: "（サンプル注文）", parser: "manual",
      shipDate: null, trackingNo: null, adminNote: "", sample: true,
      createdAt: createdDate + "T10:00:00+09:00", updatedAt: createdDate + "T10:00:00+09:00", ...extra,
    };
    orders.push(o);
    if (route === "KURA" && paid) {
      instructions.push({
        id: `si${seq}`, orderId: o.id, deliveryNoteRef: o.orderNo, shipToName: c.storeName,
        shipToAddress: `〒${c.postalCode} ${c.address}`, shipToPhone: c.phone, items, requestedDate: est,
        status: status === "発送済み" || status === "納品済み" ? "発送済み" : "未発送",
        shippedOn: o.shipDate, trackingNo: o.trackingNo, sample: true, createdAt: o.createdAt,
      });
    }
    return o;
  };
  mk("c1", [{ product: "720", quantity: 6 }], "TT", "納品済み", 30, null, { shipDate: addDays(today, -28), trackingNo: "1234-5678-0001" });
  mk("c2", [{ product: "720", quantity: 12 }], "TT", "納品済み", 25, null, { shipDate: addDays(today, -23), trackingNo: "1234-5678-0002" });
  mk("c5", [{ product: "720", quantity: 24 }], "KURA", "発送済み", 22, null, { shipDate: addDays(today, -1), trackingNo: "9876-5432-0003" });
  mk("c3", [{ product: "1800", quantity: 6 }], "TT", "発送済み", 4, null, { shipDate: addDays(today, -2), trackingNo: "1234-5678-0004" });
  mk("c1", [{ product: "720", quantity: 12 }], "TT", "入金待ち", 1, 9);
  mk("c2", [{ product: "720", quantity: 18 }, { product: "1800", quantity: 6 }], "TT", "入金確認済", 9, 1);
  mk("c4", [{ product: "720", quantity: 12 }], "KURA", "出荷待ち", 12, 16);
  mk("c5", [{ product: "720", quantity: 36 }, { product: "1800", quantity: 12 }], "KURA", "入金待ち", 3, 30);
  mk("c2", [{ product: "720", quantity: 30 }], "KURA", "出荷待ち", 10, 24);
  mk("c3", [{ product: "720", quantity: 6 }], "TT", "期限切れ", 12, -1, { stockReserved: false });
  mk("c3", [{ product: "720", quantity: 24 }], "TT", "要確認", 0, 5, { adminNote: "TT在庫不足。酒造直送への切替を検討（サンプル）" });
  mk("c1", [{ product: "720", quantity: 6 }], "TT", "承認待ち", 0, 7);

  const thisMonth = today.slice(0, 7);
  const forecast = Array.from({ length: 6 }, (_, i) => addMonths(thisMonth, i + 1)).flatMap((month, i) => [
    { month, product: "720" as const, quantity: 120 + i * 12 },
    { month, product: "1800" as const, quantity: 24 + (i % 2) * 6 },
  ]);

  return {
    settings: s,
    customers,
    orders,
    instructions,
    receipts: [
      { id: "r1", product: "720", quantity: 72, receivedOn: addDays(today, -45), note: "初回入荷（サンプル）", sample: true },
      { id: "r2", product: "1800", quantity: 18, receivedOn: addDays(today, -45), note: "初回入荷（サンプル）", sample: true },
      { id: "r3", product: "720", quantity: 24, receivedOn: addDays(today, -10), note: "追加入荷（サンプル）", sample: true },
    ],
    forecast,
    outbox: [],
    tastings: [
      { id: "t1", lineUserId: "U-sample-t1", customerId: null, shopName: "立ち飲み つくし（サンプル）", category: "居酒屋", contactName: "木村 陽子", phone: "06-6000-1001",
        postalCode: "530-0027", prefecture: "大阪府", address: "大阪市北区堂山町1-1", note: "", items: [{ product: "720", quantity: 1 }], status: "申込", source: "LINE",
        shipDate: null, trackingNo: "", arrivalDate: null, customerMessagedAt: null, followupSentAt: null, adminNote: "", sample: true,
        createdAt: addDays(today, -1) + "T10:00:00+09:00", updatedAt: addDays(today, -1) + "T10:00:00+09:00" },
      { id: "t2", lineUserId: "U-sample-t2", customerId: null, shopName: "バル ソル（サンプル）", category: "バル", contactName: "森 健太", phone: "06-6000-1002",
        postalCode: "550-0015", prefecture: "大阪府", address: "大阪市西区南堀江2-2", note: "", items: [{ product: "720", quantity: 1 }], status: "発送済", source: "LINE",
        shipDate: addDays(today, -10), trackingNo: "1234-5678-0001", arrivalDate: addDays(today, -8), customerMessagedAt: null, followupSentAt: null, adminNote: "", sample: true,
        createdAt: addDays(today, -14) + "T10:00:00+09:00", updatedAt: addDays(today, -10) + "T10:00:00+09:00" },
    ],
    transactions: [],
    batches: [
      { id: "b1", batchNo: "B-2026-01", plannedDate: addDays(today, -400), expectedCompletion: addDays(today, -310), bottles: 1200, status: "完成・保管中",
        completedOn: addDays(today, -310), takeBackDeadline: addDays(today, 55), remaining: 280, orderIssuedAt: addDays(today, -400), kuraAcceptedAt: addDays(today, -398), note: "初回ロット（サンプル）", sample: true },
      { id: "b2", batchNo: "B-2026-02", plannedDate: addDays(today, -150), expectedCompletion: addDays(today, -60), bottles: 1000, status: "完成・保管中",
        completedOn: addDays(today, -60), takeBackDeadline: addDays(today, 305), remaining: 1000, orderIssuedAt: addDays(today, -150), kuraAcceptedAt: addDays(today, -149), note: "（サンプル）", sample: true },
      { id: "b3", batchNo: "B-2026-03", plannedDate: addDays(today, -30), expectedCompletion: addDays(today, 60), bottles: 1000, status: "仕込み中",
        completedOn: null, takeBackDeadline: null, remaining: 0, orderIssuedAt: addDays(today, -40), kuraAcceptedAt: addDays(today, -38), note: "（サンプル）", sample: true },
    ],
  };
}

/** デモ用の入出金明細CSV（サンプル）。照合番号つき・一部入金・バーチャル口座・不明の各ケースを含む */
export function sampleBankCsv(orders: Order[], customers: Customer[], today = todayJST()): string {
  const unpaid = orders.filter((o) => o.status === "入金待ち" && !o.paidAt);
  const kana = (o: Order) => customers.find((c) => c.id === o.customerId)?.kanaName ?? "";
  const va = (o: Order) => customers.find((c) => c.id === o.customerId)?.virtualAccount ?? "";
  const rows = ["取引日,入金額,出金額,振込依頼人名,口座番号"];
  for (const o of unpaid) {
    if (va(o)) rows.push(`${today},${o.total},,${kana(o)},${va(o)}`);
    else rows.push(`${today},${o.total},,${o.payRef} ${kana(o).replace(/./g, (c) => c.normalize("NFKC"))},`);
  }
  const anyUnpaid = orders.find((o) => o.status === "期限切れ");
  if (anyUnpaid) rows.push(`${today},5000,,${anyUnpaid.payRef} ${kana(anyUnpaid)},`);
  rows.push(`${today},12345,,ヤマダタロウ,`);
  rows.push(`${today},,3300,振込手数料,`);
  return rows.join("\n");
}
