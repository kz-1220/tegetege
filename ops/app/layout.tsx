import "./globals.css";
import type { Metadata, Viewport } from "next";
import { isDemoMode } from "@/lib/store";
import { Noto_Sans_JP } from "next/font/google";

// 端末の日本語フォントに頼らず、LPと同じ Noto Sans JP を配信（中国語の字形で表示されないように）
const notoJP = Noto_Sans_JP({ weight: ["400", "600", "700"], display: "swap", preload: false, variable: "--font-jp" });

export const metadata: Metadata = { title: "TEGETEGE 受発注", robots: { index: false } };
export const viewport: Viewport = { width: "device-width", initialScale: 1 };
export const dynamic = "force-dynamic";

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ja" className={notoJP.variable}>
      <body>
        {isDemoMode() && (
          <div className="demo-banner">
            デモモード：サンプルデータを表示中（保存はメモリのみ・再起動で初期化）
            <a href="/admin">管理画面</a><a href="/kura">酒造ポータル</a><a href="/dev/simulate">LINEシミュレーター</a>
          </div>
        )}
        {children}
      </body>
    </html>
  );
}
