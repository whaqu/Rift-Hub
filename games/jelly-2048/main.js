/**
 * 젤리 2048 v2 — 같은 숫자 젤리를 밀어서 합치는 퍼즐
 * 말랑한 젤리 애니메이션, 표정, 합칠 때 이펙트, 되돌리기 3회 + 망치 1회, 2048 이후에도 계속.
 */
import { runArcade, clamp } from '../../shared/arcade.js';

const N = 4;
const COLORS = {
  2: ['#ffd1dc', '#ff9eb5'], 4: ['#ffb3c6', '#ff7a9c'], 8: ['#ffc78a', '#ff9a3c'], 16: ['#ffb067', '#ff7a1c'], 32: ['#ff9b9b', '#ff4d4d'], 64: ['#ff7d7d', '#e02424'],
  128: ['#ffe27a', '#ffc21a'], 256: ['#c8f27a', '#8fd421'], 512: ['#8ff0a0', '#2fc65a'], 1024: ['#7af0d4', '#14b896'], 2048: ['#8ecbff', '#2b8cf0'], 4096: ['#c6a8ff', '#7a4cf0'], 8192: ['#f0a8ff', '#c24cf0'],
};
const MILESTONES = { 128: '와, 128 젤리!', 512: '대단해요! 512!', 1024: '1024! 거의 다 왔어요', 2048: '🎉 2048 달성! 계속 도전해 보세요', 4096: '4096! 전설의 젤리', 8192: '8192?! 믿기지 않아요' };
let S, A, uid = 1, layoutCache;

function reset(api) {
  A = api;
  S = { tiles: [], undo: 3, hammer: 1, hammerMode: false, history: [], stuck: false, best: 0, banner: null, reached: new Set(), t: 0, lastGain: 0, timer: 4.2, tMax: 4.2, chain: 0, chainT: 0, push: 0 };
  addTile(); addTile();
}
const live = () => S.tiles.filter((t) => !t.dead);
function cellsFree() { const used = new Set(live().map((t) => t.r * N + t.c)); const f = []; for (let i = 0; i < N * N; i++) if (!used.has(i)) f.push(i); return f; }
function mk(v, r, c, fromSpawn) { return { id: uid++, v, r, c, x: c, y: r, s: fromSpawn ? 0.15 : 1, sv: 0, merged: false }; }
function addTile() {
  const free = cellsFree(); if (!free.length) return;
  const i = free[Math.floor(Math.random() * free.length)];
  S.tiles.push(mk(Math.random() < 0.9 ? 2 : 4, Math.floor(i / N), i % N, true));
}
function snapshot() { return { grid: live().map((t) => [t.v, t.r, t.c]), score: A.score }; }

function move(dir, api) {
  A = api;
  if (api.state !== 'play' || S.stuck) return;
  S.hammerMode = false;
  S.tiles = S.tiles.filter((t) => !t.dead);
  const before = snapshot();
  const dr = dir === 'up' ? -1 : dir === 'down' ? 1 : 0, dc = dir === 'left' ? -1 : dir === 'right' ? 1 : 0;
  const grid = Array.from({ length: N }, () => Array(N).fill(null));
  for (const t of S.tiles) grid[t.r][t.c] = t;
  const order = [...Array(N).keys()]; if (dr > 0 || dc > 0) order.reverse();
  let changed = false, gained = 0, merges = 0, topMerge = 0;
  for (const a of order) for (let line = 0; line < N; line++) {
    const r = dr !== 0 ? a : line, c = dr !== 0 ? line : a, t = grid[r][c];
    if (!t) continue;
    let nr = r, nc = c, absorbed = false;
    while (true) {
      const tr = nr + dr, tc = nc + dc;
      if (tr < 0 || tr >= N || tc < 0 || tc >= N) break;
      const o = grid[tr][tc];
      if (!o) { nr = tr; nc = tc; continue; }
      if (o.v === t.v && !o.merged) {
        grid[r][c] = null; t.r = tr; t.c = tc; t.dead = true; o.v *= 2; o.merged = true; o.s = 1.32; o.sv = 0; gained += o.v; merges++; topMerge = Math.max(topMerge, o.v); changed = true; absorbed = true;
        mergeFx(o);
      }
      break;
    }
    if (absorbed) continue;
    if (nr !== r || nc !== c) { grid[r][c] = null; grid[nr][nc] = t; t.r = nr; t.c = nc; changed = true; t.s = 0.86; }
  }
  for (const t of S.tiles) t.merged = false;
  if (!changed) { api.fx.shake(2); return; }
  S.timer = S.tMax; S.push = 1;
  S.history.push(before); if (S.history.length > 3) S.history.shift();
  if (gained) {
    S.chain = S.chainT > 0 ? S.chain + 1 : 1; S.chainT = 1.8;
    api.addScore(gained * (merges > 1 ? 1 + 0.25 * (merges - 1) : 1) * (1 + Math.min(1.5, (S.chain - 1) * 0.1)));
    if ([4, 8, 12, 20].includes(S.chain)) { api.fx.banner(`${S.chain} CHAIN!`, '#ffe27a', '연속으로 합쳤어요'); api.fx.flash('#ffe27a', 0.25); api.sfx.play('levelup'); }
    S.lastGain = gained;
    if (merges >= 2) { const [bx, by] = boardOrigin(); api.fx.text(bx + boardSize() / 2, by - 18, `${merges}연속 합치기!`, { color: '#ffe27a', size: 22 }); }
    api.sfx.play('merge', Math.log2(topMerge));
    if (topMerge >= 128) { api.hitStop(0.06); api.fx.punch(0.03); }
    if (topMerge >= 256) { api.fx.shake(Math.min(14, Math.log2(topMerge))); api.vibrate(30); } else api.vibrate(10);
    for (const v of [128, 512, 1024, 2048, 4096, 8192]) if (topMerge >= v && !S.reached.has(v)) { S.reached.add(v); api.fx.banner(String(v), '#ffe27a', MILESTONES[v]); api.fx.flash('#fff', 0.45); api.slowmo(0.4, 0.4); api.sfx.play('fanfare'); }
  } else api.sfx.play('whoosh');
  addTile();
  checkStuck(api);
}
function mergeFx(o) {
  const [bx, by] = boardOrigin(), sz = boardSize(), gap = sz * 0.03, cell = (sz - gap * (N + 1)) / N;
  const x = bx + gap + o.c * (cell + gap) + cell / 2, y = by + gap + o.r * (cell + gap) + cell / 2, col = (COLORS[o.v] || ['#fff', '#e599f7'])[1];
  A.fx.burst(x, y, { n: 8 + Math.min(18, Math.log2(o.v) * 2), color: [col, '#fff'], speed: 170, g: 220, size: 4, circle: true });
  A.fx.ring(x, y, { r: cell * 0.9, color: col });
}
function canMove() {
  if (cellsFree().length) return true;
  const g = Array.from({ length: N }, () => Array(N).fill(0));
  for (const t of live()) g[t.r][t.c] = t.v;
  for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) { if (c + 1 < N && g[r][c] === g[r][c + 1]) return true; if (r + 1 < N && g[r][c] === g[r + 1][c]) return true; }
  return false;
}
function checkStuck(api) {
  if (canMove()) { S.stuck = false; return; }
  if (S.undo > 0 || S.hammer > 0) { S.stuck = true; S.banner = { t: '막혔어요! 되돌리기나 망치를 써 보세요', life: 4 }; return; }
  setTimeout(() => api.gameOver(S.reached.has(2048) ? '2048 달성! 더 이상 움직일 수 없어요' : '더 이상 움직일 수 없어요'), 500);
}
function doUndo(api) {
  if (api.state !== 'play' || S.undo <= 0 || !S.history.length) return;
  const h = S.history.pop(); S.undo--; S.stuck = false; S.hammerMode = false;
  S.tiles = h.grid.map(([v, r, c]) => { const t = mk(v, r, c, false); t.s = 0.7; return t; });
  api.setScore(h.score); api.sfx.play('whoosh'); api.fx.text(api.w / 2, boardOrigin()[1] - 18, '되돌렸어요', { color: '#9ad8ff', size: 20 });
}
function doHammer(api, r, c) {
  const t = live().find((x) => x.r === r && x.c === c);
  if (!t || S.hammer <= 0) return;
  S.hammer--; S.hammerMode = false; t.dead = true; t.x = t.c; t.y = t.r;
  mergeFx(t); api.sfx.play('boom'); api.fx.shake(6); S.stuck = false; checkStuck(api);
}

function boardSize() { return Math.min(A.w - 28, A.h - 270, 470); }
function boardOrigin() { const sz = boardSize(); return [(A.w - sz) / 2, (A.h - sz) / 2 + 10]; }
function buttons() {
  const [bx, by] = boardOrigin(), sz = boardSize(), y = by + sz + 18, w = Math.min(150, sz / 2 - 6);
  return [
    { id: 'undo', x: bx, y, w, h: 48, label: `↩ 되돌리기 ${S.undo}`, on: S.undo > 0 && S.history.length > 0 },
    { id: 'hammer', x: bx + sz - w, y, w, h: 48, label: `🔨 망치 ${S.hammer}`, on: S.hammer > 0 },
  ];
}

function update(dt, api) {
  A = api; S.t += dt;
  S.chainT = Math.max(0, S.chainT - dt); if (S.chainT <= 0) S.chain = 0;
  S.push = Math.max(0, S.push - dt * 6);
  // 제한 시간: 오래 고민하면 방해 젤리가 생긴다
  const hi = Math.max(2, ...live().map((t) => t.v));
  S.tMax = clamp(4.2 - (Math.log2(hi) - 3) * 0.3, 1.9, 4.2);
  if (!S.stuck && !S.hammerMode && api.score + api.time > 0) {
    S.timer -= dt;
    if (S.timer <= 0) {
      S.timer = S.tMax;
      if (cellsFree().length) { addTile(); api.sfx.play('hurt'); api.fx.shake(6); api.fx.flash('#ff2d55', 0.2); api.fx.text(api.w / 2, boardOrigin()[1] - 18, '시간 초과! 방해 젤리', { color: '#ff6b81', size: 20 }); }
      checkStuck(api);
    }
  }
  const free = cellsFree().length;
  api.danger = clamp((3 - free) / 3, 0, 1) * 0.7 + (S.timer < 1 && !S.stuck ? 0.3 : 0);
  api.intensity = clamp((16 - free) / 14 + (1 - S.timer / S.tMax) * 0.3 + S.chain / 14, 0, 1);
  api.rush = S.chain >= 4 ? 0.5 : 0;
  for (const t of S.tiles) {
    const k = Math.min(1, dt * 18);
    t.x += (t.c - t.x) * k; t.y += (t.r - t.y) * k;
    t.sv += ((1 - t.s) * 260 - t.sv * 12) * dt; t.s += t.sv * dt;
  }
  S.tiles = S.tiles.filter((t) => !(t.dead && Math.abs(t.x - t.c) < 0.05 && Math.abs(t.y - t.r) < 0.05));
  if (S.banner) { S.banner.life -= dt; if (S.banner.life <= 0) S.banner = null; }
}

function face(ctx, cell, v, t) {
  const blink = Math.floor((S.t + t.id * 1.7) * 2) % 9 === 0, ey = -cell * 0.04, ex = cell * 0.17, er = cell * 0.055;
  ctx.fillStyle = v <= 4 ? '#5a2a3c' : 'rgba(30,10,40,.78)';
  if (blink) { ctx.fillRect(-ex - er, ey, er * 2, 2); ctx.fillRect(ex - er, ey, er * 2, 2); }
  else { ctx.beginPath(); ctx.ellipse(-ex, ey, er, er * 1.25, 0, 0, 7); ctx.ellipse(ex, ey, er, er * 1.25, 0, 0, 7); ctx.fill(); }
  ctx.strokeStyle = ctx.fillStyle; ctx.lineWidth = 2.2; ctx.lineCap = 'round'; ctx.beginPath();
  const m = clamp(Math.log2(v) / 8, 0.15, 1);
  ctx.arc(0, cell * 0.06, cell * 0.1 * (0.6 + m * 0.5), 0.15 * Math.PI, 0.85 * Math.PI); ctx.stroke();
  ctx.fillStyle = 'rgba(255,90,120,.28)'; ctx.beginPath(); ctx.ellipse(-cell * 0.27, cell * 0.06, cell * 0.06, cell * 0.04, 0, 0, 7); ctx.ellipse(cell * 0.27, cell * 0.06, cell * 0.06, cell * 0.04, 0, 0, 7); ctx.fill();
}

function draw(ctx, api) {
  A = api;
  const g = ctx.createLinearGradient(0, 0, api.w, api.h); g.addColorStop(0, '#2b1055'); g.addColorStop(1, '#5f78d8'); ctx.fillStyle = g; ctx.fillRect(0, 0, api.w, api.h);
  for (let i = 0; i < 10; i++) { const x = ((i * 137 + S.t * 14 * (0.4 + (i % 3) * 0.3)) % (api.w + 80)) - 40, y = api.h - ((i * 91 + S.t * (10 + i * 3)) % (api.h + 60)); ctx.fillStyle = 'rgba(255,255,255,.07)'; ctx.beginPath(); ctx.arc(x, y, 10 + (i % 4) * 8, 0, 7); ctx.fill(); }
  const sz = boardSize(), [ox, oy] = boardOrigin(), gap = sz * 0.03, cell = (sz - gap * (N + 1)) / N;
  ctx.fillStyle = 'rgba(0,0,0,.3)'; ctx.beginPath(); ctx.roundRect(ox, oy, sz, sz, 20); ctx.fill();
  for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) { ctx.fillStyle = S.hammerMode ? 'rgba(255,200,120,.16)' : 'rgba(255,255,255,.1)'; ctx.beginPath(); ctx.roundRect(ox + gap + c * (cell + gap), oy + gap + r * (cell + gap), cell, cell, 14); ctx.fill(); }
  const tiles = [...S.tiles].sort((a, b) => (a.dead ? 0 : 1) - (b.dead ? 0 : 1));
  for (const t of tiles) {
    const x = ox + gap + t.x * (cell + gap) + cell / 2, y = oy + gap + t.y * (cell + gap) + cell / 2;
    const sx = Math.max(0.05, t.s) * (1 + (1 - Math.max(0.05, t.s)) * 0.2), sy = Math.max(0.05, t.s) * (1 - (1 - Math.max(0.05, t.s)) * 0.12);
    const [c1, c2] = COLORS[t.v] || ['#f3c8ff', '#c24cf0'];
    ctx.save(); ctx.translate(x, y); ctx.scale(sx, sy);
    ctx.fillStyle = 'rgba(0,0,0,.22)'; ctx.beginPath(); ctx.roundRect(-cell / 2 + 2, -cell / 2 + 7, cell - 4, cell - 2, 16); ctx.fill();
    const gr = ctx.createLinearGradient(0, -cell / 2, 0, cell / 2); gr.addColorStop(0, c1); gr.addColorStop(1, c2);
    ctx.fillStyle = gr; ctx.beginPath(); ctx.roundRect(-cell / 2, -cell / 2, cell, cell, 16); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.4)'; ctx.beginPath(); ctx.ellipse(-cell * 0.14, -cell * 0.33, cell * 0.24, cell * 0.075, -0.25, 0, 7); ctx.fill();
    face(ctx, cell, t.v, t);
    ctx.fillStyle = t.v <= 4 ? '#6a2f45' : '#fff'; ctx.strokeStyle = 'rgba(0,0,0,.25)'; ctx.lineWidth = 4; ctx.lineJoin = 'round';
    ctx.font = `900 ${cell * (t.v >= 1000 ? 0.27 : t.v >= 100 ? 0.31 : 0.36)}px system-ui`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    if (t.v > 4) ctx.strokeText(t.v, 0, cell * 0.28); ctx.fillText(t.v, 0, cell * 0.28);
    if (t.v >= 2048) { ctx.font = `${cell * 0.28}px system-ui`; ctx.fillText('👑', 0, -cell * 0.38); }
    ctx.restore();
  }
  ctx.textBaseline = 'alphabetic';
  // 진행도 (다음 목표)
  const best = Math.max(2, ...live().map((t) => t.v)), goal = best >= 2048 ? best * 2 : 2048;
  const pw = Math.min(sz, 380), px = (api.w - pw) / 2, py = oy - 34;
  ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.beginPath(); ctx.roundRect(px, py, pw, 12, 6); ctx.fill();
  ctx.fillStyle = '#ffe27a'; ctx.beginPath(); ctx.roundRect(px, py, Math.max(12, pw * clamp(Math.log2(best) / Math.log2(goal), 0, 1)), 12, 6); ctx.fill();
  ctx.fillStyle = '#fff'; ctx.font = '800 12px system-ui'; ctx.textAlign = 'center'; ctx.fillText(`목표 ${goal}`, api.w / 2, py - 6);
  { const tw = Math.min(sz, 380), tx = (api.w - tw) / 2, ty = oy - 16, k = clamp(S.timer / S.tMax, 0, 1); ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.fillRect(tx, ty, tw, 5); ctx.fillStyle = k < 0.3 ? '#ff4d6d' : k < 0.6 ? '#ffb347' : '#6dff8b'; ctx.fillRect(tx, ty, tw * k, 5); }
  for (const b of buttons()) {
    ctx.fillStyle = b.on ? (b.id === 'hammer' && S.hammerMode ? '#ffb347' : 'rgba(255,255,255,.92)') : 'rgba(255,255,255,.2)';
    ctx.beginPath(); ctx.roundRect(b.x, b.y, b.w, b.h, 14); ctx.fill();
    ctx.fillStyle = b.on ? '#4a2a6a' : 'rgba(255,255,255,.5)'; ctx.font = '900 16px system-ui'; ctx.textAlign = 'center'; ctx.fillText(b.label, b.x + b.w / 2, b.y + 30);
  }
  if (S.hammerMode) { ctx.fillStyle = '#ffe27a'; ctx.font = '800 15px system-ui'; ctx.textAlign = 'center'; ctx.fillText('부술 젤리를 누르세요', api.w / 2, oy + sz + 86); }
  if (S.banner) { ctx.textAlign = 'center'; ctx.font = '900 26px system-ui'; ctx.lineWidth = 6; ctx.strokeStyle = 'rgba(0,0,0,.55)'; ctx.fillStyle = '#ffe27a'; ctx.globalAlpha = clamp(S.banner.life, 0, 1); ctx.strokeText(S.banner.t, api.w / 2, oy + sz / 2); ctx.fillText(S.banner.t, api.w / 2, oy + sz / 2); ctx.globalAlpha = 1; }
  if (api.state === 'play' && api.score === 0) { ctx.fillStyle = 'rgba(255,255,255,.9)'; ctx.font = '800 15px system-ui'; ctx.textAlign = 'center'; ctx.fillText(document.documentElement.dataset.input === 'touch' ? '스와이프로 젤리를 밀어 보세요' : '방향키 / WASD로 젤리를 밀어 보세요 (Z: 되돌리기)', api.w / 2, oy + sz + 86); }
}

const KEYDIR = { arrowleft: 'left', a: 'left', arrowright: 'right', d: 'right', arrowup: 'up', w: 'up', arrowdown: 'down', s: 'down' };
runArcade({
  debugState: () => S,
  slug: 'jelly-2048', musicRoot: 116.5,
  title: '젤리 2048',
  tag: '퍼즐',
  accent: '#ff8fab',
  desc: '제한 시간 안에 밀어라! 늦으면 방해 젤리가 생기고, 연속으로 합치면 CHAIN 보너스. 말랑말랑 젤리를 밀어 같은 숫자끼리 합치세요. 되돌리기·망치로 위기를 넘기고 2048 젤리에 도전!',
  howKb: '방향키 / WASD: 젤리 밀기 · Z: 되돌리기 · H: 망치 · P: 일시정지',
  howTouch: '화면을 스와이프해서 젤리 밀기 · 아래 버튼으로 되돌리기 / 망치',
  reset, update, draw,
  hud: () => `최고 젤리 ${Math.max(0, ...live().map((t) => t.v))}`,
  onKey(k, api) {
    if (KEYDIR[k]) move(KEYDIR[k], api);
    else if (k === 'z') doUndo(api);
    else if (k === 'h' && S.hammer > 0) { S.hammerMode = !S.hammerMode; api.sfx.play('click'); }
    else if (k === 'escape') S.hammerMode = false;
  },
  onSwipe(dir, api) { if (!S.hammerMode) move(dir, api); },
  onTap(x, y, api) {
    A = api;
    for (const b of buttons()) if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) {
      if (b.id === 'undo') doUndo(api); else if (b.on) { S.hammerMode = !S.hammerMode; api.sfx.play('click'); }
      return;
    }
    if (S.hammerMode) {
      const sz = boardSize(), [ox, oy] = boardOrigin(), gap = sz * 0.03, cell = (sz - gap * (N + 1)) / N;
      const c = Math.floor((x - ox - gap / 2) / (cell + gap)), r = Math.floor((y - oy - gap / 2) / (cell + gap));
      if (r >= 0 && r < N && c >= 0 && c < N) doHammer(api, r, c);
    }
  },
});
