/**
 * 계정당 동시 접속 1개 — 같은 계정으로 다른 기기에서 로그인하면 지금 접속 중인 기기는 내보냅니다.
 *
 * 서버(hub_make_session)가 새 로그인 때 기존 세션을 모두 무효로 만들고, 이 모듈이 로그인 상태일 때만
 * 주기적으로(탭이 보일 때 15초마다 + 탭 복귀/포커스 시) hub_me 로 확인합니다. 밀려났으면:
 *   - 게임 페이지: 안내 화면을 띄우고 서버 호출을 멈춘 뒤 3초 후 허브로 이동
 *   - 허브: 로그아웃 상태로 바꾸고 안내 메시지만 표시
 * guard-boot.js 가 불러오므로 허브와 모든 게임에 자동 적용됩니다 (새 페이지도 guard-boot 만 넣으면 됨).
 */
import { getSessionToken, refreshSession, KICKED_EVENT } from './auth.js';

export const CHECK_MS = 15000;
const MESSAGE = '다른 기기에서 같은 계정으로 접속해서 이 기기는 로그아웃되었어요.';
const inGame = /\/games\//.test(location.pathname);
const hubUrl = new URL('../index.html', import.meta.url).href;

let busy = false;
export async function check() {
  if (busy || !getSessionToken()) return;
  busy = true;
  try { await refreshSession(); } finally { busy = false; }
}

function box(html) {
  const el = document.createElement('div');
  el.setAttribute('role', 'alertdialog');
  el.style.cssText = 'position:fixed;inset:0;z-index:2147483000;display:grid;place-items:center;padding:20px;background:rgba(6,4,16,.82);backdrop-filter:blur(6px);font-family:system-ui,sans-serif;';
  el.innerHTML = `<div style="max-width:380px;width:100%;padding:26px 22px;border-radius:22px;background:#1b1736;border:1px solid rgba(139,107,255,.55);color:#f3f0ff;text-align:center;box-shadow:0 20px 60px rgba(0,0,0,.6)">${html}</div>`;
  document.body.appendChild(el);
  return el;
}

function onKicked() {
  if (document.getElementById('rift-kicked')) return;
  if (inGame) {
    globalThis.__riftBlocked = true;
    const el = box(`<div style="font-size:34px">🚪</div><h2 style="margin:8px 0;font-size:19px">다른 기기에서 접속했어요</h2>
      <p style="margin:0 0 14px;font-size:14px;line-height:1.5;color:#c9c2ee">${MESSAGE}<br><span id="rift-kicked-sec">3</span>초 뒤 허브로 이동해요.</p>
      <a href="${hubUrl}?kicked=1" style="display:inline-block;padding:11px 24px;border-radius:999px;background:#8b6bff;color:#fff;font-weight:700;text-decoration:none">지금 허브로</a>`);
    el.id = 'rift-kicked';
    let n = 3;
    const t = setInterval(() => {
      n -= 1;
      const s = document.getElementById('rift-kicked-sec');
      if (s) s.textContent = String(Math.max(n, 0));
      if (n <= 0) { clearInterval(t); location.href = `${hubUrl}?kicked=1`; }
    }, 1000);
  } else {
    showHubNotice();
  }
}

function showHubNotice() {
  // The hub is English and black and white; the game variant above keeps the Korean text.
  const el = document.createElement('div');
  el.id = 'rift-kicked';
  el.setAttribute('role', 'alertdialog');
  el.style.cssText = 'position:fixed;inset:0;z-index:2147483000;display:grid;place-items:center;padding:20px;background:rgba(0,0,0,.78);backdrop-filter:blur(6px);font-family:Pretendard,"Noto Sans KR",system-ui,sans-serif;';
  el.innerHTML = `<div style="max-width:380px;width:100%;padding:24px 22px;border-radius:20px;background:linear-gradient(160deg,#1f1f1f,#0f0f0f);box-shadow:inset 0 0 0 1px rgba(255,255,255,.12),0 40px 80px -30px #000;color:#fff;text-align:center">
    <h2 style="margin:0 0 8px;font-size:21px;letter-spacing:-.03em">Signed in somewhere else</h2>
    <p style="margin:0 0 16px;font-size:14px;line-height:1.5;color:#8a8a8a">This account was opened on another device, so this one was logged out. Log in again to continue here.</p>
    <button type="button" style="height:38px;padding:0 24px;border:0;border-radius:99px;background:linear-gradient(180deg,#fff,#c9c9c9);color:#000;font-weight:600;font-size:14px;cursor:pointer">OK</button></div>`;
  document.body.appendChild(el);
  el.querySelector('button').addEventListener('click', () => el.remove());
}

window.addEventListener(KICKED_EVENT, onKicked);

if (typeof document !== 'undefined') {
  // 게임에서 밀려나 허브로 오면 ?kicked=1 → 안내 후 주소 정리
  const q = new URLSearchParams(location.search);
  if (!inGame && q.get('kicked') === '1') {
    q.delete('kicked');
    history.replaceState(null, '', location.pathname + (q.toString() ? `?${q}` : '') + location.hash);
    const run = () => showHubNotice();
    document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', run) : run();
  }
  setInterval(() => { if (!document.hidden) check(); }, CHECK_MS);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) check(); });
  window.addEventListener('focus', check);
  setTimeout(check, 3000);
}
