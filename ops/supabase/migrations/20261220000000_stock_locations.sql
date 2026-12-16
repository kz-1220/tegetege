-- 在庫を場所別に（酒造・福岡・大阪）。今までの記録は大阪の倉庫として扱う
alter table stock_receipts add column if not exists location text not null default '大阪' check (location in ('酒造', '福岡', '大阪'));
alter table stock_receipts add column if not exists transfer_id uuid;

-- 場所の間の移動（予定 → 発送済み → 到着）
create table if not exists stock_transfers (
  id uuid primary key,
  from_location text not null check (from_location in ('酒造', '福岡', '大阪')),
  to_location text not null check (to_location in ('酒造', '福岡', '大阪')),
  items jsonb not null,
  planned_date date not null,
  arrival_date date,
  status text not null default '予定' check (status in ('予定', '発送済み', '到着', 'キャンセル')),
  shipped_on date,
  arrived_on date,
  note text not null default '',
  created_at timestamptz not null default now()
);
create index if not exists stock_transfers_planned_idx on stock_transfers(planned_date desc);
alter table stock_transfers enable row level security;

-- 注文：お届け希望の時間帯（仮）と、TT直送の出荷元
alter table orders add column if not exists desired_time text;
alter table orders add column if not exists ship_from text check (ship_from in ('福岡', '大阪'));
