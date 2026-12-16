"use client";
import { useEffect } from "react";

/**
 * 画面の途中でエラーが起きたとき。新しい版に切り替わった直後（デプロイ直後）の読み込みエラーは、
 * 1回だけ自動で再読み込みする。それ以外は再読み込みボタンを出す。
 */
export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const stale = /ChunkLoadError|Loading chunk|Failed to find Server Action|dynamically imported module/i.test(`${error.name} ${error.message}`);
  useEffect(() => {
    console.error(error);
    if (!stale) return;
    try {
      if (sessionStorage.getItem("ops-reloaded") === location.pathname) return;
      sessionStorage.setItem("ops-reloaded", location.pathname);
    } catch { /* ブラウザの保存が使えない場合も再読み込みはする */ }
    location.reload();
  }, [error, stale]);
  return (
    <div style={{ maxWidth: 520, margin: "60px auto", padding: 16 }}>
      <h1 style={{ fontSize: 20 }}>画面を表示できませんでした</h1>
      <p>{stale ? "システムが新しい版に更新されました。再読み込みしてください。" : "一時的なエラーです。再読み込みしても直らない場合は、この画面と操作した内容を管理者に伝えてください。"}</p>
      {error.digest && <p className="small muted">エラー番号: {error.digest}</p>}
      <p style={{ display: "flex", gap: 8 }}>
        <button onClick={() => location.reload()}>再読み込み</button>
        <button className="secondary" onClick={() => reset()}>もう一度表示</button>
      </p>
    </div>
  );
}
