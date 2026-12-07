import test from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './helpers.mjs';

const env = setup();
const { refreshSession, getNickname, getSessionToken, KICKED_EVENT } = await import('../shared/auth.js');

test('세션이 유효하면 로그인 유지', async () => {
  env.login('철수'); env.calls.length = 0;
  env.onRpc(() => ({ nickname: '철수' }));
  assert.equal(await refreshSession(), '철수');
  assert.equal(getNickname(), '철수');
});

test('다른 기기 로그인으로 밀려나면 로그아웃 + kicked 이벤트 1번', async () => {
  env.login('철수');
  const kicked = env.events(KICKED_EVENT);
  env.onRpc(() => ({ kicked: true }));
  assert.equal(await refreshSession(), null);
  assert.equal(getSessionToken(), null);
  assert.equal(getNickname(), null);
  assert.equal(kicked.length, 1);
});

test('세션 만료(null)는 조용히 로그아웃, kicked 이벤트 없음', async () => {
  env.login('철수');
  const kicked = env.events(KICKED_EVENT);
  env.onRpc(() => null);
  assert.equal(await refreshSession(), null);
  assert.equal(getNickname(), null);
  assert.equal(kicked.length, 0);
});

test('서버에 연결 안 되면(오프라인) 로그인 유지', async () => {
  env.login('철수');
  env.onRpc(() => undefined);
  assert.equal(await refreshSession(), '철수');
  assert.ok(getSessionToken());
});

test('밀려난 페이지는 서버 호출을 막는다 (__riftBlocked)', async () => {
  const { rpc } = await import('../shared/supabase.js');
  env.calls.length = 0; env.onRpc(() => ({ ok: true }));
  globalThis.__riftBlocked = true;
  assert.equal(await rpc('anything', {}), undefined);
  assert.equal(env.calls.length, 0);
  globalThis.__riftBlocked = false;
  assert.deepEqual(await rpc('anything', {}), { ok: true });
});
