-- TEGETEGE 受発注システム（ops）初期スキーマ
-- アプリのサーバー側は service role で接続する。RLS は管理画面以外（直接API・将来のクライアント接続）からの保護。

create type app_role as enum ('admin', 'kura');
create type order_status as enum ('下書き','承認待ち','確定','要確認','出荷待ち','発送済み','納品済み','キャンセル');
create type order_route as enum ('TT','KURA');
create type product_code as enum ('720','1800');
create type instruction_status as enum ('未発送','発送済み','キャンセル');

create table profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  role app_role not null,
  display_name text not null default '',
  created_at timestamptz not null default now()
);

create table app_settings (
  id smallint primary key default 1 check (id = 1),
  value jsonb not null,
  updated_at timestamptz not null default now()
);

create table customers (
  id uuid primary key default gen_random_uuid(),
  line_user_id text unique,
  store_name text not null,
  contact_name text not null default '',
  phone text not null default '',
  postal_code text not null default '',
  address text not null default '',
  is_business boolean not null default false,
  is_adult_confirmed boolean not null default false,
  approved boolean not null default false,
  usual_items jsonb not null default '[]',
  note text not null default '',
  created_at timestamptz not null default now()
);

create table orders (
  id uuid primary key default gen_random_uuid(),
  order_no text not null unique,
  customer_id uuid not null references customers(id),
  items jsonb not null,
  desired_date date,
  estimated_date date,
  route order_route not null,
  route_overridden boolean not null default false,
  status order_status not null default '下書き',
  stock_reserved boolean not null default false,
  subtotal integer not null default 0,
  shipping_fee integer not null default 0,
  total integer not null default 0,
  source_text text not null default '',
  parser text not null default 'manual',
  ship_date date,
  tracking_no text,
  admin_note text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index orders_status_idx on orders(status);
create index orders_customer_idx on orders(customer_id);

-- 酒造向け出荷指示。価格・売上は持たない。
create table shipping_instructions (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null unique references orders(id) on delete cascade,
  delivery_note_ref text not null,
  ship_to_name text not null,
  ship_to_address text not null,
  ship_to_phone text not null,
  items jsonb not null,
  requested_date date,
  status instruction_status not null default '未発送',
  shipped_on date,
  tracking_no text,
  created_at timestamptz not null default now()
);

create table stock_receipts (
  id uuid primary key default gen_random_uuid(),
  product product_code not null,
  quantity integer not null check (quantity <> 0),
  received_on date not null,
  note text not null default '',
  created_at timestamptz not null default now()
);

create table forecasts (
  month text not null check (month ~ '^\d{4}-\d{2}$'),
  product product_code not null,
  quantity integer not null default 0 check (quantity >= 0),
  updated_at timestamptz not null default now(),
  primary key (month, product)
);

create table message_log (
  id uuid primary key default gen_random_uuid(),
  to_user text not null,
  kind text not null,
  text text not null,
  flex jsonb,
  created_at timestamptz not null default now()
);

-- ロール判定
create or replace function public.current_app_role() returns app_role
language sql stable security definer set search_path = public as
$$ select role from profiles where id = auth.uid() $$;

alter table profiles enable row level security;
alter table app_settings enable row level security;
alter table customers enable row level security;
alter table orders enable row level security;
alter table shipping_instructions enable row level security;
alter table stock_receipts enable row level security;
alter table forecasts enable row level security;
alter table message_log enable row level security;

-- 自分のプロフィールは読める
create policy profiles_self on profiles for select using (id = auth.uid());
create policy profiles_admin on profiles for all using (current_app_role() = 'admin') with check (current_app_role() = 'admin');

-- 管理者: 全テーブル全操作
create policy admin_all on app_settings for all using (current_app_role() = 'admin') with check (current_app_role() = 'admin');
create policy admin_all on customers for all using (current_app_role() = 'admin') with check (current_app_role() = 'admin');
create policy admin_all on orders for all using (current_app_role() = 'admin') with check (current_app_role() = 'admin');
create policy admin_all on shipping_instructions for all using (current_app_role() = 'admin') with check (current_app_role() = 'admin');
create policy admin_all on stock_receipts for all using (current_app_role() = 'admin') with check (current_app_role() = 'admin');
create policy admin_all on forecasts for all using (current_app_role() = 'admin') with check (current_app_role() = 'admin');
create policy admin_all on message_log for all using (current_app_role() = 'admin') with check (current_app_role() = 'admin');

-- 酒造: 出荷指示の閲覧と発送登録、6か月予測の閲覧のみ。
-- orders / customers / stock_receipts / app_settings（価格・在庫）にはポリシーがないためアクセス不可。
create policy kura_read on shipping_instructions for select using (current_app_role() = 'kura');
create policy kura_ship on shipping_instructions for update
  using (current_app_role() = 'kura') with check (current_app_role() = 'kura');
create policy kura_read on forecasts for select using (current_app_role() = 'kura');

-- 酒造が更新できる列を発送情報に限定
revoke update on shipping_instructions from authenticated;
grant update (status, shipped_on, tracking_no) on shipping_instructions to authenticated;
