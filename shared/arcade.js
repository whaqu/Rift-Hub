/**
 * Rift Hub 아케이드 공용 틀 (2D 캔버스 게임용)
 *
 * 게임은 정의 객체(def)만 넘기면 타이틀 / 일시정지 / 게임오버 화면, 최고 점수 저장,
 * 입력 모드(터치·키보드), 크기 맞춤, 허브 닉네임 표시, 숨김 탭 자동 일시정지를 얻습니다.
 *
 *   runArcade({
 *     slug, title, tag, desc, accent, howKb, howTouch,
 *     reset(api),            // 새 판 준비 (타이틀 배경용으로도 한 번 호출됨)
 *     update(dt, api),       // 초 단위 dt (최대 0.05)
 *     draw(ctx, api),        // css px 좌표계 (api.w × api.h)
 *     onKey(key, api), onTap(x, y, api), onSwipe(dir, api), onPointer(type, x, y, api),
 *     hud(api) -> 문자열      // 오른쪽 위 보조 표시 (선택)
 *   });
 *
 * api: { w, h, ctx, score, best, state, keys:Set, pointer:{x,y,down}, time,
 *        addScore(n), setScore(n), gameOver(msg) }
 */
import { requireHubLaunch } from './gate.js';
import { initInputMode } from './input.js';
import { getNickname } from './auth.js';
import { createFx, sfx, isMuted, setMuted, unlockAudio } from './fx.js';

const SWIPE_MIN = 28;

export function runArcade(def) {
  if (!requireHubLaunch(def.slug)) return;
  initInputMode();
  const SAVE_KEY = `rift:${def.slug}`;
  const load = () => { try { return { best: 0, ...JSON.parse(localStorage.getItem(SAVE_KEY) || '{}') }; } catch { return { best: 0 }; } };
  const save = (d) => { try { localStorage.setItem(SAVE_KEY, JSON.stringify(d)); } catch { /* 저장소 사용 불가 */ } };

  document.title = def.title;
  if (def.accent) document.documentElement.style.setProperty('--accent', def.accent);
  document.documentElement.classList.add('ar-idle');

  const root = document.createElement('div');
  root.innerHTML = `
    <canvas id="ar-canvas"></canvas>
    <div id="ar-hud">
      <div class="sc"><small>점수</small><span id="ar-score">0</span></div>
      <div class="mid"><div id="ar-best"></div><div id="ar-extra"></div></div>
      <button id="ar-mute" aria-label="소리">🔊</button>
      <button id="ar-pause" aria-label="일시정지">⏸</button>
    </div>
    <div class="ar-screen" id="ar-title"><div class="ar-panel">
      <span class="ar-tag">${def.tag || ''}</span>
      <h1>${def.title}</h1><p>${def.desc || ''}</p>
      <div class="ar-stats"><div><b id="ar-tbest">0</b>최고 점수</div></div>
      <button class="ar-btn" id="ar-start">시작하기</button>
      <div class="ar-how"><div class="touchOnly">${def.howTouch || ''}</div><div class="kbOnly">${def.howKb || ''}</div></div>
      <div class="ar-nick" id="ar-nick"></div>
      <a class="ar-back" href="../../index.html">← 허브로</a>
    </div></div>
    <div class="ar-screen" id="ar-over" hidden><div class="ar-panel">
      <h2 id="ar-otitle">게임 오버</h2>
      <div class="ar-new" id="ar-onew" hidden>★ 최고 기록! ★</div>
      <div class="ar-stats"><div><b id="ar-oscore">0</b>점수</div><div><b id="ar-obest">0</b>최고</div></div>
      <button class="ar-btn" id="ar-retry">다시 하기</button>
      <a class="ar-back" href="../../index.html">허브로 돌아가기</a>
    </div></div>
    <div class="ar-screen" id="ar-pausescr" hidden><div class="ar-panel">
      <h2>일시정지</h2>
      <button class="ar-btn" id="ar-resume">계속하기</button>
      <a class="ar-back" href="../../index.html">허브로 나가기</a>
    </div></div>`;
  while (root.firstChild) document.body.appendChild(root.firstChild);
  const $ = (id) => document.getElementById(id);

  const canvas = $('ar-canvas');
  const ctx = canvas.getContext('2d');
  let saved = load();

  const api = {
    w: 0, h: 0, ctx, score: 0, best: saved.best, state: 'title', time: 0,
    keys: new Set(), pointer: { x: 0, y: 0, down: false }, fx: createFx(), sfx,
    vibrate(ms) { try { navigator.vibrate?.(ms); } catch { /* 무시 */ } },
    setScore(n) { this.score = Math.max(0, Math.floor(n)); },
    addScore(n) { this.setScore(this.score + n); },
    gameOver(msg) { finish(msg); },
  };

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    api.w = window.innerWidth; api.h = window.innerHeight;
    canvas.width = Math.round(api.w * dpr); canvas.height = Math.round(api.h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    def.resize?.(api);
  }
  window.addEventListener('resize', resize);
  resize();

  function setState(s) {
    api.state = s;
    $('ar-title').hidden = s !== 'title';
    $('ar-over').hidden = s !== 'over';
    $('ar-pausescr').hidden = s !== 'pause';
    document.documentElement.classList.toggle('ar-idle', s === 'title');
  }
  function refreshNick() {
    const n = getNickname();
    $('ar-nick').textContent = n ? `👤 ${n}` : '손님으로 플레이 중 (허브에서 로그인하면 닉네임이 표시돼요)';
  }
  refreshNick();
  window.addEventListener('rift:auth-change', refreshNick);

  const muteBtn = $('ar-mute');
  const syncMute = () => { muteBtn.textContent = isMuted() ? '🔇' : '🔊'; };
  syncMute();
  muteBtn.addEventListener('click', () => { setMuted(!isMuted()); syncMute(); sfx.play('click'); });
  window.addEventListener('pointerdown', unlockAudio, { once: true });
  window.addEventListener('keydown', unlockAudio, { once: true });

  function start() {
    api.fx.clear(); sfx.play('click');
    api.score = 0; api.time = 0; api.keys.clear(); api.pointer.down = false;
    def.reset(api);
    setState('play');
  }
  let overAt = 0;
  function finish(msg) {
    if (api.state !== 'play') return;
    const isBest = api.score > api.best;
    if (isBest) { api.best = api.score; saved.best = api.best; save(saved); }
    $('ar-otitle').textContent = msg || '게임 오버';
    $('ar-onew').hidden = !isBest || api.score === 0;
    $('ar-oscore').textContent = api.score; $('ar-obest').textContent = api.best;
    overAt = performance.now();
    sfx.play(isBest && api.score > 0 ? 'fanfare' : 'over'); api.vibrate(120);
    setState('over');
  }
  function pause() { if (api.state === 'play') setState('pause'); }
  function resume() { if (api.state === 'pause') { setState('play'); last = performance.now(); } }

  $('ar-start').addEventListener('click', start);
  $('ar-retry').addEventListener('click', () => { if (performance.now() - overAt > 400) start(); });
  $('ar-resume').addEventListener('click', resume);
  $('ar-pause').addEventListener('click', () => (api.state === 'play' ? pause() : resume()));
  document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
  window.addEventListener('blur', pause);

  const PREVENT = new Set(['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' ', 'spacebar']);
  window.addEventListener('keydown', (e) => {
    const k = (e.key || '').toLowerCase();
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (PREVENT.has(k)) e.preventDefault();
    if (api.state === 'title') { if (k === ' ' || k === 'enter') { e.preventDefault(); start(); } return; }
    if (api.state === 'over') { if ((k === ' ' || k === 'enter') && performance.now() - overAt > 400) { e.preventDefault(); start(); } return; }
    if (api.state === 'pause') { if (k === 'p' || k === 'escape' || k === 'enter') resume(); return; }
    if (k === 'p' || k === 'escape') { pause(); return; }
    if (!e.repeat) { api.keys.add(k); def.onKey?.(k, api); }
  });
  window.addEventListener('keyup', (e) => api.keys.delete((e.key || '').toLowerCase()));

  // 포인터: 탭 / 스와이프 / 이동
  let down = null;
  canvas.addEventListener('pointerdown', (e) => {
    api.pointer.x = e.clientX; api.pointer.y = e.clientY; api.pointer.down = true;
    down = { x: e.clientX, y: e.clientY, t: performance.now() };
    try { canvas.setPointerCapture(e.pointerId); } catch { /* 무시 */ }
    if (api.state === 'play') def.onPointer?.('down', e.clientX, e.clientY, api);
  });
  canvas.addEventListener('pointermove', (e) => {
    api.pointer.x = e.clientX; api.pointer.y = e.clientY;
    if (api.state === 'play') def.onPointer?.('move', e.clientX, e.clientY, api);
  });
  const up = (e) => {
    api.pointer.down = false;
    if (api.state === 'play') def.onPointer?.('up', e.clientX, e.clientY, api);
    if (!down || api.state !== 'play') { down = null; return; }
    const dx = e.clientX - down.x, dy = e.clientY - down.y;
    const dist = Math.hypot(dx, dy);
    if (dist >= SWIPE_MIN && performance.now() - down.t < 700) {
      const dir = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up');
      def.onSwipe?.(dir, api);
    } else {
      def.onTap?.(e.clientX, e.clientY, api);
    }
    down = null;
  };
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', () => { api.pointer.down = false; down = null; });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  // 메인 루프
  let last = performance.now();
  let lastScore = -1;
  function frame(now) {
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
    last = now;
    if (api.state === 'play') { api.time += dt; def.update(dt, api); }
    if (api.state !== 'pause') api.fx.update(dt);
    ctx.clearRect(0, 0, api.w, api.h);
    ctx.save();
    if (api.fx.shakeAmt > 0) ctx.translate((Math.random() - 0.5) * api.fx.shakeAmt, (Math.random() - 0.5) * api.fx.shakeAmt);
    def.draw(ctx, api);
    api.fx.draw(ctx);
    ctx.restore();
    if (api.state === 'play' && api.score !== lastScore) { lastScore = api.score; $('ar-score').textContent = api.score; }
    if (api.state !== 'title') {
      $('ar-best').textContent = `최고 ${api.best}`;
      $('ar-extra').textContent = def.hud ? def.hud(api) : '';
    }
    requestAnimationFrame(frame);
  }
  $('ar-tbest').textContent = api.best;
  def.reset(api); // 타이틀 배경용
  setState('title');
  requestAnimationFrame(frame);
  api.setBestUi = () => { $('ar-tbest').textContent = api.best; };
  const titleObs = new MutationObserver(() => api.setBestUi());
  titleObs.observe($('ar-title'), { attributes: true, attributeFilter: ['hidden'] });

  if (new URLSearchParams(location.search).get('debug') === '1') window.__arcade = { api, def, start };
  return api;
}

/** 공용 도우미 */
export const rand = (a, b) => a + Math.random() * (b - a);
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export function roundRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y); ctx.arcTo(x + w, y, x + w, y + h, rr); ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr); ctx.arcTo(x, y, x + w, y, rr); ctx.closePath();
}
