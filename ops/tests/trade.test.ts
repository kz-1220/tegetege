import { describe, it, expect } from "vitest";
import { validateRegistration, type RegistrationInput } from "@/lib/registration";
import { approveCustomer, handleText, handlePostback } from "@/lib/orders";
import { publicStores } from "@/lib/public-stores";
import { findShopInText } from "@/lib/shops";
import { registerToken, readRegisterToken } from "@/lib/regtoken";
import { MemoryStore } from "@/lib/store/memory";
import { seedData } from "@/lib/store/seed";
import type { Customer, Order } from "@/lib/types";

const shop = (name: string, extra = {}) => ({ name, postalCode: "530-0001", prefecture: "大阪府", address: "大阪市北区梅田1-1", phone: "06-1234-5678", isDelivery: true, listingConsent: false,
  displayName: name, category: "居酒屋", instagramUrl: "", mapUrl: "", photoData: "", ...extra });
const base: RegistrationInput = {
  companyName: "株式会社テスト", companyKana: "かぶしきがいしゃてすと", representative: "代表 太郎", contactName: "担当 花子",
  contactPhone: "090-1234-5678", contactEmail: "a@example.com", billingEmail: "", invoiceRegNo: "", transferKana: "ｶ)ﾃｽﾄ",
  monthlyVolume: "24", shops: [shop("梅田店")], agreeTerms: true, confirmBusiness: true, confirmAdult: true,
};

describe("取引登録の検証", () => {
  it("正常: カナ正規化・請求書メールは担当者メールが既定", () => {
    const r = validateRegistration(base);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.value.companyKana).toBe("カブシキガイシャテスト");
      expect(r.value.transferKana).toBe("カ)テスト");
      expect(r.value.billingEmail).toBe("a@example.com");
    }
  });
  it("登録番号は T+13桁（全角・ハイフン可）", () => {
    expect(validateRegistration({ ...base, invoiceRegNo: "Ｔ１２３４-５６７８-９０１２３" }).ok).toBe(true);
    const ng = validateRegistration({ ...base, invoiceRegNo: "T123" });
    expect(ng.ok).toBe(false);
    if (!ng.ok) expect(ng.errors.join()).toContain("T＋13桁");
    expect(validateRegistration({ ...base, invoiceRegNo: "1234567890123" }).ok).toBe(false);
  });
  it("複数店舗: 各店舗を検証し、配送先が1つ以上必要", () => {
    const ok = validateRegistration({ ...base, shops: [shop("梅田店"), shop("難波店", { isDelivery: false })] });
    expect(ok.ok && ok.value.shops.length).toBe(2);
    const bad = validateRegistration({ ...base, shops: [shop("梅田店", { isDelivery: false }), shop("", { prefecture: "大阪", isDelivery: false })] });
    expect(bad.ok).toBe(false);
    if (!bad.ok) {
      expect(bad.errors).toContain("店舗2: 店舗名を入力してください");
      expect(bad.errors).toContain("店舗2: 都道府県を選択してください");
      expect(bad.errors).toContain("配送先として使う店舗を1つ以上選んでください");
    }
    expect(validateRegistration({ ...base, shops: [] }).ok).toBe(false);
  });
  it("同意・事業者・20歳以上の確認が必須", () => {
    const r = validateRegistration({ ...base, confirmAdult: false, agreeTerms: false });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.length).toBe(2);
  });
  it("登録リンクの署名", () => {
    expect(readRegisterToken(registerToken("U123"))).toBe("U123");
    expect(readRegisterToken(registerToken("U123").replace(/.$/, "x"))).toBeNull();
  });
});

describe("店舗の選択", () => {
  it("本文の店舗名で配送先を決める", async () => {
    const store = new MemoryStore(seedData("2026-12-08"));
    const c = (await store.getCustomer("c2"))!;
    expect(findShopInText(c, "梅田店に6本")?.name).toContain("梅田店");
    expect(findShopInText(c, "720を6本")).toBeNull();
    const o = (await handleText(store, "U-sample-c2", "梅田店に720を6本", null, { bypassSalesGate: true })) as Order;
    expect(o.status).toBe("承認待ち");
    expect(o.shopId).toBe("c2-s2");
  });
  it("複数店舗で指定がなければ店舗を尋ね、選ぶと注文書になる", async () => {
    const store = new MemoryStore(seedData("2026-12-08"));
    const o = (await handleText(store, "U-sample-c2", "720を6本", null, { bypassSalesGate: true })) as Order;
    expect(o.status).toBe("下書き");
    expect((await store.listOutbox())[0].text).toContain("店舗");
    await handlePostback(store, "U-sample-c2", `action=shop&order=${o.id}&shop=c2-s1`, null, { bypassSalesGate: true });
    expect((await store.getOrder(o.id))!).toMatchObject({ status: "承認待ち", shopId: "c2-s1" });
  });
});

describe("取引承認の特典", () => {
  it("承認時に試飲用ボトル（0円・入金済・大阪はTT）を作成し、二重には作らない", async () => {
    const store = new MemoryStore(seedData("2026-12-08"));
    await approveCustomer(store, "c6");
    const c = (await store.getCustomer("c6"))!;
    expect(c.approved).toBe(true);
    const t = (await store.getOrder(c.tastingOrderId!))!;
    expect(t).toMatchObject({ kind: "試飲", total: 0, status: "入金確認済", route: "TT", stockReserved: true });
    expect(t.items).toEqual([{ product: "720", quantity: 1 }]);
    expect(t.paidAt).not.toBeNull();
    const n = (await store.listOrders()).length;
    await approveCustomer(store, "c6");
    expect((await store.listOrders()).length).toBe(n);
  });
  it("取引先ごとにオフにできる", async () => {
    const store = new MemoryStore(seedData("2026-12-08"));
    const c = (await store.getCustomer("c6"))!;
    await store.saveCustomer({ ...c, tastingEnabled: false });
    await approveCustomer(store, "c6");
    expect((await store.getCustomer("c6"))!.tastingOrderId).toBeNull();
  });
  it("公開店舗APIは同意＋掲載中＋取引承認済みのみ、連絡先を含まない", () => {
    const mk = (approved: boolean, shops: Customer["shops"]) => ({ approved, shops } as Customer);
    const s = (name: string, listingConsent: boolean, listed: boolean, extra = {}) =>
      ({ id: name, name, postalCode: "1", prefecture: "大阪府", address: "大阪市北区梅田1-1", phone: "06-0000-0000", isDelivery: true, listingConsent, listed,
        displayName: "", category: "居酒屋", photoUrl: null, instagramUrl: "", mapUrl: "", ...extra });
    const out = publicStores([
      mk(true, [s("A", true, true, { displayName: "A 表示名", instagramUrl: "https://www.instagram.com/a/" }), s("B", true, false), s("C", false, true)]),
      mk(false, [s("D", true, true)]),
    ]);
    expect(out).toEqual([{ name: "A 表示名", category: "居酒屋", prefecture: "大阪府", city: "大阪市", address: "大阪市北区梅田1-1", photoUrl: null,
      instagramUrl: "https://www.instagram.com/a/", mapUrl: "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent("大阪府大阪市北区梅田1-1") }]);
    expect(JSON.stringify(out)).not.toContain("06-");
  });
});
