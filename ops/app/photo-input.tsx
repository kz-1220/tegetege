"use client";
import { useState } from "react";

/** 画像を長辺1200pxのJPEGに縮小して data URL にする（送信サイズを抑える） */
async function shrink(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((ok, ng) => { const i = new Image(); i.onload = () => ok(i); i.onerror = ng; i.src = url; });
    const k = Math.min(1, 1200 / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement("canvas");
    c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
    c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL("image/jpeg", 0.82);
  } finally { URL.revokeObjectURL(url); }
}

/** 店舗写真（任意・1枚）。選んだ写真は縮小して hidden の `${name}.photoData` で送る */
export function PhotoInput({ name, current, initialData = "" }: { name: string; current?: string | null; initialData?: string }) {
  const [data, setData] = useState(initialData);
  const [err, setErr] = useState("");
  const [remove, setRemove] = useState(false);
  const preview = data || (!remove ? current : null);
  return (
    <div>
      <input type="hidden" name={`${name}.photoData`} value={data} />
      <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
        {preview ? <img src={preview} alt="" style={{ width: 120, height: 68, objectFit: "cover", borderRadius: 6, border: "1px solid #ddd" }} />
          : <span className="small muted" style={{ width: 120, height: 68, borderRadius: 6, border: "1px dashed #ccc", display: "flex", alignItems: "center", justifyContent: "center", textAlign: "center", fontSize: 11, lineHeight: 1.4 }}>写真なし<br />（商品写真を表示）</span>}
        <label className="btn secondary" style={{ cursor: "pointer", margin: 0 }}>{preview ? "写真を変える" : "写真を選ぶ"}
        <input type="file" accept="image/jpeg,image/png,image/webp" style={{ display: "none" }} onChange={async (e) => {
          const f = e.target.files?.[0]; setErr("");
          if (!f) return;
          if (f.size > 20 * 1024 * 1024) { setErr("20MB以下の画像を選んでください"); return; }
          try { setData(await shrink(f)); setRemove(false); } catch { setErr("この画像は読み込めませんでした。JPEG・PNG を選んでください"); }
        }} /></label>
        {data && <button type="button" className="secondary" onClick={() => setData("")}>取り消す</button>}
        {current && !data && <label className="check"><input type="checkbox" name={`${name}.photoRemove`} checked={remove} onChange={(e) => setRemove(e.target.checked)} /> 写真を削除</label>}
      </div>
      {err && <div className="small" style={{ color: "var(--red)" }}>{err}</div>}
    </div>
  );
}
