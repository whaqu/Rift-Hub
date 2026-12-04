-- ============================================================================
-- Rift Hub 계정 (닉네임 + 비밀번호, 이메일 없음)
--   hub_accounts  : 닉네임 / 비밀번호 해시(bcrypt) / 연결된 기기 행(device_id)
--   hub_sessions  : 로그인 토큰 해시 (브라우저 localStorage의 토큰은 서버에 해시만 저장)
--   hub_auth_log  : IP별 가입/로그인 실패 횟수 제한용
--
-- 핵심 아이디어: 계정마다 hub_devices 행이 하나 있고, 로그인 토큰은 그 행(device_id)으로 해석된다.
--   → 게임 쪽 RPC(<slug>_sync 등)는 그대로 p_token 만 넘기면 되고,
--     로그인한 사람은 어느 기기에서든 같은 device_id = 같은 진행을 이어간다.
-- 모든 테이블은 RLS 켜고 정책 없음 → 클라이언트는 RPC로만 접근.
-- ============================================================================

create extension if not exists pgcrypto with schema extensions;

create table if not exists public.hub_accounts (
  id uuid primary key default gen_random_uuid(),
  nickname text not null check (nickname ~ '^[0-9A-Za-z가-힣_]{2,12}$'),
  pass_hash text not null,
  device_id uuid not null unique references public.hub_devices(id) on delete restrict,
  fail_count integer not null default 0,
  locked_until timestamptz,
  created_at timestamptz not null default now(),
  last_login_at timestamptz
);
create unique index if not exists hub_accounts_nickname_key on public.hub_accounts (lower(nickname));
alter table public.hub_accounts enable row level security;

create table if not exists public.hub_sessions (
  token_hash bytea primary key,
  account_id uuid not null references public.hub_accounts(id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);
create index if not exists hub_sessions_account_idx on public.hub_sessions (account_id);
alter table public.hub_sessions enable row level security;

create table if not exists public.hub_auth_log (
  id bigint generated always as identity primary key,
  ip text not null,
  kind text not null,
  at timestamptz not null default now()
);
create index if not exists hub_auth_log_idx on public.hub_auth_log (ip, kind, at);
alter table public.hub_auth_log enable row level security;

-- ───────── 내부 함수 (클라이언트 실행 불가) ─────────

create or replace function public.hub_client_ip()
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  h jsonb;
  v text;
begin
  begin
    h := current_setting('request.headers', true)::jsonb;
  exception when others then
    return null;
  end;
  if h is null then return null; end if;
  v := coalesce(nullif(h->>'cf-connecting-ip', ''), split_part(coalesce(h->>'x-forwarded-for', ''), ',', 1));
  v := nullif(btrim(v), '');
  return left(v, 64);
end;
$$;

-- 토큰 → device id. 로그인 세션 토큰이면 계정의 device_id, 아니면 기존 손님 기기 토큰.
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

  select a.device_id into v_id
  from public.hub_sessions s join public.hub_accounts a on a.id = s.account_id
  where s.token_hash = v_hash and s.expires_at > now();
  if v_id is not null then return v_id; end if;

  -- 만료된 세션 토큰이 손님 기기로 둔갑하지 않게 막는다
  if exists (select 1 from public.hub_sessions where token_hash = v_hash) then
    return null;
  end if;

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

-- 닉네임이 이미 쓰이는지 (계정 + 각 게임의 손님 닉네임). 새 게임이 닉네임을 따로 저장하면 여기에 추가한다.
create or replace function public.hub_nickname_taken(p_nick text, p_except_device uuid default null)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.hub_accounts where lower(nickname) = lower(p_nick))
      or exists (select 1 from public.feed_animals_players
                 where lower(name) = lower(p_nick) and device_id is distinct from p_except_device);
$$;
revoke all on function public.hub_nickname_taken(text, uuid) from public, anon, authenticated;

-- 같은 닉네임으로 이미 진행 중인 (아직 계정에 연결 안 된) 손님 기록의 기기를 찾는다. 새 게임이 생기면 여기에 추가.
create or replace function public.hub_claimable_device(p_nick text)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select p.device_id
  from public.feed_animals_players p
  where lower(p.name) = lower(p_nick)
    and not exists (select 1 from public.hub_accounts a where a.device_id = p.device_id)
  limit 1;
$$;
revoke all on function public.hub_claimable_device(text) from public, anon, authenticated;

create or replace function public.hub_make_session(p_account uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_token text := encode(extensions.gen_random_bytes(24), 'hex');
begin
  delete from public.hub_sessions where account_id = p_account and expires_at < now() - interval '30 days';
  -- 계정당 최근 세션 10개까지만 유지
  delete from public.hub_sessions where token_hash in (
    select token_hash from public.hub_sessions where account_id = p_account order by created_at desc offset 9
  );
  insert into public.hub_sessions (token_hash, account_id, expires_at)
  values (sha256(convert_to(v_token, 'utf8')), p_account, now() + interval '90 days');
  return v_token;
end;
$$;
revoke all on function public.hub_make_session(uuid) from public, anon, authenticated;

-- ───────── 공개 RPC ─────────

-- 가입: 닉네임 + 비밀번호. 같은 닉네임의 기존 게임 진행(또는 이 기기의 손님 진행)을 이어받는다.
create or replace function public.hub_register(p_nickname text, p_password text, p_device_token text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_nick text := btrim(coalesce(p_nickname, ''));
  v_ip text := public.hub_client_ip();
  v_dev uuid;
  v_hash bytea;
  v_acc uuid;
  v_token text;
begin
  if v_nick !~ '^[0-9A-Za-z가-힣_]{2,12}$' then
    return jsonb_build_object('ok', false, 'error', 'bad_nickname');
  end if;
  if lower(v_nick) = any (array['admin','administrator','gm','system','root','rift','riftadmin','운영자','관리자','운영진','리프트'])
     or v_nick ~* '^guest[0-9]*$' or v_nick ~ '^손님[0-9]*$' then
    return jsonb_build_object('ok', false, 'error', 'reserved');
  end if;
  if p_password is null or char_length(p_password) < 6 or octet_length(p_password) > 72 then
    return jsonb_build_object('ok', false, 'error', 'bad_password');
  end if;

  if v_ip is not null then
    delete from public.hub_auth_log where at < now() - interval '1 day';
    if (select count(*) from public.hub_auth_log where ip = v_ip and kind = 'register' and at > now() - interval '1 hour') >= 10 then
      return jsonb_build_object('ok', false, 'error', 'too_many');
    end if;
    insert into public.hub_auth_log (ip, kind) values (v_ip, 'register');
  end if;

  -- 이어받을 기기: 1) 같은 닉네임으로 진행 중인 손님 기록  2) 이 기기에서 쓰던 손님 기록
  v_dev := public.hub_claimable_device(v_nick);
  if v_dev is null and p_device_token is not null and char_length(p_device_token) between 32 and 128 then
    v_hash := sha256(convert_to(p_device_token, 'utf8'));
    select d.id into v_dev from public.hub_devices d
    where d.token_hash = v_hash
      and not exists (select 1 from public.hub_accounts a where a.device_id = d.id);
  end if;

  if public.hub_nickname_taken(v_nick, v_dev) then
    return jsonb_build_object('ok', false, 'error', 'nickname_taken');
  end if;

  begin
    if v_dev is null then
      insert into public.hub_devices (token_hash) values (sha256(extensions.gen_random_bytes(32)))
      returning id into v_dev;
    else
      -- 이어받은 기기의 옛 토큰은 무효화 (이후엔 계정 로그인으로만 접근)
      update public.hub_devices set token_hash = sha256(extensions.gen_random_bytes(32)) where id = v_dev;
    end if;
    insert into public.hub_accounts (nickname, pass_hash, device_id)
    values (v_nick, extensions.crypt(p_password, extensions.gen_salt('bf', 10)), v_dev)
    returning id into v_acc;
    -- 이어받은 진행의 표시 이름을 계정 닉네임으로 (트리거가 강제)
    update public.feed_animals_players set name = v_nick where device_id = v_dev;
  exception when unique_violation then
    return jsonb_build_object('ok', false, 'error', 'nickname_taken');
  end;

  v_token := public.hub_make_session(v_acc);
  return jsonb_build_object('ok', true, 'token', v_token, 'nickname', v_nick,
    'resumed', exists (select 1 from public.feed_animals_players where device_id = v_dev));
end;
$$;

create or replace function public.hub_login(p_nickname text, p_password text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_nick text := btrim(coalesce(p_nickname, ''));
  v_ip text := public.hub_client_ip();
  a record;
  v_token text;
begin
  if v_nick = '' or p_password is null or p_password = '' or octet_length(p_password) > 72 then
    return jsonb_build_object('ok', false, 'error', 'invalid');
  end if;

  if v_ip is not null then
    delete from public.hub_auth_log where at < now() - interval '1 day';
    if (select count(*) from public.hub_auth_log where ip = v_ip and kind = 'login_fail' and at > now() - interval '10 minutes') >= 20 then
      return jsonb_build_object('ok', false, 'error', 'too_many');
    end if;
  end if;

  select * into a from public.hub_accounts where lower(nickname) = lower(v_nick) for update;
  if not found then
    perform extensions.crypt(p_password, extensions.gen_salt('bf', 10)); -- 응답 시간 맞추기
    if v_ip is not null then insert into public.hub_auth_log (ip, kind) values (v_ip, 'login_fail'); end if;
    return jsonb_build_object('ok', false, 'error', 'invalid');
  end if;

  if a.locked_until is not null and a.locked_until > now() then
    return jsonb_build_object('ok', false, 'error', 'locked',
      'retry', ceil(extract(epoch from (a.locked_until - now())))::int);
  end if;

  if a.pass_hash <> extensions.crypt(p_password, a.pass_hash) then
    update public.hub_accounts set
      fail_count = case when fail_count >= 4 then 0 else fail_count + 1 end,
      locked_until = case when fail_count >= 4 then now() + interval '120 seconds' else locked_until end
    where id = a.id;
    if v_ip is not null then insert into public.hub_auth_log (ip, kind) values (v_ip, 'login_fail'); end if;
    return jsonb_build_object('ok', false, 'error', 'invalid');
  end if;

  update public.hub_accounts set fail_count = 0, locked_until = null, last_login_at = now() where id = a.id;
  v_token := public.hub_make_session(a.id);
  return jsonb_build_object('ok', true, 'token', v_token, 'nickname', a.nickname);
end;
$$;

-- 내 정보 (세션이 유효하면 { nickname }, 아니면 null). 호출할 때마다 세션 만료가 연장된다.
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
  select a.nickname, s.expires_at into r
  from public.hub_sessions s join public.hub_accounts a on a.id = s.account_id
  where s.token_hash = v_hash and s.expires_at > now();
  if not found then return null; end if;
  if r.expires_at < now() + interval '80 days' then
    update public.hub_sessions set expires_at = now() + interval '90 days' where token_hash = v_hash;
  end if;
  return jsonb_build_object('nickname', r.nickname);
end;
$$;

create or replace function public.hub_logout(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_token is not null and char_length(p_token) between 32 and 128 then
    delete from public.hub_sessions where token_hash = sha256(convert_to(p_token, 'utf8'));
  end if;
  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.hub_change_password(p_token text, p_old text, p_new text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_hash bytea;
  a record;
begin
  if p_token is null or char_length(p_token) not between 32 and 128 then
    return jsonb_build_object('ok', false, 'error', 'not_logged_in');
  end if;
  v_hash := sha256(convert_to(p_token, 'utf8'));
  select ac.* into a
  from public.hub_sessions s join public.hub_accounts ac on ac.id = s.account_id
  where s.token_hash = v_hash and s.expires_at > now()
  for update of ac;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'not_logged_in');
  end if;
  if p_new is null or char_length(p_new) < 6 or octet_length(p_new) > 72 then
    return jsonb_build_object('ok', false, 'error', 'bad_password');
  end if;
  if a.locked_until is not null and a.locked_until > now() then
    return jsonb_build_object('ok', false, 'error', 'locked',
      'retry', ceil(extract(epoch from (a.locked_until - now())))::int);
  end if;
  if p_old is null or octet_length(p_old) > 72 or a.pass_hash <> extensions.crypt(p_old, a.pass_hash) then
    update public.hub_accounts set
      fail_count = case when fail_count >= 4 then 0 else fail_count + 1 end,
      locked_until = case when fail_count >= 4 then now() + interval '120 seconds' else locked_until end
    where id = a.id;
    return jsonb_build_object('ok', false, 'error', 'invalid');
  end if;
  update public.hub_accounts set
    pass_hash = extensions.crypt(p_new, extensions.gen_salt('bf', 10)), fail_count = 0, locked_until = null
  where id = a.id;
  delete from public.hub_sessions where account_id = a.id and token_hash <> v_hash; -- 다른 기기는 로그아웃
  return jsonb_build_object('ok', true);
end;
$$;

revoke all on function public.hub_register(text, text, text) from public;
revoke all on function public.hub_login(text, text) from public;
revoke all on function public.hub_me(text) from public;
revoke all on function public.hub_logout(text) from public;
revoke all on function public.hub_change_password(text, text, text) from public;
grant execute on function public.hub_register(text, text, text) to anon, authenticated;
grant execute on function public.hub_login(text, text) to anon, authenticated;
grant execute on function public.hub_me(text) to anon, authenticated;
grant execute on function public.hub_logout(text) to anon, authenticated;
grant execute on function public.hub_change_password(text, text, text) to anon, authenticated;
revoke all on function public.hub_client_ip() from public, anon, authenticated;
revoke all on function public.hub_make_session(uuid) from public, anon, authenticated;

-- ───────── feed-animals: 계정이 있으면 이름은 항상 계정 닉네임, 손님은 계정 닉네임을 쓸 수 없다 ─────────
create or replace function public.feed_animals_players_name_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_nick text;
begin
  select nickname into v_nick from public.hub_accounts where device_id = new.device_id;
  if v_nick is not null then
    new.name := v_nick;
  elsif exists (select 1 from public.hub_accounts where lower(nickname) = lower(new.name)) then
    raise unique_violation using message = 'name reserved by an account';
  end if;
  return new;
end;
$$;
revoke all on function public.feed_animals_players_name_guard() from public, anon, authenticated;

drop trigger if exists feed_animals_players_name_guard on public.feed_animals_players;
create trigger feed_animals_players_name_guard
  before insert or update of name on public.feed_animals_players
  for each row execute function public.feed_animals_players_name_guard();
