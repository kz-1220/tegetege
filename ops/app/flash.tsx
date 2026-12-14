"use client";
import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";

/** 操作が成功したときの「保存しました」等（URLの ?done= を表示してURLからは消す） */
export function Flash() {
  const sp = useSearchParams();
  const [msg, setMsg] = useState("");
  useEffect(() => {
    const d = sp.get("done");
    if (!d) return;
    setMsg(d);
    const u = new URL(location.href);
    u.searchParams.delete("done");
    history.replaceState(history.state, "", u.pathname + u.search + u.hash);
    const t = setTimeout(() => setMsg(""), 6000);
    return () => clearTimeout(t);
  }, [sp]);
  if (!msg) return null;
  return <div className="notice" role="status" style={{ position: "sticky", top: 8, zIndex: 20 }}>✓ {msg}</div>;
}
