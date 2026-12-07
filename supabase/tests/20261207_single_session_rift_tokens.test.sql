-- 단일 접속 + 리프트 토큰 시나리오 테스트.
-- 실행: (마이그레이션 SQL) + 이 파일을 한 번에 실행. 끝에서 일부러 예외를 던져 전부 롤백되므로 데이터가 남지 않는다.
-- 통과하면 'ALL_PASSED' 예외 메시지가 나온다.
do $$
declare
  v_guest text := repeat('g', 48);
  r jsonb; t1 text; t2 text; v_dev uuid; v_run uuid; v_bal int;
begin
  -- 가입 → 세션 1
  r := public.hub_register('zz_t1', 'secret123', v_guest);
  assert (r->>'ok')::boolean, 'register failed: ' || r::text;
  t1 := r->>'token';
  assert public.hub_me(t1)->>'nickname' = 'zz_t1', 'me(t1) nickname';

  -- 다른 기기에서 로그인 → 세션 2, 세션 1은 밀려남
  r := public.hub_login('zz_t1', 'secret123');
  assert (r->>'ok')::boolean, 'login failed: ' || r::text;
  t2 := r->>'token';
  assert t1 <> t2, 'tokens differ';
  assert (public.hub_me(t1)->>'kicked')::boolean, 'old session must be kicked';
  assert public.hub_me(t1)->>'nickname' is null, 'kicked has no nickname';
  assert public.hub_me(t2)->>'nickname' = 'zz_t1', 'new session valid';
  assert public.hub_account_device(t1) is null, 'old token has no device';
  assert public.hub_account_device(t2) is not null, 'new token has device';
  assert public.hub_device_id(t1, true) is null, 'kicked token must not become a guest device';
  assert (select count(*) from public.hub_sessions s join public.hub_accounts a on a.id = s.account_id
          where a.nickname = 'zz_t1' and s.replaced_at is null and s.expires_at > now()) = 1, 'exactly one live session';

  -- 밀려난 토큰으로는 토큰 기능 사용 불가
  r := public.hub_run_start(t1, 'stack-50');
  assert r->>'error' = 'not_logged_in', 'kicked run_start: ' || r::text;

  -- 손님 토큰도 불가
  r := public.hub_quest_claim(v_guest, 'stack-50', null, 50);
  assert r->>'error' = 'not_logged_in', 'guest claim: ' || r::text;

  -- 판 시작 → 너무 빠름 / 점수 부족 / 성공 / 중복
  r := public.hub_run_start(t2, 'stack-50');
  assert (r->>'ok')::boolean and r->>'run' is not null, 'run_start: ' || r::text;
  v_run := (r->>'run')::uuid;
  r := public.hub_quest_claim(t2, 'stack-50', v_run, 50);
  assert r->>'error' = 'too_fast', 'too_fast expected: ' || r::text;
  update public.hub_runs set started_at = now() - interval '60 seconds' where id = v_run;
  r := public.hub_quest_claim(t2, 'stack-50', v_run, 49);
  assert r->>'error' = 'low_score', 'low_score expected: ' || r::text;
  r := public.hub_quest_claim(t2, 'stack-50', gen_random_uuid(), 50);
  assert r->>'error' = 'bad_run', 'unknown run: ' || r::text;
  r := public.hub_quest_claim(t2, 'stack-50', v_run, 50);
  assert (r->>'granted')::boolean and (r->>'balance')::int = 1, 'grant: ' || r::text;
  r := public.hub_quest_claim(t2, 'stack-50', v_run, 50);
  assert (r->>'done')::boolean and not (r->>'granted')::boolean, 'second claim must not grant: ' || r::text;
  r := public.hub_run_start(t2, 'stack-50');
  assert (r->>'done')::boolean, 'run_start after done: ' || r::text;
  r := public.hub_quest_claim(t2, 'nope', null, 1);
  assert r->>'error' = 'bad_quest', 'bad quest: ' || r::text;
  r := public.hub_run_start(t2, 'feed-level-300');
  assert r->>'error' = 'bad_quest', 'feed quest has no run: ' || r::text;

  -- 힘 레벨 퀘스트: 서버 기록 기준
  v_dev := public.hub_account_device(t2);
  insert into public.feed_animals_players (device_id, name, save, earned, level, best_dist, income_rate)
  values (v_dev, 'zz_t1', '{}'::jsonb, 0, 299, 0, 0);
  r := public.hub_quests(t2);
  assert (r->>'balance')::int = 1, 'balance before: ' || r::text;
  assert (select (e->>'progress')::int from jsonb_array_elements(r->'quests') e where e->>'id' = 'feed-level-300') = 299, 'progress 299';
  update public.feed_animals_players set level = 300, created_at = now() where device_id = v_dev;
  r := public.hub_quest_claim(t2, 'feed-level-300', null, 0);
  assert r->>'error' = 'too_fast', 'new player record too young: ' || r::text;
  update public.feed_animals_players set created_at = now() - interval '1 hour' where device_id = v_dev;
  update public.feed_animals_players set flagged = true where device_id = v_dev;
  r := public.hub_quest_claim(t2, 'feed-level-300', null, 0);
  assert r->>'error' = 'not_yet', 'flagged player: ' || r::text;
  update public.feed_animals_players set flagged = false where device_id = v_dev;
  r := public.hub_quests(t2);                       -- 목록을 열면 자동 지급
  assert (r->>'balance')::int = 2, 'auto grant on list: ' || r::text;
  assert (select count(*) from jsonb_array_elements(r->'quests') e where (e->>'done')::boolean) = 2, 'two done';
  assert jsonb_array_length(r->'quests') = 4, 'four quests';

  -- 손님이 보는 목록: 잔액 0, 완료 없음
  r := public.hub_quests(v_guest);
  assert not (r->>'logged_in')::boolean and (r->>'balance')::int = 0, 'guest list: ' || left(r::text, 120);
  assert (select count(*) from jsonb_array_elements(r->'quests') e where (e->>'done')::boolean) = 0, 'guest none done';

  -- 계정 삭제 시 장부 정리 (cascade)
  select coalesce(sum(delta), 0) into v_bal from public.hub_token_ledger where device_id = v_dev;
  assert v_bal = 2, 'ledger sum';

  raise exception 'ALL_PASSED';
end $$;
