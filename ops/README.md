# TEGETEGE 受発注システム（ops）

TT株式会社が、飲食店からのLINE注文を受け付けて管理するシステムです（第1段階）。

## できること
- **LINE注文**: 飲食店がLINE公式アカウントに「720を6本、来週金曜までに」「いつもの1ケース」と送ると、Claude API（未設定時は正規表現）で解析し、Flexメッセージの「注文書」（単価・小計・送料・お届け予定、承認／修正ボタン）を返信します。
- **取引登録**: 未登録のユーザーには登録フォーム（署名付きリンク `/register?token=…`、`LIFF_ID` があればLIFF）を返信。会社名・カナ・代表者・担当者（電話・メール）・請求書送付先メール・適格請求書登録番号（任意・T+13桁）・振込名義カナ・月間取引予定数・店舗（複数可：住所・電話・配送先か・LP掲載可否）・取引条件／事業者／20歳以上の確認を入力 → 審査中 → 管理画面で「取引承認」→ ウェルカムLINE。
- **複数店舗**: 注文時に配送先店舗を選びます。「梅田店に6本」のように本文に店舗名があれば自動、なければFlexで店舗を尋ねます。
- **取引承認の特典**: 試飲用ボトル（既定 720ml×1本、設定で変更・取引先ごとにオフ可）を0円・入金済扱いの「試飲」注文として自動手配（通常と同じ振り分け）。LP掲載に同意した店舗は管理者が「掲載中」にすると `/api/public/stores`（店名・都道府県・市区町村のみ）に出ます。
- **請求書メール**: お客様の承認時に、適格請求書の内容をHTMLメールで請求書送付先へ送信（Resend、`RESEND_API_KEY` 未設定時はログ出力）。PDFは請求書ページをブラウザで印刷・保存（添付は未対応）。
- **仕込み計画（/admin/production）**: 仕込みバッチ（計画中 → 酒造へ発注済 → 仕込み中 → 完成・保管中 → 引取完了、引取期限 = 完成＋12か月）、6か月の需給（確定需要＋月間取引予定数×実現率、安全在庫、完成原酒＋仕込み中＋TT在庫）と推奨仕込み（リードタイム3か月・最小ロット1,000本）。推奨から仕込み発注書（書面・印刷可）を作成し、酒造ポータルで受諾。6か月予測を計算値から作って確定すると酒造ポータルに表示（印刷・PDF可）。引取期限が近い残量・不足月を警告。原酒はTT入荷・酒造の出荷時に引取期限の早い順に払い出し。
- **自動振り分け**（設定で変更可）
  - TT直送: 5ケース未満 かつ 大阪府。TT在庫内なら自動確定・在庫引当、超過なら「要確認」。
  - 酒造直送: 5ケース以上 または 大阪府以外。酒造への出荷指示になります（リードタイム21日）。
- **管理画面（/admin）**: 注文一覧・詳細（ステータス変更、ルート手動変更、要確認の分割、発送登録＋LINE通知）、顧客承認・編集、TT在庫（入荷登録・引当・利用可能）、配送スケジュール（リスト／カレンダー、ルート絞込）、月次集計と6か月予測、設定。
- **酒造ポータル（/kura）**: 出荷指示と6か月予測のみ表示（価格・売上・TT在庫は非表示）。発送日・伝票番号を登録するとお客様へLINE通知。
- **価格**: 720ml 1,980円（税抜）。2ケース（ケース換算）以上で商品代金10%引き、5ケース以上で送料無料。消費税10%は請求書ごとに1回計算・円未満切り捨て。1,800mlの価格（3,960円）と送料はサンプル。ケース数は「各商品の1ケースの本数」で換算（1,800ml 6本 = 1ケース）。
- **前払い（銀行振込）**: お客様が承認すると「入金待ち」になり、請求額・振込先・振込期限（希望配送日の7日前。7日以内の希望日は今日+7日以降に繰り下げ）・照合番号・請求書URL（適格請求書）をLINEで返信。在庫は承認時に確保し、発送（TT）や酒造への出荷指示は「入金確認済」になって初めて解放。期限2日前にリマインド、期限後は「期限切れ」（在庫解除・管理者通知、管理画面から期限延長可）。
- **法令対応**: 設定 `sales_enabled`（初期値オフ）。オフの間、LINEは「2027年4月受付開始予定」と返信し注文を作りません。商品を案内するメッセージには「20歳未満の者の飲酒は法律で禁止されています」を表示。

## デモ（認証情報なしで動きます）
```
cd ops
npm install
npm run dev
```
- http://localhost:3000/admin … 管理画面（サンプルデータ）
- http://localhost:3000/kura … 酒造ポータル（スマホ幅推奨）
- http://localhost:3000/dev/simulate … LINEシミュレーター。本番と同じ解析・振り分け処理で注文を作り、承認ボタンも押せます。

環境変数が未設定だとデモモード（メモリ保存・再起動で初期化）。サンプルデータには「サンプル」と表示されます。テスト: `npm test`

## 入金消込の方式（設定 > お支払い で切替）
| 方式 | 消込 | 必要なもの | 向き |
|---|---|---|---|
| `manual` 手動（既定） | 入金・消込画面の「入金待ち」一覧で振込名義・金額を検索し、行ごとに「入金確認」 | なし | 当面の運用 |
| `csv` CSV取込 | 入金・消込画面で銀行の入出金明細CSVを取り込むと自動照合 | 普段の銀行口座 | すぐ始められる。取込は1日1回程度の手作業 |
| `gmo_aozora` GMOあおぞらネット銀行 | 顧客別の振込入金口座（バーチャル口座）への入金通知を `/api/payments/gmo` で受けて自動消込 | 法人口座・API契約、`GMO_WEBHOOK_SECRET` / `GMO_ALLOWED_IPS` | 完全自動・手数料が安い。**通知仕様は未確認（コード内TODO）** |
| `stripe_bank_transfer` Stripe 銀行振込 | 注文ごとに PaymentIntent（jp_bank_transfer）を作成し、顧客別口座への入金を Webhook `/api/payments/stripe` で自動消込 | Stripeアカウント、`STRIPE_SECRET_KEY` / `STRIPE_WEBHOOK_SECRET` | 最も早く完全自動化できる。Stripe手数料あり |

照合ルール: ①バーチャル口座番号が一致 → その顧客の古い未入金注文から、合計が入金額と一致する分を消込 ②振込依頼人名に照合番号（例「1023 タナカショクドウ」）＋登録カナ名義＋金額一致 ③照合番号なしでも名義一致・同額の未入金が1件なら消込。一部入金・過入金・不明は「要確認」に入り、画面から注文に充当できます。

切替手順: 管理画面 > 設定 > 入金消込の方式 を選んで保存。Stripe は Webhook のイベント `payment_intent.succeeded` と `payment_intent.partially_funded` を `https://<本番ドメイン>/api/payments/stripe` に登録。GMOは契約後に仕様書で `lib/payments/gmo.ts` を調整し、顧客ごとに振込入金口座を発番して顧客画面の「バーチャル口座番号」に登録。

日次ジョブ（リマインド・期限切れ）は `ops/vercel.json` の Cron が毎日 9:00（JST）に `/api/cron/payments` を呼びます。Vercel の環境変数に `CRON_SECRET` を設定してください。

## 月次実績CSV（資金繰り表との連携）
Googleスプレッドシートの資金繰りタブに実績を取り込むためのCSVです。セルに次の式を入れます。
```
=IMPORTDATA("https://<opsのドメイン>/api/export/monthly.csv?key=<EXPORT_KEY>")
```
- 列: `month,units,sales_ex_tax,orders`（月は `YYYY/MM`、入金確認日の月で集計）
- `units`: 720ml換算本数（容量比で 1,800ml = 2.5本。仕込み計画と同じ換算。月ごとに四捨五入）
- `sales_ex_tax`: 商品代金（税抜）− 割引。送料・消費税は含みません
- `orders`: 件数。入金確認済以降の注文のみで、試飲（0円）・キャンセル・期限切れは除外
- Vercel の環境変数 `EXPORT_KEY` が一致しないと 403。デモモードで未設定ならサンプルを返します

## 本番セットアップ
### 1. LINE
1. [LINE Official Account Manager](https://manager.line.biz/) で公式アカウントを作成。
2. 設定 > Messaging API で「Messaging APIを利用する」→ プロバイダーを選択。
3. [LINE Developers](https://developers.line.biz/console/) でチャネルを開き、
   - チャネル基本設定の「チャネルシークレット」→ `LINE_CHANNEL_SECRET`
   - Messaging API設定の「チャネルアクセストークン（長期）」を発行 → `LINE_CHANNEL_ACCESS_TOKEN`
   - Webhook URL に `https://<本番ドメイン>/api/line/webhook` を設定し「Webhookの利用」をオン（Vercelデプロイ後に「検証」）。
4. Official Account Manager の応答設定で「応答メッセージ」をオフ、「Webhook」をオン。

### 2. Supabase
1. https://supabase.com でプロジェクトを作成（リージョン: Tokyo）。
2. `supabase/migrations/` のSQLをファイル名の順に実行。`bash scripts/migrate.sh` で未実行のものだけを流せます（Supabase のアクセストークンが必要。実行済みは `schema_migrations` に記録）。
3. Project Settings > API から URL・anon key・service_role key を控える。

### 3. Vercel
1. 新規プロジェクトでこのリポジトリを選択し、**Root Directory を `ops`** にする。
2. Environment Variables に `.env.example` の項目を設定（必須: LINE・Supabase・`APP_BASE_URL`・`CRON_SECRET`。Stripe/GMO は使う場合のみ）。
3. デプロイ後、LINEのWebhook URLを「検証」。

### 4. ユーザー作成（管理者・酒造）
1. Supabase > Authentication > Users > Add user でメールとパスワードを登録。
2. SQL Editor で役割を付与:
```sql
insert into profiles (id, role, display_name)
select id, 'admin', 'TT管理者' from auth.users where email = 'admin@example.com';
insert into profiles (id, role, display_name)
select id, 'kura', '酒造' from auth.users where email = 'kura@example.com';
```
3. `/login` からログイン（管理者は /admin、酒造は /kura へ）。

### 5. 販売開始時（免許取得後）
管理画面 > 設定で価格・送料・振込先・インボイス登録番号（T［　］を正式番号に）を確認し、「LINEからの注文受付を有効にする」をオン。

## 第2段階の候補
ログインのトークン自動更新、請求書・納品書のPDF化、GMOあおぞらAPIの正式仕様での接続と口座自動発番、過入金の返金・次回充当の管理、予測のメール送付、在庫の棚卸し・ロット管理、操作履歴、Supabaseでの統合テスト。
