-- 公式サイトのお問い合わせ（フォーム）。迷惑・営業と判定したものも記録（メール通知はしない）
create table if not exists inquiries (
  id uuid primary key,
  created_at timestamptz not null default now(),
  category text not null,
  name text not null,
  company text not null default '',
  email text not null,
  phone text not null default '',
  message text not null,
  status text not null default '新規' check (status in ('新規', '対応済み', '営業・迷惑')),
  spam_reason text not null default '',
  ip_hash text not null default '',
  user_agent text not null default '',
  mailed boolean not null default false,
  admin_note text not null default ''
);
create index if not exists inquiries_created_idx on inquiries(created_at desc);
create index if not exists inquiries_ip_idx on inquiries(ip_hash, created_at desc);
alter table inquiries enable row level security;
