import type { NextConfig } from "next";
const nextConfig: NextConfig = {
  // 店舗写真（ブラウザで縮小済み）をフォームで送るため。Vercel の上限 4.5MB より小さく
  experimental: { serverActions: { bodySizeLimit: "4mb" } },
};
export default nextConfig;
