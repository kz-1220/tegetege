import { describe, it, expect } from "vitest";
import { canTransition, assertTransition } from "@/lib/status";

describe("ステータス遷移", () => {
  it("正常フロー（前払い）", () => {
    expect(canTransition("下書き", "承認待ち")).toBe(true);
    expect(canTransition("承認待ち", "入金待ち")).toBe(true);
    expect(canTransition("入金待ち", "入金確認済")).toBe(true);
    expect(canTransition("入金確認済", "出荷待ち")).toBe(true);
    expect(canTransition("出荷待ち", "発送済み")).toBe(true);
    expect(canTransition("発送済み", "納品済み")).toBe(true);
    expect(canTransition("入金待ち", "期限切れ")).toBe(true);
    expect(canTransition("期限切れ", "入金待ち")).toBe(true);
  });
  it("不正な遷移は拒否", () => {
    expect(canTransition("入金待ち", "発送済み")).toBe(false);
    expect(canTransition("承認待ち", "出荷待ち")).toBe(false);
    expect(canTransition("納品済み", "入金待ち")).toBe(false);
    expect(canTransition("キャンセル", "入金待ち")).toBe(false);
    expect(canTransition("発送済み", "キャンセル")).toBe(false);
    expect(() => assertTransition("納品済み", "下書き")).toThrow();
  });
});
