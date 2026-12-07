-- 계정당 동시 접속 1개 + 리프트 토큰(퀘스트 보상)
-- 1) 같은 계정으로 다른 기기에서 로그인하면 기존 세션은 즉시 무효가 되고, 그 기기는 hub_me 에서 {kicked:true} 를 받는다.
-- 2) 리프트 토큰: 퀘스트 목록(hub_quests) / 판 시작 기록(hub_runs) / 지급·사용 장부(hub_token_ledger).
--    보상 판정은 전부 서버. 클라이언트가 보낸 점수는 "서버가 기록한 판 시작 시각 + 최소 소요 시간"으로 검증한다.
--    퀘스트 수치(목표·시간)는 아래 insert 한 곳에만 둔다 (클라이언트 shared/quests.js 와 tests/ 가 일치 여부를 검사).

-- ───────── 1) 단일 접속 ─────────
alter table public.hub_sessions add column if not exists replaced_at timestamptz;

create or replace function public.hub_make_session(p_account uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_token text := encode(extensions.gen_random_bytes(24), 'hex');
begin
  delete from public.hub_sessions
  where account_id = p_account
    and ((replaced_at is null and expires_at < now() - interval '30 days')
      or (replaced_at is not null and replaced_at < now() - interval '7 days'));
  -- 새로 접속하는 순간 기존 세션을 모두 밀어낸다 (행은 7일 보관: 밀려난 기기에 이유를 알려 주기 위해)
  update public.hub_sessions set replaced_at = now(), expires_at = now()
  where account_id = p_account and replaced_at is null and expires_at > now();
  insert into public.hub_sessions (token_hash, account_id, expires_at)
  values (sha256(convert_to(v_token, 'utf8')), p_account, now() + interval '90 days');
  return v_token;
end;
$$;
revoke all on function public.hub_make_session(uuid) from public, anon, authenticated;

-- 내 정보: 유효하면 {nickname}, 다른 기기 로그인으로 밀려났으면 {kicked:true}, 그 외(없음/만료)는 null
create or replace function public.hub_me(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_hash bytea;
  r record;
begin
  if p_token is null or char_length(p_token) not between 32 and 128 then return null; end if;
  v_hash := sha256(convert_to(p_token, 'utf8'));
  select a.nickname, s.expires_at, s.replaced_at into r
  from public.hub_sessions s join public.hub_accounts a on a.id = s.account_id
  where s.token_hash = v_hash;
  if not found then return null; end if;
  if r.replaced_at is not null then return jsonb_build_object('kicked', true); end if;
  if r.expires_at <= now() then return null; end if;
  if r.expires_at < now() + interval '80 days' then
    update public.hub_sessions set expires_at = now() + interval '90 days' where token_hash = v_hash;
  end if;
  return jsonb_build_object('nickname', r.nickname);
end;
$$;

-- ───────── 2) 리프트 토큰 ─────────
create table if not exists public.hub_quests (
  id text primary key,
  game text not null,                       -- games.json 의 게임 id
  title text not null,
  goal int not null check (goal > 0),
  kind text not null check (kind in ('run', 'feed_level')),
  min_seconds int not null default 0,       -- run: 판 시작~달성 최소 시간 / feed_level: 플레이어 기록 생성 후 최소 시간
  reward int not null default 1 check (reward > 0),
  sort int not null default 0,
  active boolean not null default true
);

create table if not exists public.hub_runs (
  id uuid primary key default gen_random_uuid(),
  device_id uuid not null references public.hub_devices(id) on delete cascade,
  quest_id text not null references public.hub_quests(id) on delete cascade,
  started_at timestamptz not null default now(),
  used boolean not null default false
);
create index if not exists hub_runs_device_idx on public.hub_runs (device_id, started_at desc);

-- 지급(+)/사용(-) 장부. 나중에 토큰을 쓰는 기능은 delta<0 행을 추가하면 된다. 퀘스트 보상은 기기당 1번만(부분 유니크).
create table if not exists public.hub_token_ledger (
  id bigint generated always as identity primary key,
  device_id uuid not null references public.hub_devices(id) on delete cascade,
  delta int not null,
  reason text not null,
  quest_id text references public.hub_quests(id),
  created_at timestamptz not null default now()
);
create unique index if not exists hub_token_ledger_quest_once on public.hub_token_ledger (device_id, quest_id) where quest_id is not null;
create index if not exists hub_token_ledger_device_idx on public.hub_token_ledger (device_id);

alter table public.hub_quests enable row level security;
alter table public.hub_runs enable row level security;
alter table public.hub_token_ledger enable row level security;

insert into public.hub_quests (id, game, title, goal, kind, min_seconds, reward, sort) values
  ('stairs-500',     'infinite-stairs', '무한의 계단 500층 도달',   500,  'run',        40,  1, 1),
  ('feed-level-300', 'feed-animals',    '동물에게 먹이를 던지세요 · 힘 300레벨', 300, 'feed_level', 300, 1, 2),
  ('stack-50',       'stack-tower',     '스택 타워 50층 쌓기',      50,   'run',        20,  1, 3),
  ('runner-5000',    'fat-runner',      '먹자골목 런 5,000점',      5000, 'run',        60,  1, 4)
on conflict (id) do update set
  game = excluded.game, title = excluded.title, goal = excluded.goal, kind = excluded.kind,
  min_seconds = excluded.min_seconds, reward = excluded.reward, sort = excluded.sort;

-- 로그인 세션 토큰 → 계정의 device_id (손님 토큰은 null: 토큰은 계정에만 지급)
create or replace function public.hub_account_device(p_token text)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select a.device_id
  from public.hub_sessions s join public.hub_accounts a on a.id = s.account_id
  where p_token is not null and char_length(p_token) between 32 and 128
    and s.token_hash = sha256(convert_to(p_token, 'utf8'))
    and s.expires_at > now() and s.replaced_at is null;
$$;
revoke all on function public.hub_account_device(text) from public, anon, authenticated;

-- 지급 판정(내부). 결과: ok | done | bad_quest | bad_run | low_score | too_fast | not_yet
create or replace function public.hub_try_grant(p_dev uuid, p_quest text, p_run uuid, p_score int)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  q record;
  r record;
  pl record;
begin
  select * into q from public.hub_quests where id = p_quest and active;
  if not found then return 'bad_quest'; end if;
  if exists (select 1 from public.hub_token_ledger where device_id = p_dev and quest_id = p_quest) then
    return 'done';
  end if;

  if q.kind = 'run' then
    if p_run is null then return 'bad_run'; end if;
    select * into r from public.hub_runs where id = p_run and device_id = p_dev and quest_id = p_quest for update;
    if not found or r.used or r.started_at < now() - interval '6 hours' then return 'bad_run'; end if;
    if coalesce(p_score, 0) < q.goal then return 'low_score'; end if;
    if now() - r.started_at < make_interval(secs => q.min_seconds) then return 'too_fast'; end if;
    update public.hub_runs set used = true where id = p_run;
  elsif q.kind = 'feed_level' then
    select level, flagged, created_at into pl from public.feed_animals_players where device_id = p_dev;
    if not found or pl.flagged or pl.level < q.goal then return 'not_yet'; end if;
    if pl.created_at > now() - make_interval(secs => q.min_seconds) then return 'too_fast'; end if;
  end if;

  insert into public.hub_token_ledger (device_id, delta, reason, quest_id)
  values (p_dev, q.reward, 'quest', q.id)
  on conflict do nothing;
  return 'ok';
end;
$$;
revoke all on function public.hub_try_grant(uuid, text, uuid, int) from public, anon, authenticated;

-- 판 시작 기록: 로그인한 계정만. 이미 받은 퀘스트면 기록하지 않는다. 기기당 시간당 40회까지.
create or replace function public.hub_run_start(p_token text, p_quest text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_dev uuid := public.hub_account_device(p_token);
  q record;
  v_id uuid;
begin
  if v_dev is null then return jsonb_build_object('ok', false, 'error', 'not_logged_in'); end if;
  select * into q from public.hub_quests where id = p_quest and active and kind = 'run';
  if not found then return jsonb_build_object('ok', false, 'error', 'bad_quest'); end if;
  if exists (select 1 from public.hub_token_ledger where device_id = v_dev and quest_id = p_quest) then
    return jsonb_build_object('ok', true, 'done', true);
  end if;
  delete from public.hub_runs where device_id = v_dev and started_at < now() - interval '1 day';
  if (select count(*) from public.hub_runs where device_id = v_dev and started_at > now() - interval '1 hour') >= 40 then
    return jsonb_build_object('ok', false, 'error', 'too_many');
  end if;
  insert into public.hub_runs (device_id, quest_id) values (v_dev, p_quest) returning id into v_id;
  return jsonb_build_object('ok', true, 'run', v_id);
end;
$$;

-- 달성 신청. 결과 { ok, granted, done?, error?, balance }
create or replace function public.hub_quest_claim(p_token text, p_quest text, p_run uuid default null, p_score int default 0)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_dev uuid := public.hub_account_device(p_token);
  v_res text;
  v_bal int;
begin
  if v_dev is null then return jsonb_build_object('ok', false, 'error', 'not_logged_in'); end if;
  v_res := public.hub_try_grant(v_dev, p_quest, p_run, p_score);
  select coalesce(sum(delta), 0) into v_bal from public.hub_token_ledger where device_id = v_dev;
  if v_res = 'ok' then return jsonb_build_object('ok', true, 'granted', true, 'balance', v_bal); end if;
  if v_res = 'done' then return jsonb_build_object('ok', true, 'granted', false, 'done', true, 'balance', v_bal); end if;
  return jsonb_build_object('ok', false, 'error', v_res, 'balance', v_bal);
end;
$$;

-- 퀘스트 목록 + 내 완료 여부/진행도 + 토큰 잔액. 손님도 목록은 볼 수 있다(완료 표시·잔액 없음).
-- 힘 레벨 퀘스트는 서버에 저장된 플레이어 기록으로 여기서 바로 판정·지급한다.
create or replace function public.hub_quests(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_dev uuid := public.hub_account_device(p_token);
  v_bal int := 0;
  v_list jsonb;
  q record;
begin
  if v_dev is not null then
    for q in select id from public.hub_quests where active and kind = 'feed_level' loop
      perform public.hub_try_grant(v_dev, q.id, null, 0);
    end loop;
    select coalesce(sum(delta), 0) into v_bal from public.hub_token_ledger where device_id = v_dev;
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
      'id', h.id, 'game', h.game, 'title', h.title, 'goal', h.goal, 'reward', h.reward, 'kind', h.kind,
      'done', v_dev is not null and exists (select 1 from public.hub_token_ledger l where l.device_id = v_dev and l.quest_id = h.id),
      'progress', case when h.kind = 'feed_level' and v_dev is not null
                       then (select p.level from public.feed_animals_players p where p.device_id = v_dev) end
    ) order by h.sort), '[]'::jsonb)
  into v_list
  from public.hub_quests h where h.active;

  return jsonb_build_object('logged_in', v_dev is not null, 'balance', v_bal, 'quests', v_list);
end;
$$;

revoke all on function public.hub_run_start(text, text) from public;
revoke all on function public.hub_quest_claim(text, text, uuid, int) from public;
revoke all on function public.hub_quests(text) from public;
grant execute on function public.hub_run_start(text, text) to anon, authenticated;
grant execute on function public.hub_quest_claim(text, text, uuid, int) to anon, authenticated;
grant execute on function public.hub_quests(text) to anon, authenticated;
