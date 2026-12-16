# TEGETEGE リポジトリ

## PDF の出力ルール
- PDF に Type 3 フォントを入れない（家庭用・コンビニのプリンタで印刷できなくなる）。
- Chromium/Playwright の `page.pdf()` は、可変フォント（Google Fonts の Noto Sans/Serif JP）や CFF 系 OTF（Noto Sans/Serif CJK JP）を Type 3 で埋め込む。PDF を作るときは静的 TrueType（`@fontsource/noto-sans-jp` 等の woff2、IPA の .ttf）を `@font-face` で読み込む。
- 渡す前に `pdffonts <pdf> | grep "Type 3"` が空であることを確認する。
- 参考実装: kz-1220/ai-management の `92_tools/pdf/html2pdf.js`

## データベース（Supabase）のマイグレーション
- SQL をユーザーに SQL Editor で実行させない。`ops/supabase/migrations/` に追加したら `bash ops/scripts/migrate.sh` で本番に流す（未実行のものだけ順に実行し、`public.schema_migrations` に記録）。
- Supabase のアクセストークンは Claude のクラウド環境のネットワーク設定に保存済み（api.supabase.com に自動付与）。値をチャットやリポジトリに書かない。
- 流す前に `--dry-run` で未実行の一覧を確認する。データを消す・書き換える SQL は、流す前にユーザーの了承を取る。
