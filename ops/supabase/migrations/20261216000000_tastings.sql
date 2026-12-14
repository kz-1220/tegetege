-- 試飲の申込（注文・取引登録とは別の流れ）。到着から1週間連絡がなければフォローのLINEを自動送信
create table if not exists tastings (
  id uuid primary key,
  line_user_id text,
  customer_id uuid references customers(id) on delete set null,
  shop_name text not null,
  category text not null default '',
  contact_name text not null default '',
  phone text not null default '',
  postal_code text not null default '',
  prefecture text not null default '',
  address text not null default '',
  note text not null default '',
  items jsonb not null default '[]',
  status text not null default '申込' check (status in ('申込', '発送準備', '発送済', '連絡あり', 'フォロー済', '見送り')),
  source text not null default 'LINE' check (source in ('LINE', '管理画面')),
  ship_date date,
  tracking_no text not null default '',
  arrival_date date,
  customer_messaged_at timestamptz,
  followup_sent_at timestamptz,
  admin_note text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists tastings_line_user_idx on tastings(line_user_id);
alter table tastings enable row level security;
