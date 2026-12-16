"use server";
import { getStore } from "@/lib/store";
import { readTastingToken } from "@/lib/regtoken";
import { createTasting } from "@/lib/tastings";
import { notifyAdmin } from "@/lib/orders";
import { push } from "@/lib/line";
import { audit } from "@/lib/audit";
import { readTastingForm, validateTastingInput, type TastingState } from "@/lib/tasting-form";

export async function tastingAction(_prev: TastingState, f: FormData): Promise<TastingState> {
  const input = readTastingForm(f);
  const lineUserId = readTastingToken(String(f.get("token") ?? ""));
  if (!lineUserId) return { errors: ["申込リンクが無効です。LINEのトーク画面からもう一度開いてください。"], done: false, input };
  const store = getStore();
  if (!(await store.getSettings()).tastingEnabled) return { errors: ["ただいま試飲のお申し込みは受け付けておりません。"], done: false, input };
  const errors = validateTastingInput(input);
  if (errors.length) return { errors, done: false, input };
  try {
    const { confirmBusiness: _b, confirmAdult: _a, ...rest } = input;
    const t = await createTasting(store, rest, { lineUserId, source: "LINE" });
    await push(store, lineUserId, [{ type: "text", text: `${t.shopName} 様、試飲のお申し込みを受け付けました。内容を確認のうえ発送し、発送したらこちらでお知らせします。` }]);
    await notifyAdmin(store, `試飲の申込: ${t.shopName}（${t.prefecture}・${t.category}）`);
    await audit(store, { actor: "お客様（LINE）", action: "試飲の申込", summary: `${t.shopName}（${t.prefecture}・${t.category}）`, detail: { tastingId: t.id } });
  } catch (e) {
    return { errors: [e instanceof Error ? e.message : "送信できませんでした"], done: false, input };
  }
  return { errors: [], done: true, input };
}
