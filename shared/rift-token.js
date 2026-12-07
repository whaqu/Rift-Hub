/**
 * 리프트 토큰 — 게임이 쓰는 공통 모듈
 *
 * 게임 쪽 사용법 (판정은 전부 서버가 함):
 *   const run = createRunTracker('stack-50');
 *   run.begin();            // 새 판이 시작될 때 (로그인 상태가 아니거나 이미 받았으면 아무 일도 안 함)
 *   run.report(floors);     // 점수/층이 오를 때마다 (목표 미만이면 무시, 목표 이상이면 서버에 신청)
 * 먹이 게임처럼 서버 기록으로 판정하는 퀘스트는 claimServerQuest('feed-level-300') 를 부르면 됩니다.
 * 토큰을 받으면 화면에 알림이 뜨고 'rift:token-earned' 이벤트가 발생합니다.
 *
 * 서버 RPC: hub_run_start / hub_quest_claim / hub_quests (토큰은 로그인한 계정에만 지급)
 */
import { rpc } from './supabase.js';
import { getSessionToken, getNickname } from './auth.js';
import { questById } from './quests.js';

const doneKey = () => `rift:rt-done:${getNickname() ?? ''}`;
const readDone = () => { try { return JSON.parse(localStorage.getItem(doneKey()) || '[]'); } catch { return []; } };

/** 이 계정이 이미 받은 퀘스트인지 (로컬 캐시 — 서버가 최종 판정, 캐시는 불필요한 서버 호출을 줄이는 용도) */
export function isDone(id) { return readDone().includes(id); }
export function markDone(id) {
  if (!getNickname()) return;
  const d = readDone();
  if (!d.includes(id)) { d.push(id); try { localStorage.setItem(doneKey(), JSON.stringify(d)); } catch { /* 저장 불가 */ } }
}
export function setDoneList(ids) { if (getNickname()) { try { localStorage.setItem(doneKey(), JSON.stringify(ids)); } catch { /* 저장 불가 */ } } }

/** 허브가 쓰는 목록 조회. 결과: { logged_in, balance, quests:[{id,game,title,goal,reward,kind,done,progress}] } | undefined */
export async function fetchQuests() {
  const r = await rpc('hub_quests', { p_token: getSessionToken() ?? 'x'.repeat(32) }, 8000);
  if (r && Array.isArray(r.quests) && r.logged_in) setDoneList(r.quests.filter((q) => q.done).map((q) => q.id));
  return r;
}

function announce(id, balance) {
  const q = questById(id);
  window.dispatchEvent(new CustomEvent('rift:token-earned', { detail: { id, balance } }));
  if (typeof document === 'undefined' || !document.body) return;
  const el = document.createElement('div');
  el.style.cssText = 'position:fixed;left:50%;top:22px;z-index:2147482000;transform:translate(-50%,-30px);opacity:0;transition:all .45s cubic-bezier(.2,.9,.3,1.2);padding:12px 22px;border-radius:999px;background:linear-gradient(135deg,#ffd84a,#ff9f1c);color:#2a1b00;font:800 15px system-ui,sans-serif;box-shadow:0 10px 40px rgba(255,180,0,.55);pointer-events:none;white-space:nowrap';
  el.textContent = `🪙 리프트 토큰 +1 · ${q ? q.text.replace(/하세요$|세요$|으세요$/, '') : '퀘스트 완료'}`;
  document.body.appendChild(el);
  requestAnimationFrame(() => { el.style.opacity = '1'; el.style.transform = 'translate(-50%,0)'; });
  setTimeout(() => { el.style.opacity = '0'; el.style.transform = 'translate(-50%,-30px)'; setTimeout(() => el.remove(), 500); }, 4200);
}

async function claim(id, run, score) {
  const t = getSessionToken();
  if (!t) return { ok: false, error: 'not_logged_in' };
  const r = await rpc('hub_quest_claim', { p_token: t, p_quest: id, p_run: run ?? null, p_score: Math.floor(score) || 0 }, 8000);
  if (!r) return { ok: false, error: 'offline' };
  if (r.ok) { markDone(id); if (r.granted) announce(id, r.balance); }
  return r;
}

/** 서버 기록으로 판정하는 퀘스트(힘 레벨 등) 신청. 이미 받았으면 서버 호출 없이 끝. */
const serverTry = new Map();
export async function claimServerQuest(id) {
  if (!getSessionToken() || isDone(id)) return null;
  if (Date.now() - (serverTry.get(id) ?? 0) < 60000) return null;   // 아직 못 받는 상태면 1분에 한 번만 물어봄
  serverTry.set(id, Date.now());
  return claim(id, null, 0);
}

/** 판 단위 퀘스트 추적기 (서버가 판 시작 시각을 기록 → 너무 빨리 달성한 점수는 거절) */
export function createRunTracker(id) {
  const q = questById(id);
  if (!q) throw new Error(`unknown quest: ${id}`);
  let runId = null, starting = null, claiming = false, finished = false, lastTry = 0;

  return {
    id, goal: q.goal,
    /** 새 판 시작. 로그인 안 했거나 이미 받았으면 서버 호출 안 함. */
    begin() {
      runId = null; finished = false; claiming = false; lastTry = 0; starting = null;
      if (!getSessionToken() || isDone(id)) { finished = true; return Promise.resolve(); }
      starting = rpc('hub_run_start', { p_token: getSessionToken(), p_quest: id }, 6000).then((r) => {
        if (r && r.ok && r.done) { markDone(id); finished = true; }
        else if (r && r.ok && r.run) runId = r.run;
        else finished = true;       // 실패(오프라인/제한): 이번 판은 토큰 대상 아님
      });
      return starting;
    },
    /** 점수 보고. 목표 미만이면 아무것도 안 함. 서버가 '너무 빠름'이라 하면 3초 뒤 다시 시도. */
    async report(score) {
      if (finished || claiming || score < q.goal) return null;
      if (Date.now() - lastTry < 3000) return null;
      lastTry = Date.now(); claiming = true;      // await 전에 먼저 잠가서 동시 호출이 겹치지 않게 함
      try {
        if (starting) await starting;
        if (finished || !runId) { lastTry = 0; return null; }
        const r = await claim(id, runId, score);
        if (r.ok || (r.error && r.error !== 'too_fast' && r.error !== 'offline')) finished = true;
        return r;
      } finally { claiming = false; }
    },
  };
}
