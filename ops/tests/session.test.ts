import { describe, it, expect, vi } from "vitest";
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));
vi.mock("next/navigation", () => ({ redirect: () => { throw new Error("redirect"); } }));
import { issueSession, readSession, SESSION_DAYS } from "@/lib/auth";

describe("ログインのセッション", () => {
  it("30日間有効で、期限を過ぎると無効", () => {
    const now = Date.now();
    const t = issueSession("user-1", now);
    expect(readSession(t, now + 29 * 86400_000)).toBe("user-1");
    expect(readSession(t, now + SESSION_DAYS * 86400_000 + 1)).toBeNull();
  });
  it("書き換えたものは無効", () => {
    const t = issueSession("user-1");
    const [p, body, sig] = [t.slice(0, 3), ...t.slice(3).split(".")];
    const forged = Buffer.from(JSON.stringify({ u: "admin-x", e: Date.now() + 1e9 })).toString("base64url");
    expect(readSession(`${p}${forged}.${sig}`)).toBeNull();
    expect(readSession(`${p}${body}.x${sig.slice(1)}`)).toBeNull();
    expect(readSession("eyJhbGciOi...")).toBeNull();
  });
});
