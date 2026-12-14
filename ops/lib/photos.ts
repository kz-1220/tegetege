import { isDemoMode } from "./store";
import { serviceClient } from "./store/supabase";

const MAX_BYTES = 3 * 1024 * 1024;
/**
 * 店舗写真を保存して公開URLを返す。data URL（ブラウザで縮小済みのJPEG等）を受け取る。
 * 本番は Supabase Storage（shop-photos）、デモモードは data URL のまま保持。
 */
export async function saveShopPhoto(shopId: string, dataUrl: string): Promise<string> {
  const m = dataUrl.match(/^data:(image\/(jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/);
  if (!m) throw new Error("写真は JPEG・PNG・WebP の画像を選んでください");
  const buf = Buffer.from(m[3], "base64");
  if (buf.length > MAX_BYTES) throw new Error("写真のサイズが大きすぎます（3MBまで）");
  if (isDemoMode()) return dataUrl;
  const path = `${shopId}/${Date.now()}.${m[2] === "jpeg" ? "jpg" : m[2]}`;
  const storage = serviceClient().storage.from("shop-photos");
  const { error } = await storage.upload(path, buf, { contentType: m[1], upsert: false });
  if (error) throw new Error(`写真を保存できませんでした（${error.message}）`);
  return storage.getPublicUrl(path).data.publicUrl;
}
