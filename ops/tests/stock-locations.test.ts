import { describe, it, expect } from "vitest";
import { MemoryStore } from "@/lib/store/memory";
import { seedData } from "@/lib/store/seed";
import { recordStock, createTransfer, shipTransfer, arriveTransfer, cancelTransfer, takeFromKura } from "@/lib/stock-ops";
import { onHandByLocation, stockLevels, defaultShipFrom } from "@/lib/stock";
import { todayJST } from "@/lib/dates";

const who = { actor: "テスト", role: "admin" };
const today = todayJST();
const raw = async (s: MemoryStore) => (await s.listBatches()).filter((b) => b.status === "完成・保管中").reduce((a, b) => a + b.remaining, 0);
const hand = async (s: MemoryStore) => onHandByLocation(await s.listReceipts(), await s.listOrders(), await s.listTransfers());

describe("場所別の在庫", () => {
  it("酒造で瓶詰めすると原酒が減り、酒造の在庫が増える", async () => {
    const s = new MemoryStore(seedData());
    const r0 = await raw(s), k0 = (await hand(s)).酒造["720"];
    expect(await recordStock(s, { location: "酒造", product: "720", quantity: 60, day: today, note: "", adjust: false }, who)).toBe("瓶詰め");
    expect(await raw(s)).toBe(r0 - 60);
    expect((await hand(s)).酒造["720"]).toBe(k0 + 60);
  });
  it("移動：予定→発送（酒造の瓶詰め在庫から）→到着（福岡に増える）。原酒は二重に減らない", async () => {
    const s = new MemoryStore(seedData());
    await recordStock(s, { location: "酒造", product: "720", quantity: 60, day: today, note: "", adjust: false }, who);
    const r1 = await raw(s), f0 = (await hand(s)).福岡["720"];
    const t = await createTransfer(s, { from: "酒造", to: "福岡", items: [{ product: "720", quantity: 48 }], plannedDate: today, arrivalDate: null, note: "" }, who);
    await expect(arriveTransfer(s, t.id, today, who)).rejects.toThrow("発送済み");
    await shipTransfer(s, t.id, today, who);
    let h = await hand(s);
    expect(h.酒造["720"]).toBe(12);
    expect(h.inTransit["720"]).toBe(48);
    await arriveTransfer(s, t.id, today, who);
    h = await hand(s);
    expect(h.福岡["720"]).toBe(f0 + 48);
    expect(h.inTransit["720"]).toBe(0);
    expect(await raw(s)).toBe(r1);
  });
  it("酒造の瓶詰め在庫が足りない分は原酒から出す", async () => {
    const s = new MemoryStore(seedData());
    await recordStock(s, { location: "酒造", product: "720", quantity: 10, day: today, note: "", adjust: false }, who);
    const r1 = await raw(s);
    await takeFromKura(s, [{ product: "720", quantity: 30 }], "出荷テスト", today);
    expect((await hand(s)).酒造["720"]).toBe(0);
    expect(await raw(s)).toBe(r1 - 20);
  });
  it("福岡・大阪から出す移動・調整は、その倉庫の在庫を超えられない。予定は取り消せる", async () => {
    const s = new MemoryStore(seedData());
    const avail = stockLevels(await s.listReceipts(), await s.listOrders(), "福岡")["720"].available;
    const t = await createTransfer(s, { from: "福岡", to: "大阪", items: [{ product: "720", quantity: avail + 1 }], plannedDate: today, arrivalDate: null, note: "" }, who);
    await expect(shipTransfer(s, t.id, today, who)).rejects.toThrow("足りません");
    await cancelTransfer(s, t.id, who);
    expect((await s.listTransfers())[0].status).toBe("キャンセル");
    await expect(recordStock(s, { location: "福岡", product: "720", quantity: -(avail + 1), day: today, note: "", adjust: true }, who)).rejects.toThrow("足りません");
  });
  it("TT直送の出荷元の初期値：九州・沖縄・山口は福岡、それ以外は大阪", () => {
    expect(defaultShipFrom("福岡県福岡市中央区1-1")).toBe("福岡");
    expect(defaultShipFrom("〒900-0001 沖縄県那覇市")).toBe("福岡");
    expect(defaultShipFrom("大阪府大阪市北区")).toBe("大阪");
    expect(defaultShipFrom("東京都渋谷区")).toBe("大阪");
  });
});

describe("棚卸し（正しい本数を入れる）", () => {
  it("今の本数との差を記録し、同じ本数・引当より少ない本数はエラー", async () => {
    const { setCount } = await import("@/lib/stock-ops");
    const s = new MemoryStore(seedData());
    const lv = stockLevels(await s.listReceipts(), await s.listOrders(), "大阪")["720"];
    const now = lv.available + lv.reserved;
    const r = await setCount(s, { location: "大阪", product: "720", count: now + 5, day: today, note: "" }, who);
    expect(r).toEqual({ before: now, after: now + 5 });
    const after = stockLevels(await s.listReceipts(), await s.listOrders(), "大阪")["720"];
    expect(after.available + after.reserved).toBe(now + 5);
    await expect(setCount(s, { location: "大阪", product: "720", count: now + 5, day: today, note: "" }, who)).rejects.toThrow("すでに");
    if (lv.reserved > 0) await expect(setCount(s, { location: "大阪", product: "720", count: lv.reserved - 1, day: today, note: "" }, who)).rejects.toThrow("引当");
  });
});
