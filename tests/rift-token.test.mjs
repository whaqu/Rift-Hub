import test from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './helpers.mjs';

const env = setup();
const { createRunTracker, claimServerQuest, isDone } = await import('../shared/rift-token.js');

const RUN = 'r-1';
function server({ claimResults = [{ ok: true, granted: true, balance: 1 }] } = {}) {
  let i = 0;
  env.onRpc((fn) => {
    if (fn === 'hub_run_start') return { ok: true, run: RUN };
    if (fn === 'hub_quest_claim') return claimResults[Math.min(i++, claimResults.length - 1)];
    return undefined;
  });
}
const names = () => env.calls.map((c) => c.fn);

test('손님(로그인 안 함)은 서버를 부르지 않는다', async () => {
  env.store.clear(); env.calls.length = 0; server();
  const run = createRunTracker('stack-50');
  await run.begin(); await run.report(50);
  assert.deepEqual(names(), []);
});

test('이미 받은 퀘스트는 판 시작도 기록하지 않는다', async () => {
  env.store.clear(); env.login('a'); env.calls.length = 0; server();
  env.store.set('rift:rt-done:a', JSON.stringify(['stack-50']));
  assert.ok(isDone('stack-50'));
  const run = createRunTracker('stack-50');
  await run.begin(); await run.report(60);
  assert.deepEqual(names(), []);
});

test('목표 미만 점수는 서버를 부르지 않고, 목표에 닿으면 판 id·점수와 함께 1번만 신청', async () => {
  env.store.clear(); env.login('a'); env.calls.length = 0; server();
  const earned = env.events('rift:token-earned');
  const run = createRunTracker('stack-50');
  await run.begin();
  await run.report(49);
  assert.deepEqual(names(), ['hub_run_start']);
  await Promise.all([run.report(50), run.report(51)]);   // 동시에 와도 1번
  await run.report(52);
  assert.deepEqual(names(), ['hub_run_start', 'hub_quest_claim']);
  const claim = env.calls[1].body;
  assert.equal(claim.p_quest, 'stack-50'); assert.equal(claim.p_run, RUN); assert.equal(claim.p_score, 50);
  assert.equal(earned.length, 1);
  assert.ok(isDone('stack-50'));
});

test('서버가 "너무 빠름"이라 하면 3초 뒤 다시 신청, 그 사이엔 안 함', async (t) => {
  env.store.clear(); env.login('a'); env.calls.length = 0;
  server({ claimResults: [{ ok: false, error: 'too_fast' }, { ok: true, granted: true, balance: 1 }] });
  let now = 1_000_000;
  t.mock.method(Date, 'now', () => now);
  const run = createRunTracker('stairs-500');
  await run.begin();
  await run.report(500);
  now += 1000; await run.report(501);       // 3초 안 → 무시
  assert.equal(names().filter((n) => n === 'hub_quest_claim').length, 1);
  now += 3000; await run.report(502);       // 재시도 → 성공
  assert.equal(names().filter((n) => n === 'hub_quest_claim').length, 2);
  now += 5000; await run.report(503);       // 끝난 뒤엔 더 안 함
  assert.equal(names().filter((n) => n === 'hub_quest_claim').length, 2);
});

test('다른 사유로 거절되면(low_score 등) 그 판은 포기', async () => {
  env.store.clear(); env.login('a'); env.calls.length = 0;
  server({ claimResults: [{ ok: false, error: 'bad_run' }] });
  const run = createRunTracker('runner-5000');
  await run.begin(); await run.report(5000);
  await new Promise((r) => setTimeout(r, 5));
  const before = env.calls.length;
  await run.report(6000);
  assert.equal(env.calls.length, before);
});

test('판 시작 기록이 실패(오프라인)하면 신청하지 않는다', async () => {
  env.store.clear(); env.login('a'); env.calls.length = 0;
  env.onRpc(() => undefined);
  const run = createRunTracker('stack-50');
  await run.begin(); await run.report(50);
  assert.deepEqual(names(), ['hub_run_start']);
});

test('힘 레벨 신청은 서버 기록 기준: 받으면 완료 표시, 받은 뒤엔 호출 없음', async () => {
  env.store.clear(); env.login('a'); env.calls.length = 0;
  env.onRpc((fn) => (fn === 'hub_quest_claim' ? { ok: true, granted: true, balance: 1 } : undefined));
  const r = await claimServerQuest('feed-level-300');
  assert.equal(r.granted, true);
  assert.equal(await claimServerQuest('feed-level-300'), null);
  assert.equal(env.calls.length, 1);
});

test('알 수 없는 퀘스트 id 는 오류', () => {
  assert.throws(() => createRunTracker('nope'));
});
