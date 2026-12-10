# TEGETEGE ブランドLP

「焼酎、はじめまして。」TEGETEGE のブランドLP（静的サイト / Vercel デプロイ）。

## 構成
- `index.html` … LP本体（レスポンシブ。960px 以上でPCレイアウト）。年齢確認ゲート（localStorage 記憶）を含む
- `css/style.css` … スタイル
- `images/` … 画像（WebP + JPEG フォールバック）。`og.jpg` は OGP 用 1200×630
- `favicon.svg` … ファビコン
- `vercel.json` … cleanUrls と画像キャッシュ設定

## 注意
- 酒類販売免許取得前のため、カート・購入ボタンは無効（2027年4月発売予定）
- 問い合わせは `mailto:info@tegetege.co.jp`、未作成ページは `#` リンク
- OGP の `og:image` は相対パス。本番ドメイン確定後に絶対URLへ変更すること

受発注システム（LINE注文・管理画面・酒造ポータル）は [`ops/`](ops/README.md) にあります（別Vercelプロジェクト、Root Directory = ops）。
