/**
 * Rift Hub 부정행위 억제 모듈 (소프트 억제)
 *
 * - 프로덕션 빌드에서만 동작합니다.
 * - 우클릭, F12, Ctrl/Cmd+Shift+I/J/C, Ctrl/Cmd+U 를 막습니다.
 * - console 메서드를 무력화합니다.
 * - 개발자 도구가 열린 것으로 보이면 게임 화면을 가리고 안내 문구를 띄웁니다.
 *
 * 주의: 클라이언트 측 차단은 우회가 가능합니다.
 * 점수 등 중요한 데이터는 반드시 Supabase 서버(Edge Function / RPC)에서 검증하세요.
 */

const BLOCKED_KEY_COMBOS = (e) => {
  const key = (e.key || '').toLowerCase();
  const mod = e.ctrlKey || e.metaKey;
  if (key === 'f12') return true;
  if (mod && e.shiftKey && ['i', 'j', 'c'].includes(key)) return true;
  if (mod && key === 'u') return true;
  return false;
};

const DEVTOOLS_THRESHOLD_PX = 160;

function createOverlay() {
  const overlay = document.createElement('div');
  overlay.id = 'rift-guard-overlay';
  overlay.setAttribute('role', 'alert');
  Object.assign(overlay.style, {
    position: 'fixed',
    inset: '0',
    zIndex: '2147483647',
    display: 'none',
    alignItems: 'center',
    justifyContent: 'center',
    background: 'rgba(0, 0, 0, 0.92)',
    color: '#fff',
    fontFamily: 'system-ui, sans-serif',
    fontSize: '18px',
    textAlign: 'center',
    padding: '24px',
  });
  overlay.textContent = '개발자 도구를 닫으면 게임을 계속할 수 있습니다.';
  document.body.appendChild(overlay);
  return overlay;
}

function devtoolsLikelyOpen() {
  const widthGap = window.outerWidth - window.innerWidth > DEVTOOLS_THRESHOLD_PX;
  const heightGap = window.outerHeight - window.innerHeight > DEVTOOLS_THRESHOLD_PX;
  return widthGap || heightGap;
}

/** 개발자 도구가 열려 있으면 debugger 문에서 멈추므로 시간이 길게 걸립니다 (분리된 창 대응). */
function debuggerStalls() {
  const t = performance.now();
  // eslint-disable-next-line no-debugger
  (function () { debugger; })();
  return performance.now() - t > 120;
}

/**
 * 게임 시작 전에 한 번 호출합니다.
 * @param {{ enabled?: boolean, onDetect?: () => void, onRestore?: () => void }} options
 */
export function enableDevtoolsGuard({ enabled = true, onDetect, onRestore } = {}) {
  if (!enabled) return;

  // 0) 이미 열려 있던 콘솔 화면 비우기
  try { console.clear(); } catch { /* 무시 */ }

  // 1) 콘솔 무력화
  const noop = () => {};
  for (const method of ['log', 'info', 'warn', 'error', 'debug', 'table', 'dir', 'trace', 'clear']) {
    console[method] = noop;
  }

  // 2) 우클릭 / 단축키 차단
  document.addEventListener('contextmenu', (e) => e.preventDefault());
  document.addEventListener(
    'keydown',
    (e) => {
      if (BLOCKED_KEY_COMBOS(e)) {
        e.preventDefault();
        e.stopPropagation();
      }
    },
    true,
  );

  // 3) 개발자 도구 감지 시 화면 가리기 (강제 종료는 하지 않음)
  const start = () => {
    const overlay = document.getElementById('rift-guard-overlay') || createOverlay();
    let open = false;
    setInterval(() => {
      const nowOpen = devtoolsLikelyOpen() || debuggerStalls();
      if (nowOpen !== open) {
        open = nowOpen;
        overlay.style.display = open ? 'flex' : 'none';
        if (open) onDetect?.();
        else onRestore?.();
      }
    }, 500);
  };

  if (document.body) start();
  else document.addEventListener('DOMContentLoaded', start, { once: true });
}
