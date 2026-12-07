import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { QUESTS } from '../shared/quests.js';

const sql = readFileSync(new URL('../supabase/migrations/20261207_single_session_rift_tokens.sql', import.meta.url), 'utf8');
const games = JSON.parse(readFileSync(new URL('../games.json', import.meta.url), 'utf8')).games;

// insert into public.hub_quests ... values (...),(...) on conflict 사이의 행을 읽는다
function serverSeed() {
  const block = sql.match(/insert into public\.hub_quests[\s\S]*?values([\s\S]*?)on conflict/i)[1];
  return [...block.matchAll(/\(\s*'([^']+)',\s*'([^']+)',\s*'[^']*',\s*(\d+),\s*'([^']+)',\s*(\d+),\s*(\d+),\s*(\d+)\s*\)/g)]
    .map((m) => ({ id: m[1], game: m[2], goal: +m[3], kind: m[4], min: +m[5], reward: +m[6] }));
}

test('클라이언트 퀘스트 목록이 서버 시드와 같다 (id/게임/목표/종류)', () => {
  const seed = serverSeed();
  assert.equal(seed.length, QUESTS.length);
  for (const q of QUESTS) {
    const s = seed.find((x) => x.id === q.id);
    assert.ok(s, `서버에 없음: ${q.id}`);
    assert.deepEqual({ game: q.game, goal: q.goal, kind: q.kind }, { game: s.game, goal: s.goal, kind: s.kind }, q.id);
  }
});

test('퀘스트 id 중복 없음, 게임 경로가 실제로 있고 games.json 에 등록됨', () => {
  assert.equal(new Set(QUESTS.map((q) => q.id)).size, QUESTS.length);
  for (const q of QUESTS) {
    assert.ok(existsSync(new URL(`../${q.path}`, import.meta.url)), `경로 없음: ${q.path}`);
    assert.ok(games.some((g) => g.id === q.game), `games.json 에 없음: ${q.game}`);
  }
});

test('요청한 목표값: 계단 500 / 힘 300 / 스택 50 / 런 5000', () => {
  const g = Object.fromEntries(QUESTS.map((q) => [q.game, q.goal]));
  assert.deepEqual(g, { 'infinite-stairs': 500, 'feed-animals': 300, 'stack-tower': 50, 'fat-runner': 5000 });
});

test('서버 최소 시간이 사람이 낼 수 있는 속도보다 느리지 않게 설정됨(0 금지)', () => {
  for (const s of serverSeed()) assert.ok(s.min > 0, `${s.id} min_seconds`);
});
