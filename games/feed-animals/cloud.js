/**
 * 서버(Rift-Hub Supabase) 연동 — 저장 동기화 + 전체 랭킹
 * DB 객체 이름: feed_animals_* (supabase/migrations/20261203_feed_animals.sql)
 * 서버 연결이 안 되면 localStorage만으로 계속 동작합니다.
 */
import { rpc } from '../../shared/supabase.js';
import { getAuthToken } from '../../shared/auth.js';

// 로그인했으면 계정 세션 토큰(어느 기기에서든 같은 진행), 아니면 이 기기의 손님 토큰
const token = getAuthToken();
let board = null;      // { rows, total, me } 마지막 서버 랭킹
let boardAt = 0;
let online = false;    // 마지막 서버 호출 성공 여부
let lastSyncAt = 0;
let syncTimer = null;
let pending = null;    // { name, save }

export const cloud = {
  get enabled() { return !!token; },
  get online() { return online; },
  get board() { return board; },

  /** 시작 시 서버 저장을 가져옵니다. 없으면 null. */
  async load() {
    if (!token) return null;
    const r = await rpc('feed_animals_load', { p_token: token }, 3000);
    online = r !== undefined;
    return r && r.save ? r : null;
  },

  /** 저장 + 랭킹 갱신. 최소 8초 간격(마지막 호출은 보장). force면 즉시. 결과: { ok, error? } | null */
  sync(name, save, force = false) {
    if (!token) return Promise.resolve(null);
    pending = { name, save: JSON.parse(JSON.stringify(save)) };
    const wait = force ? 0 : Math.max(0, 8000 - (Date.now() - lastSyncAt));
    if (!force && syncTimer) return Promise.resolve(null);
    return new Promise((resolve) => {
      clearTimeout(syncTimer);
      syncTimer = setTimeout(async () => {
        syncTimer = null;
        const p = pending; pending = null;
        if (!p) return resolve(null);
        lastSyncAt = Date.now();
        const r = await rpc('feed_animals_sync', { p_token: token, p_name: p.name, p_save: p.save });
        online = r !== undefined;
        resolve(r ?? null);
      }, wait);
    });
  },

  /** 전체 랭킹 불러오기 (5초 캐시) */
  async fetchBoard(force = false) {
    if (!token) return board;
    if (!force && board && Date.now() - boardAt < 5000) return board;
    const r = await rpc('feed_animals_leaderboard', { p_token: token });
    online = r !== undefined;
    if (r && Array.isArray(r.rows)) { board = r; boardAt = Date.now(); }
    return board;
  },

  /** 서버의 내 기록 삭제 (진행 초기화) */
  async reset() {
    if (!token) return true;
    const r = await rpc('feed_animals_reset', { p_token: token }, 5000);
    return !!(r && r.ok);
  },
};
