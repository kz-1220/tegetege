"use server";
import { redirect } from "next/navigation";
import { getStore } from "@/lib/store";
import { readMyToken } from "@/lib/regtoken";
import { createOrderByCustomer } from "@/lib/orders";
import { readItems } from "@/lib/admin-ops";

/** マイページの注文フォーム */
export async function myOrderAction(f: FormData): Promise<{ error: string } | undefined> {
  const token = String(f.get("token") ?? "");
  const user = readMyToken(token);
  if (!user) return { error: "リンクの有効期限が切れています。LINEのメニュー「注文する」からもう一度開いてください。" };
  const n = (k: string) => Number(String(f.get(k) ?? "0").normalize("NFKC") || 0);
  let orderNo = "";
  try {
    const o = await createOrderByCustomer(getStore(), user, {
      shopId: String(f.get("shopId") ?? ""), items: readItems(n("q720"), n("q1800")),
      desiredDate: String(f.get("desiredDate") ?? "") || null, desiredTime: String(f.get("desiredTime") ?? "") || null, note: String(f.get("note") ?? "").trim().slice(0, 500),
    });
    orderNo = o.orderNo;
  } catch (e) { return { error: e instanceof Error ? e.message : "ご注文を送れませんでした" }; }
  redirect(`/my?token=${encodeURIComponent(token)}&ordered=${encodeURIComponent(orderNo)}`);
}
