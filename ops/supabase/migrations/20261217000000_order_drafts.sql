-- LINEの対話で集める注文の下書き（取引先ごとに1件。24時間で破棄はアプリ側で判定）
create table if not exists order_drafts (
  customer_id uuid primary key references customers(id) on delete cascade,
  data jsonb not null,
  updated_at timestamptz not null default now()
);
alter table order_drafts enable row level security;

-- 登録店舗以外の届け先（お客様がLINEで指定した住所）
alter table orders add column if not exists ship_to_address text;

-- 支払条件: 初回は前払い、入金確認後は後払い（月末締め・翌月末払い）
alter table customers add column if not exists postpay_enabled boolean not null default false;
alter table orders add column if not exists postpay boolean not null default false;

-- 送料: 1配送30本以上は無料、未満は実費見積り
alter type order_status add value if not exists '送料見積り待ち';
alter table orders add column if not exists shipping_quote integer;
