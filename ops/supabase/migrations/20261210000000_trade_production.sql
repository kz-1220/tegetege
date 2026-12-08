-- 取引登録（会社＋複数店舗）・特典（試飲・LP掲載）・仕込み計画

alter table customers
  add column company_kana text not null default '',
  add column representative text not null default '',
  add column contact_email text not null default '',
  add column billing_email text not null default '',
  add column invoice_reg_no text not null default '' check (invoice_reg_no = '' or invoice_reg_no ~ '^T[0-9]{13}$'),
  add column monthly_volume integer not null default 0 check (monthly_volume >= 0),
  add column terms_agreed_at timestamptz,
  add column tasting_enabled boolean not null default true,
  add column tasting_order_id uuid;

create table shops (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references customers(id) on delete cascade,
  name text not null,
  postal_code text not null default '',
  prefecture text not null default '',
  address text not null default '',
  phone text not null default '',
  is_delivery boolean not null default true,
  listing_consent boolean not null default false,
  listed boolean not null default false,
  created_at timestamptz not null default now()
);
create index shops_customer_idx on shops(customer_id);

-- 既存の顧客（1社1店舗）を店舗へ移行
insert into shops (customer_id, name, postal_code, prefecture, address, phone, is_delivery)
select id, store_name, postal_code,
       coalesce(substring(address from '^(東京都|北海道|(?:京都|大阪)府|.{2,3}県)'), ''),
       regexp_replace(address, '^(東京都|北海道|(?:京都|大阪)府|.{2,3}県)', ''),
       phone, true
from customers;

alter table orders
  add column kind text not null default '通常' check (kind in ('通常', '試飲')),
  add column shop_id uuid references shops(id);

create type batch_status as enum ('計画中', '酒造へ発注済', '仕込み中', '完成・保管中', '引取完了');
create table batches (
  id uuid primary key default gen_random_uuid(),
  batch_no text not null unique,
  planned_date date not null,
  expected_completion date not null,
  bottles integer not null check (bottles > 0), -- 720ml換算
  status batch_status not null default '計画中',
  completed_on date,
  take_back_deadline date,
  remaining integer not null default 0 check (remaining >= 0),
  order_issued_at timestamptz,
  kura_accepted_at timestamptz,
  note text not null default '',
  created_at timestamptz not null default now()
);

alter table shops enable row level security;
alter table batches enable row level security;
create policy admin_all on shops for all using (current_app_role() = 'admin') with check (current_app_role() = 'admin');
create policy admin_all on batches for all using (current_app_role() = 'admin') with check (current_app_role() = 'admin');
-- 酒造: 発注済み以降の仕込みを閲覧し、受諾日時のみ更新できる
create policy kura_read on batches for select using (current_app_role() = 'kura' and status <> '計画中');
create policy kura_accept on batches for update using (current_app_role() = 'kura' and status <> '計画中') with check (current_app_role() = 'kura');
revoke update on batches from authenticated;
grant update (kura_accepted_at) on batches to authenticated;
-- 公開API（/api/public/stores）はサーバーが service role で読み、同意済み・掲載中の店舗の店名と地域のみ返す
