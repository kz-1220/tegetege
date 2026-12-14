-- 取扱店掲載: 店舗ごとの公式サイト掲載項目と写真の保存先
alter table shops
  add column if not exists display_name text not null default '',
  add column if not exists category text not null default '',
  add column if not exists photo_url text,
  add column if not exists instagram_url text not null default '',
  add column if not exists map_url text not null default '';

-- 店舗写真（公開読み取り。アップロードはサーバーの service_role のみ）
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('shop-photos', 'shop-photos', true, 3145728, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;
