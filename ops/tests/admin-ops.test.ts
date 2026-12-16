import { describe, it, expect } from "vitest";
import { validateAdminCustomer, linkCode, parseLinkMessage, readItems, type AdminCustomerInput, type ShopRow } from "@/lib/admin-ops";
import { approveCustomer, createOrderByAdmin, handleText, setDeliveryOptions } from "@/lib/orders";
import { MemoryStore } from "@/lib/store/memory";
import { seedData } from "@/lib/store/seed";

const row = (x: Partial<ShopRow> = {}): ShopRow => ({ id: "", name: "梅田店", postalCode: "", prefecture: "大阪府", address: "大阪市北区梅田1-1", phone: "", isDelivery: true, listingConsent: false, remove: false,
  displayName: "", category: "", instagramUrl: "", mapUrl: "", photoData: "", photoRemove: false, ...x });
const blank = row({ name: "", prefecture: "", address: "", isDelivery: false });
const input: AdminCustomerInput = {
  companyName: "炭火 テスト", companyKana: "", representative: "", contactName: "", contactPhone: "", contactEmail: "", billingEmail: "",
  invoiceRegNo: "", transferKana: "すみびてすと", monthlyVolume: "", note: "", shops: [row(), blank], confirmed: true,
};
const fresh = async (salesEnabled = true) => {
  const store = new MemoryStore(seedData());
  await store.saveSettings({ ...(await store.getSettings()), salesEnabled });
  return store;
};

describe("管理画面からの取引先登録", () => {
  it("必須は会社名・振込名義・店舗・確認。空行は無視し、LINE未連携で作られる", () => {
    const r = validateAdminCustomer(input);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.customer.lineUserId).toBeNull();
      expect(r.customer.shops).toHaveLength(1);
      expect(r.customer.kanaName).toBe("スミビテスト");
      expect(r.customer.address).toBe("大阪府大阪市北区梅田1-1");
    }
  });
  it("確認欄なし・振込名義なし・店舗なしはエラー", () => {
    const r = validateAdminCustomer({ ...input, confirmed: false, transferKana: "", shops: [blank] });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors).toHaveLength(3);
  });
});

describe("LINE連携コード", () => {
  it("取引先ごとに6文字で決まり、「連携 xxx」を読み取れる", () => {
    const code = linkCode("abc");
    expect(code).toMatch(/^[A-Z2-9]{6}$/);
    expect(linkCode("abc")).toBe(code);
    expect(parseLinkMessage(`連携 ${code.toLowerCase()}`)).toBe(code);
    expect(parseLinkMessage("れんけい")).toBeNull();
  });
  it("コードを送ると未連携の取引先に紐づき、以後はその取引先として扱われる", async () => {
    const store = await fresh();
    const r = validateAdminCustomer(input);
    if (!r.ok) throw new Error();
    await store.saveCustomer(r.customer);
    await approveCustomer(store, r.customer.id);
    await handleText(store, "U-demo-link", `連携 ${linkCode(r.customer.id)}`, null);
    expect((await store.getCustomerByLine("U-demo-link"))?.id).toBe(r.customer.id);
    await handleText(store, "U-demo-other", "連携 ZZZZZZ", null);
    expect(await store.getCustomerByLine("U-demo-other")).toBeNull();
  });
});

describe("管理画面からの注文入力", () => {
  it("その場で確定すると入金待ち（またはTT在庫不足で要確認）になり、価格はLINE注文と同じ計算", async () => {
    const store = await fresh();
    const c = (await store.listCustomers()).find((x) => x.approved)!;
    const o = await createOrderByAdmin(store, { customerId: c.id, shopId: c.shops[0].id, items: readItems(12, 0), desiredDate: null, adminNote: "電話", mode: "confirm" });
    expect(["入金待ち", "要確認"]).toContain(o.status);
    expect(o.subtotal).toBe(12 * 1980);
    expect(o.parser).toBe("manual");
  });
  it("販売受付オフ・数量なし・LINE未連携でのLINE承認はエラー", async () => {
    const off = await fresh(false);
    const c = (await off.listCustomers()).find((x) => x.approved)!;
    const p = { customerId: c.id, shopId: c.shops[0].id, items: readItems(6, 0), desiredDate: null, adminNote: "", mode: "confirm" as const };
    await expect(createOrderByAdmin(off, p)).rejects.toThrow("販売受付");
    const on = await fresh();
    await expect(createOrderByAdmin(on, { ...p, items: [] })).rejects.toThrow("数量");
    await on.saveCustomer({ ...c, lineUserId: null });
    await expect(createOrderByAdmin(on, { ...p, mode: "ask" })).rejects.toThrow("LINE未連携");
  });
});

describe("店舗の都道府県", () => {
  it("住所の先頭の都道府県を都道府県欄に補完し、住所からは除く", () => {
    const r = validateAdminCustomer({ ...input, shops: [row({ prefecture: "", address: "兵庫県神戸市中央区1-1" })] });
    expect(r.ok && r.customer.shops[0]).toMatchObject({ prefecture: "兵庫県", address: "神戸市中央区1-1" });
    const e = validateAdminCustomer({ ...input, shops: [row({ prefecture: "", address: "神戸市中央区1-1" })] });
    expect(!e.ok && e.errors.join()).toContain("都道府県を選択");
  });
});

describe("公式サイト掲載の項目", () => {
  it("Instagram は instagram.com だけ、地図は Google マップだけ受け付け、正規化する", async () => {
    const { normalizeInstagram, normalizeMapUrl, mapLink } = await import("@/lib/shop-listing");
    expect(normalizeInstagram("instagram.com/tegetege")).toBe("https://www.instagram.com/tegetege");
    expect(normalizeInstagram("https://example.com/tegetege")).toBeNull();
    expect(normalizeInstagram("")).toBe("");
    expect(normalizeMapUrl("https://maps.app.goo.gl/abc")).toBe("https://maps.app.goo.gl/abc");
    expect(normalizeMapUrl("https://www.google.com/maps/place/x")).toContain("google.com/maps");
    expect(normalizeMapUrl("https://evil.example/maps")).toBeNull();
    expect(mapLink({ mapUrl: "", prefecture: "大阪府", address: "大阪市北区1-1" })).toBe("https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent("大阪府大阪市北区1-1"));
  });
  it("登録フォーム: 店名（表示用）と業態は必須、不正なURLはエラー", async () => {
    const { validateRegistration } = await import("@/lib/registration");
    const base = { companyName: "株式会社テスト", companyKana: "テスト", representative: "代表", contactName: "担当", contactPhone: "090-1234-5678",
      contactEmail: "a@example.com", billingEmail: "", invoiceRegNo: "", transferKana: "テスト", monthlyVolume: "0", agreeTerms: true, confirmBusiness: true, confirmAdult: true };
    const sh = { name: "本店", postalCode: "530-0001", prefecture: "大阪府", address: "大阪市北区1-1", phone: "06-1234-5678", isDelivery: true, listingConsent: true,
      displayName: "", category: "", instagramUrl: "https://example.com/x", mapUrl: "", photoData: "" };
    const r = validateRegistration({ ...base, shops: [sh] });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.join()).toMatch(/店名（表示用）.*業態.*Instagram/);
  });
  it("業態のない店舗は「公式サイトに載せる」にならない", () => {
    const r = validateAdminCustomer({ ...input, shops: [row({ listingConsent: true, category: "" })] });
    expect(r.ok && r.customer.shops[0].listed).toBe(false);
  });
});

describe("お届け時間帯と出荷元", () => {
  it("時間帯を指定でき、決まった区分以外は受け付けない。出荷元は変更できる", async () => {
    const store = await fresh();
    const c = (await store.listCustomers()).find((x) => x.approved)!;
    const base = { customerId: c.id, shopId: c.shops[0].id, items: readItems(6, 0), desiredDate: null, adminNote: "", mode: "confirm" as const };
    await expect(createOrderByAdmin(store, { ...base, desiredTime: "深夜" })).rejects.toThrow("時間帯");
    const o = await createOrderByAdmin(store, { ...base, desiredTime: "午前中", shipFrom: "福岡" });
    expect(o.desiredTime).toBe("午前中");
    expect(o.shipFrom).toBe("福岡");
    const n = await setDeliveryOptions(store, o.id, { desiredDate: null, desiredTime: "18〜20時", shipFrom: null });
    expect(n.desiredTime).toBe("18〜20時");
    expect(n.shipFrom).toBe("福岡");
  });
});
