-- feed-animals: 구역 4개 추가 (늪지 · 구름 산맥 · 고대 유적 · 사탕 왕국), 레인 길이 1500 → 3600
-- 동물별 기본 수익은 games/feed-animals/data.js 의 baseIncome(7^구역 × 등급배수)과 같아야 함.
insert into public.feed_animals_animals (id, base_income) values
('otter',5764801),('heron',14412003),('crocodile',34588806),('hippo',86472015),
('marmot',40353607),('goat',100884018),('snowleopard',242121642),('yak',605304105),
('ruincat',282475249),('cobra',706188123),('mummy',1694851494),('sphinx',4237128735),
('gummybear',1977326743),('unicorn',4943316858),('marshsheep',11863960458),('rainbowdragon',29659901145)
on conflict (id) do update set base_income = excluded.base_income;

-- 최고 거리 상한 1495 → 3595 (LANE_END - 5)
alter table public.feed_animals_players drop constraint if exists feed_animals_players_best_dist_check;
alter table public.feed_animals_players add constraint feed_animals_players_best_dist_check
  check (best_dist >= 0 and best_dist <= 3595);

-- feed_animals_sync 안의 상한(1495)을 3595로 교체 (함수 본문은 그대로 유지)
do $$
declare d text;
begin
  select pg_get_functiondef('public.feed_animals_sync(text,text,jsonb)'::regprocedure) into d;
  if position('1495' in d) > 0 then
    execute replace(d, '1495', '3595');
  end if;
end $$;
