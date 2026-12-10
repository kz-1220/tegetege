# TEGETEGE リポジトリ

## PDF の出力ルール
- PDF に Type 3 フォントを入れない（家庭用・コンビニのプリンタで印刷できなくなる）。
- Chromium/Playwright の `page.pdf()` は、可変フォント（Google Fonts の Noto Sans/Serif JP）や CFF 系 OTF（Noto Sans/Serif CJK JP）を Type 3 で埋め込む。PDF を作るときは静的 TrueType（`@fontsource/noto-sans-jp` 等の woff2、IPA の .ttf）を `@font-face` で読み込む。
- 渡す前に `pdffonts <pdf> | grep "Type 3"` が空であることを確認する。
- 参考実装: kz-1220/ai-management の `92_tools/pdf/html2pdf.js`
