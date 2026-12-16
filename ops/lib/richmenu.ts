import { messagingApi } from "@line/bot-sdk";
import type { Store } from "./store/types";
import { lineConfigured } from "./line";

/** LP（公式サイト）のURL */
export const SITE_URL = "https://tegetege.co.jp";
const W = 2500, H = 843;
const cols = (n: number) => Array.from({ length: n }, (_, i) => ({ x: Math.round((W / n) * i), y: 0, width: Math.round(W / n), height: H }));

/** 全員用（友だち追加した人の既定）: TEGETEGEとは／飲めるお店／事業者の方 */
const GENERAL = {
  name: "TEGETEGE 全員用", chatBarText: "メニュー", image: "/richmenu/general.png",
  actions: [
    { type: "uri", label: "TEGETEGEとは", uri: `${SITE_URL}/` },
    { type: "uri", label: "飲めるお店", uri: `${SITE_URL}/#where` },
    { type: "message", label: "事業者の方", text: "事業者の方" },
  ],
} as const;
/** 取引先用（取引承認した事業者に紐づけ）: 注文する／注文履歴／試飲／お問い合わせ */
const BUSINESS = {
  name: "TEGETEGE 取引先用", chatBarText: "取引先メニュー", image: "/richmenu/business.png",
  actions: [
    { type: "message", label: "注文する", text: "注文する" },
    { type: "message", label: "注文履歴", text: "注文履歴" },
    { type: "message", label: "試飲", text: "試飲" },
    { type: "message", label: "お問い合わせ", text: "お問い合わせ" },
  ],
} as const;

const client = () => new messagingApi.MessagingApiClient({ channelAccessToken: process.env.LINE_CHANNEL_ACCESS_TOKEN! });
const blob = () => new messagingApi.MessagingApiBlobClient({ channelAccessToken: process.env.LINE_CHANNEL_ACCESS_TOKEN! });

async function create(def: typeof GENERAL | typeof BUSINESS, baseUrl: string): Promise<string> {
  const areas = cols(def.actions.length).map((bounds, i) => ({ bounds, action: def.actions[i] as messagingApi.Action }));
  const { richMenuId } = await client().createRichMenu({ size: { width: W, height: H }, selected: true, name: def.name, chatBarText: def.chatBarText, areas });
  const img = await fetch(`${baseUrl}${def.image}`);
  if (!img.ok) throw new Error(`メニュー画像を読み込めませんでした（${def.image}）`);
  await blob().setRichMenuImage(richMenuId, new Blob([await img.arrayBuffer()], { type: "image/png" }));
  return richMenuId;
}

/**
 * リッチメニューを作り直す（全員用を既定に、取引承認済みの取引先には取引先用を紐づけ）。
 * 古いメニューは削除。管理画面「設定」から実行。
 */
export async function setupRichMenus(store: Store, baseUrl: string) {
  if (!lineConfigured()) throw new Error("LINEの鍵（LINE_CHANNEL_SECRET / LINE_CHANNEL_ACCESS_TOKEN）が設定されていません");
  const s = await store.getSettings();
  const general = await create(GENERAL, baseUrl);
  const business = await create(BUSINESS, baseUrl);
  await client().setDefaultRichMenu(general);
  const linked: string[] = [];
  for (const c of (await store.listCustomers()).filter((x) => x.approved && x.lineUserId)) {
    try { await client().linkRichMenuIdToUser(c.lineUserId!, business); linked.push(c.storeName); } catch (e) { console.error("link rich menu failed", c.id, e); }
  }
  for (const old of [s.richMenuGeneralId, s.richMenuBusinessId].filter(Boolean) as string[]) {
    try { await client().deleteRichMenu(old); } catch { /* すでに消えている */ }
  }
  await store.saveSettings({ ...(await store.getSettings()), richMenuGeneralId: general, richMenuBusinessId: business });
  return { general, business, linked };
}

/** 取引承認したら取引先用メニューに切り替える（設定済みのときだけ。失敗しても承認は止めない） */
export async function linkBusinessMenu(store: Store, lineUserId: string | null) {
  if (!lineUserId || !lineConfigured() || lineUserId.startsWith("U-sample") || lineUserId.startsWith("U-demo")) return;
  const s = await store.getSettings();
  if (!s.richMenuBusinessId) return;
  try { await client().linkRichMenuIdToUser(lineUserId, s.richMenuBusinessId); } catch (e) { console.error("link business menu failed", e); }
}
