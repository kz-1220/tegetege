# TEGETEGE 受発注システム（ops）

TT株式会社が、飲食店からのLINE注文を受け付けて管理するシステムです（第1段階）。

## できること
- **LINE注文**: 飲食店がLINE公式アカウントに「720を6本、来週金曜までに」「いつもの1ケース」と送ると、Claude API（未設定時は正規表現）で解析し、Flexメッセージの「注文書」（単価・小計・送料・お届け予定、承認／修正ボタン）を返信します。
- **新規登録**: 未登録のユーザーには登録案内を返信。「登録」メッセージ →「事業者であること・20歳以上」を確認ボタンで申請 → 管理者が承認。
- **自動振り分け**（設定で変更可）
  - TT直送: 5ケース未満 かつ 大阪府。TT在庫内なら自動確定・在庫引当、超過なら「要確認」。
  - 酒造直送: 5ケース以上 または 大阪府以外。酒造への出荷指示になります（リードタイム21日）。
- **管理画面（/admin）**: 注文一覧・詳細（ステータス変更、ルート手動変更、要確認の分割、発送登録＋LINE通知）、顧客承認・編集、TT在庫（入荷登録・引当・利用可能）、配送スケジュール（リスト／カレンダー、ルート絞込）、月次集計と6か月予測、設定。
- **酒造ポータル（/kura）**: 出荷指示と6か月予測のみ表示（価格・売上・TT在庫は非表示）。発送日・伝票番号を登録するとお客様へLINE通知。
- **法令対応**: 設定 `sales_enabled`（初期値オフ）。オフの間、LINEは「2027年3月受付開始予定」と返信し注文を作りません。商品を案内するメッセージには「20歳未満の者の飲酒は法律で禁止されています」を表示。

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
2. SQL Editor で `supabase/migrations/20261208000000_init.sql` を実行（または `supabase db push`）。
3. Project Settings > API から URL・anon key・service_role key を控える。

### 3. Vercel
1. 新規プロジェクトでこのリポジトリを選択し、**Root Directory を `ops`** にする。
2. Environment Variables に `.env.example` の7項目を設定（`APP_BASE_URL` は本番URL）。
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
管理画面 > 設定で価格・送料（初期値はサンプル）を確認し、「LINEからの注文受付を有効にする」をオン。

## 第2段階の候補
ログインのトークン自動更新、納品書PDF発行、予測のメール送付、在庫の棚卸し・ロット管理、操作履歴、Supabaseでの統合テスト。
