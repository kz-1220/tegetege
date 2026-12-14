import { describe, it, expect } from "vitest";
import { validateAdminCustomer, linkCode, parseLinkMessage, readItems, type AdminCustomerInput, type ShopRow } from "@/lib/admin-ops";
import { approveCustomer, createOrderByAdmin, handleText } from "@/lib/orders";
import { MemoryStore } from "@/lib/store/memory";
import { seedData } from "@/lib/store/seed";

const row = (x: Partial<ShopRow> = {}): ShopRow => ({ id: "", name: "梅田店", postalCode: "", prefecture: "大阪府", address: "大阪市北区梅田1-1", phone: "", isDelivery: true, listingConsent: false, remove: false, ...x });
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
