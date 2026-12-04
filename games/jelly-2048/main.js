/**
 * 젤리 2048 — 같은 숫자 젤리를 밀어서 합치는 퍼즐
 */
import { runArcade, clamp } from '../../shared/arcade.js';

const N = 4;
let S;
const COLORS = {
  2: '#ffb3c6', 4: '#ff8fab', 8: '#ffa94d', 16: '#ff922b', 32: '#ff6b6b', 64: '#f03e3e',
  128: '#ffd43b', 256: '#a9e34b', 512: '#51cf66', 1024: '#38d9a9', 2048: '#4dabf7', 4096: '#9775fa', 8192: '#da77f2',
};
let uid = 1;

function reset() {
  S = { tiles: [], moved: false, won: false, anim: 0 };
  addTile(); addTile();
}
function cellsFree() {
  const used = new Set(S.tiles.filter((t) => !t.dead).map((t) => t.r * N + t.c));
  const free = [];
  for (let i = 0; i < N * N; i++) if (!used.has(i)) free.push(i);
  return free;
}
function addTile() {
  const free = cellsFree();
  if (!free.length) return;
  const i = free[Math.floor(Math.random() * free.length)];
  S.tiles.push({ id: uid++, v: Math.random() < 0.9 ? 2 : 4, r: Math.floor(i / N), c: i % N, x: i % N, y: Math.floor(i / N), pop: 0, spawn: 1 });
}

function move(dir, api) {
  if (api.state !== 'play') return;
  // 정리: 죽은 타일 제거
  S.tiles = S.tiles.filter((t) => !t.dead);
  const dr = dir === 'up' ? -1 : dir === 'down' ? 1 : 0, dc = dir === 'left' ? -1 : dir === 'right' ? 1 : 0;
  const grid = Array.from({ length: N }, () => Array(N).fill(null));
  for (const t of S.tiles) grid[t.r][t.c] = t;
  const order = [...Array(N).keys()];
  if (dr > 0 || dc > 0) order.reverse();
  let changed = false, gained = 0;
  for (const a of order) {
    // a: 이동 방향에 평행하지 않은 축의 인덱스(행 또는 열)가 아니라 줄 내 위치
    for (const line of [...Array(N).keys()]) {
      const r = dr !== 0 ? a : line, c = dr !== 0 ? line : a;
      const t = grid[r][c];
      if (!t) continue;
      let nr = r, nc = c;
      while (true) {
        const tr = nr + dr, tc = nc + dc;
        if (tr < 0 || tr >= N || tc < 0 || tc >= N) break;
        const o = grid[tr][tc];
        if (!o) { nr = tr; nc = tc; continue; }
        if (o.v === t.v && !o.merged && !o.dead) {
          // 합치기: t가 o 위치로 들어가 o를 흡수
          grid[r][c] = null;
          t.r = tr; t.c = tc; t.dead = true; o.v *= 2; o.merged = true; o.pop = 1; gained += o.v;
          changed = true; nr = -99; break;
        }
        break;
      }
      if (nr === -99) continue;
      if (nr !== r || nc !== c) { grid[r][c] = null; grid[nr][nc] = t; t.r = nr; t.c = nc; changed = true; }
    }
  }
  for (const t of S.tiles) t.merged = false;
  if (!changed) return;
  api.addScore(gained);
  addTile();
  if (S.tiles.some((t) => t.v >= 2048 && !t.dead)) S.won = true;
  if (!canMove()) setTimeout(() => api.gameOver(S.won ? '2048 달성! 더 이상 움직일 수 없어요' : '더 이상 움직일 수 없어요'), 450);
}
function canMove() {
  if (cellsFree().length) return true;
  const g = Array.from({ length: N }, () => Array(N).fill(0));
  for (const t of S.tiles) if (!t.dead) g[t.r][t.c] = t.v;
  for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) { if (c + 1 < N && g[r][c] === g[r][c + 1]) return true; if (r + 1 < N && g[r][c] === g[r + 1][c]) return true; }
  return false;
}

function update(dt) {
  const k = Math.min(1, dt * 16);
  for (const t of S.tiles) {
    t.x += (t.c - t.x) * k; t.y += (t.r - t.y) * k;
    t.pop = Math.max(0, t.pop - dt * 5); t.spawn = Math.max(0, t.spawn - dt * 6);
  }
  S.tiles = S.tiles.filter((t) => !(t.dead && Math.abs(t.x - t.c) < 0.04 && Math.abs(t.y - t.r) < 0.04));
}

function draw(ctx, api) {
  const g = ctx.createLinearGradient(0, 0, api.w, api.h); g.addColorStop(0, '#2b1055'); g.addColorStop(1, '#7597de');
  ctx.fillStyle = g; ctx.fillRect(0, 0, api.w, api.h);
  const size = Math.min(api.w - 30, api.h - 190, 480), gap = size * 0.03, cell = (size - gap * (N + 1)) / N;
  const ox = (api.w - size) / 2, oy = (api.h - size) / 2 + 24;
  ctx.fillStyle = 'rgba(0,0,0,.28)'; ctx.beginPath(); ctx.roundRect(ox, oy, size, size, 18); ctx.fill();
  for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
    ctx.fillStyle = 'rgba(255,255,255,.1)'; ctx.beginPath(); ctx.roundRect(ox + gap + c * (cell + gap), oy + gap + r * (cell + gap), cell, cell, 12); ctx.fill();
  }
  const tiles = [...S.tiles].sort((a, b) => (a.dead ? 0 : 1) - (b.dead ? 0 : 1));
  for (const t of tiles) {
    const sc = (1 + t.pop * 0.18) * (1 - t.spawn * 0.7);
    const x = ox + gap + t.x * (cell + gap), y = oy + gap + t.y * (cell + gap);
    ctx.save(); ctx.translate(x + cell / 2, y + cell / 2); ctx.scale(sc, sc);
    ctx.fillStyle = COLORS[t.v] || '#e599f7';
    ctx.beginPath(); ctx.roundRect(-cell / 2, -cell / 2, cell, cell, 14); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.35)'; ctx.beginPath(); ctx.ellipse(-cell * 0.18, -cell * 0.3, cell * 0.22, cell * 0.08, -0.4, 0, 7); ctx.fill();
    ctx.fillStyle = t.v <= 4 ? '#5a2a3c' : '#fff';
    ctx.font = `900 ${cell * (t.v >= 1000 ? 0.3 : t.v >= 100 ? 0.38 : 0.46)}px system-ui`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(t.v, 0, cell * 0.04);
    ctx.restore();
  }
  ctx.textBaseline = 'alphabetic';
  if (api.state === 'play' && api.score === 0) {
    ctx.fillStyle = 'rgba(255,255,255,.85)'; ctx.font = '800 16px system-ui'; ctx.textAlign = 'center';
    ctx.fillText(document.documentElement.dataset.input === 'touch' ? '스와이프로 젤리를 밀어 보세요' : '방향키 / WASD로 젤리를 밀어 보세요', api.w / 2, oy - 14);
  }
}

const KEYDIR = { arrowleft: 'left', a: 'left', arrowright: 'right', d: 'right', arrowup: 'up', w: 'up', arrowdown: 'down', s: 'down' };
runArcade({
  debugState: () => S,
  slug: 'jelly-2048',
  title: '젤리 2048',
  tag: '퍼즐',
  accent: '#ff8fab',
  desc: '같은 숫자의 젤리를 밀어 합치세요. 2048 젤리를 만들 수 있을까요?',
  howKb: '방향키 / WASD: 젤리 밀기 · P: 일시정지',
  howTouch: '화면을 스와이프해서 젤리 밀기',
  reset, update, draw,
  hud: () => `최고 젤리 ${Math.max(0, ...S.tiles.filter((t) => !t.dead).map((t) => t.v))}`,
  onKey(k, api) { if (KEYDIR[k]) move(KEYDIR[k], api); },
  onSwipe(dir, api) { move(dir, api); },
});
