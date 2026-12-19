/**
 * Rift Hub 계정 (닉네임 + 비밀번호, 이메일 없음) — 허브와 모든 게임이 공유
 *
 * 허브에서 가입/로그인하면 이 브라우저에 세션 토큰이 저장되고(localStorage),
 * 게임은 getAuthToken() 으로 그 토큰(로그인 안 했으면 기기 토큰)을 서버 RPC에 넘기면 됩니다.
 * 서버는 토큰을 계정의 기기(device_id)로 풀어 주므로, 어느 기기에서든 같은 진행을 이어갑니다.
 *
 * 게임에서 쓰는 법:
 *   import { getNickname, getAuthToken } from '../../shared/auth.js';
 *   const nick = getNickname();          // 로그인했으면 닉네임, 아니면 null (동기, 즉시)
 *   rpc('<slug>_sync', { p_token: getAuthToken(), p_name: nick ?? 손님이름, ... });
 *
 * 서버 DB: supabase/migrations/20261204_hub_accounts.sql (hub_register / hub_login / hub_me / hub_logout / hub_change_password)
 */
import { rpc, getDeviceToken, isQuotaBlocked, QUOTA_MESSAGE } from './supabase.js';

const SESSION_KEY = 'rift:session';
const NICK_KEY = 'rift:nick';
const EVENT = 'rift:auth-change';
export const KICKED_EVENT = 'rift:kicked';   // 다른 기기 로그인으로 밀려났을 때 (session-watch.js 가 안내 화면을 띄움)

const read = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const write = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch { /* 저장 불가 환경 */ } };

function emit() {
  window.dispatchEvent(new CustomEvent(EVENT, { detail: { nickname: getNickname() } }));
}

/** 로그인 세션 토큰 (없으면 null) */
export function getSessionToken() {
  const t = read(SESSION_KEY);
  return t && t.length >= 32 ? t : null;
}

/** 서버 RPC에 넘길 토큰: 로그인했으면 세션 토큰, 아니면 기기(손님) 토큰 */
export function getAuthToken() {
  return getSessionToken() ?? getDeviceToken();
}

/** 로그인한 닉네임 (즉시 읽기용 캐시). 로그인 안 했으면 null. 진짜 확인은 서버가 합니다. */
export function getNickname() {
  return getSessionToken() ? read(NICK_KEY) : null;
}

export function isLoggedIn() {
  return getNickname() !== null;
}

/** 로그인 상태가 바뀔 때 호출 (가입/로그인/로그아웃/세션 만료). 해제 함수를 돌려줍니다. */
export function onAuthChange(handler) {
  const fn = (e) => handler(e.detail.nickname);
  window.addEventListener(EVENT, fn);
  return () => window.removeEventListener(EVENT, fn);
}

function saveSession(token, nickname) {
  write(SESSION_KEY, token);
  write(NICK_KEY, nickname);
  emit();
}

function clearSession() {
  write(SESSION_KEY, null);
  write(NICK_KEY, null);
  emit();
}

const ERRORS = {
  bad_nickname: 'Nickname: letters, numbers and _ only, 2 to 12 characters.',
  reserved: 'That nickname is not allowed.',
  bad_password: 'Password needs at least 6 characters.',
  nickname_taken: 'That nickname is already taken.',
  invalid: 'Wrong nickname or password.',
  too_many: 'Too many attempts. Try again in a moment.',
  not_logged_in: 'You need to log in first.',
};

function explain(r) {
  if (r === undefined) return isQuotaBlocked() ? QUOTA_MESSAGE : 'Could not reach the server. Try again in a moment.';
  if (r && r.error === 'locked') return `Too many wrong passwords. Try again in ${r.retry ?? 120} seconds.`;
  return ERRORS[r?.error] ?? 'The request failed.';
}

/** 가입. 같은 닉네임의 기존 게임 진행(또는 이 기기의 손님 진행)이 있으면 이어받습니다. */
export async function register(nickname, password) {
  const r = await rpc('hub_register', {
    p_nickname: nickname, p_password: password, p_device_token: getDeviceToken(),
  }, 10000);
  if (r && r.ok) { saveSession(r.token, r.nickname); return { ok: true, nickname: r.nickname, resumed: !!r.resumed }; }
  return { ok: false, message: explain(r) };
}

export async function login(nickname, password) {
  const r = await rpc('hub_login', { p_nickname: nickname, p_password: password }, 10000);
  if (r && r.ok) { saveSession(r.token, r.nickname); return { ok: true, nickname: r.nickname }; }
  return { ok: false, message: explain(r) };
}

export async function logout() {
  const t = getSessionToken();
  clearSession();                       // 서버 응답과 무관하게 이 기기에서는 먼저 로그아웃
  if (t) await rpc('hub_logout', { p_token: t }, 4000);
}

export async function changePassword(oldPassword, newPassword) {
  const t = getSessionToken();
  if (!t) return { ok: false, message: ERRORS.not_logged_in };
  const r = await rpc('hub_change_password', { p_token: t, p_old: oldPassword, p_new: newPassword }, 10000);
  if (r && r.ok) return { ok: true };
  if (r && r.error === 'invalid') return { ok: false, message: 'Current password is wrong.' };
  return { ok: false, message: explain(r) };
}

/**
 * 세션이 아직 유효한지 서버에 확인합니다 (시작할 때 + session-watch.js 가 주기적으로 호출).
 * 서버가 "만료/없음"이라고 답하면 로그아웃 처리, 다른 기기 로그인으로 밀려났으면 로그아웃 + KICKED_EVENT,
 * 네트워크 오류면 그대로 둡니다. (계정당 동시 접속 1개: 새로 로그인한 기기만 살아남음)
 */
export async function refreshSession() {
  const t = getSessionToken();
  if (!t) return null;
  const r = await rpc('hub_me', { p_token: t }, 6000);
  if (r === undefined) return getNickname();     // 오프라인: 캐시 유지
  if (r && r.kicked) {                           // 다른 기기에서 같은 계정으로 로그인함 → 이 기기는 밀려남
    clearSession();
    window.dispatchEvent(new CustomEvent(KICKED_EVENT));
    return null;
  }
  if (r === null) { clearSession(); return null; }
  if (r.nickname !== read(NICK_KEY)) { write(NICK_KEY, r.nickname); emit(); }
  return r.nickname;
}
