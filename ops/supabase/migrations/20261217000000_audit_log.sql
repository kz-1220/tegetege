-- 作業ログ: 管理画面・酒造ポータル・お客様・自動処理の操作をすべて記録（削除した内容も detail に残す）
create table if not exists audit_log (
  id uuid primary key,
  at timestamptz not null default now(),
  actor text not null default '',
  role text not null default '',
  action text not null,
  summary text not null default '',
  detail jsonb
);
create index if not exists audit_log_at_idx on audit_log(at desc);
alter table audit_log enable row level security;
