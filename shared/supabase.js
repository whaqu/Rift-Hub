/**
 * Rift Hub 공유 Supabase 클라이언트 (REST 직접 호출, 의존성 없음)
 *
 * - 프로젝트: Rift-Hub (lrrpkjpnbvvsstvtclfe)
 * - 프론트에는 publishable key만 둡니다. service_role 키는 절대 넣지 마세요.
 * - 쓰기 권한은 RLS로 막혀 있어서, 로그인한 어드민만 추가/수정/삭제할 수 있습니다.
 */
export const SUPABASE_URL = 'https://lrrpkjpnbvvsstvtclfe.supabase.co';
export const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_B-I2zH75mQl1tDX-nQwXSA_q7FgmR6Q';

/** 어드민 쓰기 전용 Edge Function (비밀번호는 서버에서 검증) */
export const HUB_ADMIN_URL = `${SUPABASE_URL}/functions/v1/hub-admin`;

const headers = {
  apikey: SUPABASE_PUBLISHABLE_KEY,
  Authorization: `Bearer ${SUPABASE_PUBLISHABLE_KEY}`,
};

/** 허브에 등록된 외부 게임 목록을 가져옵니다. 실패하면 null을 반환합니다. */
export async function fetchHubGames() {
  try {
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/hub_games?select=*&order=created_at.asc`,
      { headers, signal: AbortSignal.timeout(8000) },
    );
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

/* ───────── 게임 서버 연동 공통 (모든 게임이 공유) ─────────
 * 규칙: 게임 전용 DB 객체는 `<slug>_*` (feed-animals → feed_animals_*), 허브 공용은 `hub_*`.
 * 게임은 테이블에 직접 접근하지 않고 RPC(`<slug>_함수`)만 호출합니다.
 * 본인 확인은 로그인 대신 기기 토큰(localStorage, 서버에는 해시만 저장)으로 합니다.
 */
const TOKEN_KEY = 'rift:device-token';

/** 이 기기의 비밀 토큰 (없으면 생성). 지우면 서버의 기록과 연결이 끊깁니다. */
export function getDeviceToken() {
  try {
    let t = localStorage.getItem(TOKEN_KEY);
    if (!t || t.length < 32) {
      const b = new Uint8Array(24);
      crypto.getRandomValues(b);
      t = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
      localStorage.setItem(TOKEN_KEY, t);
    }
    return t;
  } catch {
    return null; // 저장소를 못 쓰는 환경(시크릿 모드 등): 서버 기능 비활성
  }
}

let lastStatus = 200;
/** 마지막 RPC가 402(Supabase 사용량 한도 초과로 서비스 제한)였는지 — 연결 문제와 구분해 안내하기 위함 */
export function isQuotaBlocked() { return lastStatus === 402; }
export const QUOTA_MESSAGE = 'The server is over its usage limit for now. Try again later.';

/** RPC 호출. 실패(네트워크/서버 오류/시간 초과)하면 undefined. 서버가 null을 돌려주면 null. */
export async function rpc(fn, args = {}, timeoutMs = 6000) {
  if (globalThis.__riftBlocked) return undefined;   // 다른 기기로 밀려난 페이지는 서버 호출을 멈춘다 (session-watch.js)
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, {
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify(args),
      signal: ctrl.signal,
    });
    lastStatus = res.status;
    if (!res.ok) return undefined;
    return await res.json();
  } catch {
    lastStatus = 0;
    return undefined;
  } finally {
    clearTimeout(timer);
  }
}
