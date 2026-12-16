#!/usr/bin/env bash
# 本番の Supabase にマイグレーション（supabase/migrations/*.sql）を、まだのものだけ順に流す。
# 実行済みは public.schema_migrations に記録。Supabase Management API を使う。
#   SUPABASE_ACCESS_TOKEN … Supabase のアクセストークン（Claude のクラウド環境ではネットワーク側で自動付与）
#   SUPABASE_PROJECT_REF  … 既定は本番（tegetege）
# 使い方: bash scripts/migrate.sh        （--dry-run で流さず一覧だけ）
set -euo pipefail
cd "$(dirname "$0")/.."
REF="${SUPABASE_PROJECT_REF:-wcnnnufwkhuhqiwhmbje}"
TOKEN="${SUPABASE_ACCESS_TOKEN:-proxy-injected}"
DRY="${1:-}"

q() { # SQL を実行して JSON を返す。エラーなら止まる
  local body res
  body=$(python3 -c 'import json,sys;print(json.dumps({"query":sys.stdin.read()}))' <<<"$1")
  res=$(curl -sS -X POST "https://api.supabase.com/v1/projects/$REF/database/query" \
    -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" --data-binary "$body")
  if python3 -c 'import json,sys;d=json.loads(sys.argv[1]);sys.exit(0 if isinstance(d,list) else 1)' "$res"; then echo "$res"; else echo "SQLエラー: $res" >&2; exit 1; fi
}

q "create table if not exists public.schema_migrations (name text primary key, applied_at timestamptz not null default now()); alter table public.schema_migrations enable row level security;" >/dev/null

# 初回: この仕組みより前に SQL Editor で手で流した分（〜20261216）を実行済みとして記録
if [ "$(q "select count(*)::int as n from public.schema_migrations" | python3 -c 'import json,sys;print(json.load(sys.stdin)[0]["n"])')" = "0" ] \
  && [ "$(q "select count(*)::int as n from information_schema.tables where table_schema='public' and table_name='tastings'" | python3 -c 'import json,sys;print(json.load(sys.stdin)[0]["n"])')" = "1" ]; then
  for f in supabase/migrations/*.sql; do
    n=$(basename "$f"); [[ "$n" > "20261216999999" ]] && continue
    q "insert into public.schema_migrations(name) values ('$n') on conflict do nothing" >/dev/null
    echo "記録のみ（手で実行済み）: $n"
  done
fi

applied=$(q "select name from public.schema_migrations" | python3 -c 'import json,sys;print("\n".join(r["name"] for r in json.load(sys.stdin)))')
for f in supabase/migrations/*.sql; do
  n=$(basename "$f")
  grep -qxF "$n" <<<"$applied" && continue
  if [ "$DRY" = "--dry-run" ]; then echo "未実行: $n"; continue; fi
  echo "実行: $n"
  q "begin; $(cat "$f")
insert into public.schema_migrations(name) values ('$n'); commit;" >/dev/null
done
echo "完了"
