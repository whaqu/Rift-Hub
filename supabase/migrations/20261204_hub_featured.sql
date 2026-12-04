-- 허브 "추천 게임" 1개 (어드민이 hub-admin 함수의 feature 동작으로 설정, 누구나 hub_get_featured()로 읽기)
create table if not exists public.hub_featured (
  id int primary key check (id = 1),
  game_id text not null check (game_id ~ '^[A-Za-z0-9_-]{1,64}$'),
  updated_at timestamptz not null default now()
);
alter table public.hub_featured enable row level security;

create or replace function public.hub_get_featured()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select game_id from public.hub_featured where id = 1
$$;

revoke all on function public.hub_get_featured() from public;
grant execute on function public.hub_get_featured() to anon, authenticated;
