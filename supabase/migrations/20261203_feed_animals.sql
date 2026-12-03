-- ============================================================================
-- Rift Hub 공유 DB 네이밍 규칙 (public 스키마, 접두사로 게임 구분)
--   hub_*              : 허브 공용 (게임 목록, 어드민, 기기 식별 등)
--   <slug>_*           : 게임 전용. slug의 '-'는 '_'로 (feed-animals → feed_animals_*)
--                        테이블/함수 모두 같은 접두사. 예) feed_animals_players, feed_animals_sync()
-- 모든 테이블은 RLS 켜고 정책 없음 → 클라이언트는 테이블에 직접 접근 불가.
-- 읽기/쓰기는 security definer RPC(기기 토큰으로 본인 확인)로만 한다.
-- ============================================================================

-- 허브 공용: 기기 식별 (로그인 없이 localStorage 토큰의 해시만 저장)
create table if not exists public.hub_devices (
  id uuid primary key default gen_random_uuid(),
  token_hash bytea not null unique,
  created_at timestamptz not null default now()
);
alter table public.hub_devices enable row level security;
comment on table public.hub_devices is 'Rift Hub 공용: 기기 토큰 해시. 모든 게임이 공유.';

-- 토큰 → device id (내부용, 클라이언트 실행 불가)
create or replace function public.hub_device_id(p_token text, p_create boolean)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_hash bytea;
  v_id uuid;
begin
  if p_token is null or char_length(p_token) < 32 or char_length(p_token) > 128 then
    return null;
  end if;
  v_hash := sha256(convert_to(p_token, 'utf8'));
  select id into v_id from public.hub_devices where token_hash = v_hash;
  if v_id is null and p_create then
    insert into public.hub_devices (token_hash) values (v_hash)
    on conflict (token_hash) do nothing;
    select id into v_id from public.hub_devices where token_hash = v_hash;
  end if;
  return v_id;
end;
$$;
revoke all on function public.hub_device_id(text, boolean) from public, anon, authenticated;

-- ───────── feed-animals ─────────
-- 동물별 기본 수익 (games/feed-animals/data.js 의 baseIncome 과 동일해야 함)
create table if not exists public.feed_animals_animals (
  id text primary key,
  base_income bigint not null
);
alter table public.feed_animals_animals enable row level security;
insert into public.feed_animals_animals (id, base_income) values
('bunny',1),('frog',3),('fox',6),('deer',15),('meerkat',7),('zebra',18),('giraffe',42),('lion',105),
('lizard',49),('fennec',123),('camel',294),('vulture',735),('parrot',343),('monkey',858),('leopard',2058),
('elephant',5145),('penguin',2401),('arcticfox',6003),('reindeer',14406),('polarbear',36015),
('salamander',16807),('lavaturtle',42018),('firebird',100842),('babydragon',252105),('crystalbat',117649),
('crystaldeer',294123),('crystalwolf',705894),('golem',1764735),('starbunny',823543),('moonowl',2058858),
('galaxylion',4941258),('cosmicdragon',12353145)
on conflict (id) do update set base_income = excluded.base_income;

create table if not exists public.feed_animals_players (
  device_id uuid primary key references public.hub_devices(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 12),
  save jsonb not null,
  earned numeric not null default 0 check (earned >= 0),
  level integer not null default 1 check (level >= 1),
  best_dist integer not null default 0 check (best_dist between 0 and 1495),
  income_rate numeric not null default 0,
  flagged boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists feed_animals_players_name_key
  on public.feed_animals_players (lower(name));
create index if not exists feed_animals_players_earned_idx on public.feed_animals_players (earned desc) where not flagged;
create index if not exists feed_animals_players_level_idx on public.feed_animals_players (level desc) where not flagged;
create index if not exists feed_animals_players_dist_idx on public.feed_animals_players (best_dist desc) where not flagged;
alter table public.feed_animals_players enable row level security;

-- 저장 불러오기
create or replace function public.feed_animals_load(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_dev uuid := public.hub_device_id(p_token, false);
  r record;
begin
  if v_dev is null then return null; end if;
  select name, save into r from public.feed_animals_players where device_id = v_dev;
  if not found then return null; end if;
  return jsonb_build_object('name', r.name, 'save', r.save);
end;
$$;

-- 저장 + 랭킹 갱신 (서버 검증 포함)
create or replace function public.feed_animals_sync(p_token text, p_name text, p_save jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_dev uuid;
  v_name text := btrim(coalesce(p_name, ''));
  prev record;
  v_slots int;
  v_rate numeric;
  v_earned numeric;
  v_level int;
  v_dist int;
  v_bad int;
  v_elapsed numeric;
  v_allowed numeric;
  v_flag boolean := false;
begin
  if char_length(v_name) < 1 or char_length(v_name) > 12 then
    return jsonb_build_object('ok', false, 'error', 'bad_name');
  end if;
  if p_save is null or jsonb_typeof(p_save) <> 'object' or pg_column_size(p_save) > 300000
     or jsonb_typeof(p_save->'animals') <> 'array' or jsonb_array_length(p_save->'animals') > 3000 then
    return jsonb_build_object('ok', false, 'error', 'bad_save');
  end if;

  begin
    v_slots  := (p_save->>'slots')::int;
    v_earned := (p_save->>'earned')::numeric;
    v_level  := (p_save->>'level')::int;
    v_dist   := floor((p_save->>'bestDist')::numeric)::int;
  exception when others then
    return jsonb_build_object('ok', false, 'error', 'bad_save');
  end;
  if v_slots not between 6 and 30 or v_earned < 0 or v_level < 1 or v_dist < 0 or v_dist > 1495 then
    return jsonb_build_object('ok', false, 'error', 'bad_save');
  end if;

  -- 동물 목록 검증 (존재하는 id, 크기 0~4, 변이 0~5)
  select count(*) into v_bad
  from jsonb_to_recordset(p_save->'animals') as x(id text, size int, mut int)
  left join public.feed_animals_animals a on a.id = x.id
  where a.id is null or x.size is null or x.size not between 0 and 4
     or x.mut is null or x.mut not between 0 and 5;
  if v_bad > 0 then
    return jsonb_build_object('ok', false, 'error', 'bad_save');
  end if;

  -- 기지에 배치되는 상위 N마리의 초당 수익
  select coalesce(sum(inc), 0) into v_rate from (
    select a.base_income
           * (array[1, 1.5, 2.5, 5, 12])[x.size + 1]
           * (array[1, 1.5, 2.5, 4, 8, 16])[x.mut + 1] as inc
    from jsonb_to_recordset(p_save->'animals') as x(id text, size int, mut int)
    join public.feed_animals_animals a on a.id = x.id
    order by inc desc
    limit v_slots
  ) t;

  v_dev := public.hub_device_id(p_token, true);
  if v_dev is null then
    return jsonb_build_object('ok', false, 'error', 'bad_token');
  end if;

  select * into prev from public.feed_animals_players where device_id = v_dev for update;

  if found then
    v_elapsed := extract(epoch from (now() - prev.updated_at));
    -- 너무 잦은 호출은 무시 (이름 변경은 항상 처리)
    if v_elapsed < 3 and lower(prev.name) = lower(v_name) then
      return jsonb_build_object('ok', true, 'skipped', true);
    end if;
    -- 총 수익 증가량 한도: (경과 시간, 오프라인 최대 12시간) × 수익률
    v_allowed := (least(v_elapsed, 43200) + 30) * greatest(prev.income_rate, v_rate) * 1.1 + 100;
    if v_earned > prev.earned + v_allowed then
      v_flag := true;
    end if;
    begin
      update public.feed_animals_players set
        name = v_name,
        save = p_save,
        income_rate = v_rate,
        flagged = prev.flagged or v_flag,
        earned = case when v_flag then prev.earned else greatest(prev.earned, v_earned) end,
        level = greatest(prev.level, v_level),
        best_dist = greatest(prev.best_dist, v_dist),
        updated_at = now()
      where device_id = v_dev;
    exception when unique_violation then
      return jsonb_build_object('ok', false, 'error', 'name_taken');
    end;
  else
    begin
      insert into public.feed_animals_players (device_id, name, save, earned, level, best_dist, income_rate)
      values (v_dev, v_name, p_save, v_earned, v_level, v_dist, v_rate);
    exception when unique_violation then
      return jsonb_build_object('ok', false, 'error', 'name_taken');
    end;
  end if;
  return jsonb_build_object('ok', true, 'flagged', v_flag);
end;
$$;

-- 랭킹 조회: 항목별 상위 20 + 내 순위
create or replace function public.feed_animals_leaderboard(p_token text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_dev uuid := public.hub_device_id(p_token, false);
  v_rows jsonb;
  v_me jsonb := null;
  v_total int;
  me record;
begin
  select count(*) into v_total from public.feed_animals_players where not flagged;

  select coalesce(jsonb_agg(distinct jsonb_build_object(
           'name', name, 'earned', earned, 'level', level, 'bestDist', best_dist)), '[]'::jsonb)
  into v_rows
  from (
    (select * from public.feed_animals_players where not flagged order by earned desc limit 20)
    union
    (select * from public.feed_animals_players where not flagged order by level desc limit 20)
    union
    (select * from public.feed_animals_players where not flagged order by best_dist desc limit 20)
  ) top;

  if v_dev is not null then
    select * into me from public.feed_animals_players where device_id = v_dev;
    if found then
      v_me := jsonb_build_object(
        'name', me.name, 'earned', me.earned, 'level', me.level, 'bestDist', me.best_dist,
        'rankEarned', (select count(*) + 1 from public.feed_animals_players where not flagged and earned > me.earned),
        'rankLevel', (select count(*) + 1 from public.feed_animals_players where not flagged and level > me.level),
        'rankDist', (select count(*) + 1 from public.feed_animals_players where not flagged and best_dist > me.best_dist)
      );
    end if;
  end if;
  return jsonb_build_object('rows', v_rows, 'total', v_total, 'me', v_me);
end;
$$;

-- 진행 초기화 (본인 기록과 랭킹 삭제)
create or replace function public.feed_animals_reset(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_dev uuid := public.hub_device_id(p_token, false);
begin
  if v_dev is not null then
    delete from public.feed_animals_players where device_id = v_dev;
  end if;
  return jsonb_build_object('ok', true);
end;
$$;

revoke all on function public.feed_animals_load(text) from public;
revoke all on function public.feed_animals_sync(text, text, jsonb) from public;
revoke all on function public.feed_animals_leaderboard(text) from public;
revoke all on function public.feed_animals_reset(text) from public;
grant execute on function public.feed_animals_load(text) to anon, authenticated;
grant execute on function public.feed_animals_sync(text, text, jsonb) to anon, authenticated;
grant execute on function public.feed_animals_leaderboard(text) to anon, authenticated;
grant execute on function public.feed_animals_reset(text) to anon, authenticated;
