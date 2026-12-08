import { describe, it, expect } from "vitest";
import { decideRoute, estimateDate, prefectureOf } from "@/lib/routing";
import { DEFAULT_SETTINGS as S } from "@/lib/settings";

const OSAKA = "大阪府大阪市北区梅田1-1-1";
describe("振り分けルール", () => {
  it("都道府県を抽出", () => {
    expect(prefectureOf("〒530-0001 大阪府大阪市北区")).toBe("大阪府");
    expect(prefectureOf("京都府京都市")).toBe("京都府");
    expect(prefectureOf("神奈川県横浜市")).toBe("神奈川県");
  });
  it("大阪府・5ケース未満はTT直送", () => {
    expect(decideRoute([{ product: "720", quantity: 24 }], OSAKA, S)).toBe("TT");
  });
  it("5ケース以上は酒造直送", () => {
    expect(decideRoute([{ product: "720", quantity: 30 }], OSAKA, S)).toBe("KURA");
    expect(decideRoute([{ product: "720", quantity: 24 }, { product: "1800", quantity: 6 }], OSAKA, S)).toBe("KURA");
  });
  it("大阪府以外は酒造直送", () => {
    expect(decideRoute([{ product: "720", quantity: 6 }], "東京都渋谷区", S)).toBe("KURA");
  });
  it("設定で閾値・対象府県を変更できる", () => {
    const s2 = { ...S, ttMaxCases: 10, ttPrefectures: ["大阪府", "京都府"] };
    expect(decideRoute([{ product: "720", quantity: 30 }], "京都府京都市", s2)).toBe("TT");
  });
  it("お届け予定はリードタイムと希望日の遅い方", () => {
    expect(estimateDate("TT", "2026-12-08", null, S)).toBe("2026-12-10");
    expect(estimateDate("TT", "2026-12-08", "2026-12-18", S)).toBe("2026-12-18");
    expect(estimateDate("KURA", "2026-12-08", "2026-12-10", S)).toBe("2026-12-29");
  });
});
