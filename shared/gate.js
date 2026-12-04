/**
 * Rift Hub 직접 접근 차단 게이트
 *
 * - 허브 화면에서 게임을 실행할 때 launchGame()을 사용합니다.
 * - 게임 페이지는 시작 시 requireHubLaunch()를 호출합니다.
 * - 허브를 거치지 않고 주소를 직접 입력하거나 북마크로 들어온 경우 경고 화면을 띄웁니다.
 *
 * 주의: 이 게이트는 클라이언트 측 UX 차단입니다. 개발자 도구로 우회할 수 있으므로
 * 실제 접근 제어가 필요한 데이터는 Supabase 서버 측에서 검증해야 합니다.
 */

/** false면 직접 접속 차단을 하지 않습니다. 임시 중단용 스위치. */
export const GATE_ENABLED = false;

const LAUNCH_KEY = 'rift:launch';
const LAUNCH_TTL_MS = 10 * 60 * 1000; // 10분

/**
 * 허브 화면에서 게임을 실행할 때 호출합니다.
 * @param {string} slug 게임 id (games.json의 id)
 * @param {string} gameUrl 이동할 게임 페이지 주소
 */
export function launchGame(slug, gameUrl) {
  // 새 창(탭)에서 열어도 실행 기록이 보이도록 localStorage에 남깁니다 (10분 유효).
  try {
    localStorage.setItem(LAUNCH_KEY, JSON.stringify({ slug, t: Date.now() }));
  } catch {
    sessionStorage.setItem(LAUNCH_KEY, JSON.stringify({ slug, t: Date.now() }));
  }
  // 클릭 직후 호출돼야 팝업 차단에 걸리지 않습니다. 막히면 현재 창에서 이동합니다.
  const w = window.open(gameUrl, '_blank');
  if (w) {
    try { w.opener = null; } catch { /* 무시 */ }
  } else {
    window.location.href = gameUrl;
  }
}

function isValidLaunch(slug) {
  try {
    const data = JSON.parse(localStorage.getItem(LAUNCH_KEY) || sessionStorage.getItem(LAUNCH_KEY) || 'null');
    if (!data || data.slug !== slug) return false;
    return Date.now() - data.t < LAUNCH_TTL_MS;
  } catch {
    return false;
  }
}

function renderBlockScreen() {
  document.documentElement.innerHTML = '';
  const style = document.createElement('style');
  style.textContent = `
    html, body { margin: 0; height: 100%; background: #0a0000; color: #ff3b3b;
      font-family: system-ui, sans-serif; }
    .wrap { height: 100%; display: flex; flex-direction: column;
      align-items: center; justify-content: center; text-align: center; padding: 24px; }
    h1 { font-size: 64px; letter-spacing: 6px; margin: 0 0 20px; color: #ff1a1a;
      text-shadow: 0 0 18px #ff0000, 0 0 40px #800000; }
    p { color: #ffb3b3; font-size: 18px; line-height: 1.6; margin: 8px 0; }
    p.strong { color: #ff3b3b; font-size: 24px; font-weight: bold; }
    a { margin-top: 28px; padding: 14px 28px; border: 2px solid #ff3b3b; color: #ff3b3b;
      text-decoration: none; font-weight: bold; }
    a:hover { background: #ff3b3b; color: #0a0000; }
  `;
  document.head.appendChild(style);

  const wrap = document.createElement('div');
  wrap.className = 'wrap';
  wrap.innerHTML = `
    <h1>ACCESS DENIED</h1>
    <p class="strong">허가되지 않은 접속 경로입니다.</p>
    <p>이 게임은 리프트 허브를 통해서만 실행할 수 있습니다.</p>
    <p>주소를 직접 입력하거나 링크로 들어온 접속을 차단했습니다.</p>
    <p>정상적인 경로로 다시 접속하십시오.</p>
  `;
  document.body.appendChild(wrap);
}

/**
 * 게임 페이지 시작 시 한 번 호출합니다. 유효한 허브 실행이 아니면 차단 화면을 띄우고 false를 반환합니다.
 * @param {string} slug 이 게임의 id
 * @returns {boolean}
 */
export function requireHubLaunch(slug) {
  if (!GATE_ENABLED) return true; // 임시 중단 중 (다시 켜려면 GATE_ENABLED = true)
  if (isValidLaunch(slug)) return true;
  renderBlockScreen();
  return false;
}
