import { describe, it, expect } from "vitest";
import { canTransition, assertTransition } from "@/lib/status";

describe("ステータス遷移", () => {
  it("正常フロー", () => {
    expect(canTransition("下書き", "承認待ち")).toBe(true);
    expect(canTransition("承認待ち", "確定")).toBe(true);
    expect(canTransition("確定", "出荷待ち")).toBe(true);
    expect(canTransition("出荷待ち", "発送済み")).toBe(true);
    expect(canTransition("発送済み", "納品済み")).toBe(true);
    expect(canTransition("要確認", "出荷待ち")).toBe(true);
  });
  it("不正な遷移は拒否", () => {
    expect(canTransition("納品済み", "確定")).toBe(false);
    expect(canTransition("キャンセル", "確定")).toBe(false);
    expect(canTransition("発送済み", "キャンセル")).toBe(false);
    expect(canTransition("下書き", "発送済み")).toBe(false);
    expect(() => assertTransition("納品済み", "下書き")).toThrow();
  });
});
