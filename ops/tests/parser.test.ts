import { describe, it, expect } from "vitest";
import { parseOrderRegex, parseDesiredDate } from "@/lib/parser";
import { DEFAULT_SETTINGS as S } from "@/lib/settings";

const TODAY = "2026-12-08"; // 火曜

describe("正規表現パーサー", () => {
  it("720を6本、来週金曜までに", () => {
    const r = parseOrderRegex("720を6本、来週金曜までに", TODAY, S);
    expect(r.items).toEqual([{ product: "720", quantity: 6 }]);
    expect(r.desiredDate).toBe("2026-12-18");
  });
  it("ケース指定は本数に換算し、全角数字も読む", () => {
    const r = parseOrderRegex("１８００ｍｌを２ケース", TODAY, S);
    expect(r.items).toEqual([{ product: "1800", quantity: 12 }]);
  });
  it("一升瓶と720の複数明細", () => {
    const r = parseOrderRegex("一升瓶3本と720ml 12本お願いします 12/20", TODAY, S);
    expect(r.items).toEqual([{ product: "1800", quantity: 3 }, { product: "720", quantity: 12 }]);
    expect(r.desiredDate).toBe("2026-12-20");
  });
  it("いつもの1ケース", () => {
    const r = parseOrderRegex("いつもの1ケース", TODAY, S);
    expect(r.usual).toBe(true);
    expect(r.genericCases).toBe(1);
    expect(r.items).toEqual([]);
  });
  it("商品指定なしのケースは720ml", () => {
    expect(parseOrderRegex("2ケースください", TODAY, S).items).toEqual([{ product: "720", quantity: 12 }]);
  });
  it("注文でない文は confident=false", () => {
    expect(parseOrderRegex("こんにちは", TODAY, S).confident).toBe(false);
  });
  it("日付表現", () => {
    expect(parseDesiredDate("明日", TODAY)).toBe("2026-12-09");
    expect(parseDesiredDate("金曜", TODAY)).toBe("2026-12-11");
    expect(parseDesiredDate("1月10日", TODAY)).toBe("2027-01-10");
    expect(parseDesiredDate("特になし", TODAY)).toBeNull();
  });
});
