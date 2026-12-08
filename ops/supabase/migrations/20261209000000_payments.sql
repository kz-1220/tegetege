-- 価格（税抜・割引・消費税）と前払い（振込）・入金消込
alter type order_status add value if not exists '入金待ち';
alter type order_status add value if not exists '期限切れ';
alter type order_status add value if not exists '入金確認済';
-- '確定' は以後使用しない（enum値は削除できないため残す）

alter table customers
  add column kana_name text not null default '',
  add column virtual_account text unique,
  add column stripe_customer_id text;

alter table orders
  add column discount integer not null default 0,
  add column tax integer not null default 0,
  add column pay_ref text,
  add column payment_deadline date,
  add column paid_amount integer not null default 0,
  add column paid_at timestamptz,
  add column reminder_sent_at timestamptz,
  add column stripe_payment_intent_id text unique;
create unique index orders_pay_ref_idx on orders(pay_ref);

create type bank_tx_status as enum ('照合済み', '要確認', '対応済み');
create table bank_transactions (
  id uuid primary key default gen_random_uuid(),
  provider text not null,
  external_id text,
  date date not null,
  amount integer not null,
  payer_name text not null default '',
  virtual_account text,
  status bank_tx_status not null,
  reason text not null default '',
  matched_order_ids uuid[] not null default '{}',
  created_at timestamptz not null default now(),
  unique (provider, external_id)
);
alter table bank_transactions enable row level security;
create policy admin_all on bank_transactions for all using (current_app_role() = 'admin') with check (current_app_role() = 'admin');
-- 酒造ロールにはポリシーなし（入金情報は見せない）
-- 出荷指示は入金確認後にのみ作成されるため、酒造には未入金の注文は表示されない
