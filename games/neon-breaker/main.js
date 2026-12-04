/**
 * 네온 브레이커 — 벽돌깨기
 * 패들로 공을 튕겨 벽돌을 부순다. 떨어지는 아이템: W 패들 확대, M 멀티볼, S 슬로, ♥ 생명 +1.
 */
import { runArcade, rand, clamp } from '../../shared/arcade.js';

const COLS = 10;
let S;
const ROW_COL = ['#ff4d6d', '#ff9f43', '#ffd84a', '#6dff8b', '#4dd6ff', '#9b7bff'];

function layout(api) {
  S.bw = (api.w - 24) / COLS; S.bh = Math.min(26, api.h / 22); S.top = 70;
  S.pw0 = Math.max(80, Math.min(130, api.w / 5));
}

function buildLevel(api) {
  S.bricks = [];
  const rows = Math.min(8, 4 + S.level);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < COLS; c++) {
      if (S.level > 2 && (r + c) % 7 === 3) continue; // 구멍
      const hp = (r < Math.floor((S.level - 1) / 2)) ? 2 : 1;
      S.bricks.push({ c, r, hp, max: hp });
    }
  }
}

function stick() { S.balls = [{ x: S.px, y: S.py - 12, vx: 0, vy: 0, stuck: true, r: 7 }]; }

function reset(api) {
  S = { level: 1, lives: 3, bricks: [], balls: [], items: [], parts: [], wide: 0, slow: 0, px: api.w / 2, py: api.h - 70, speed: 330 };
  layout(api); S.px = api.w / 2; S.py = api.h - 70;
  buildLevel(api); stick();
}

function launch() {
  for (const b of S.balls) if (b.stuck) { b.stuck = false; const a = -Math.PI / 2 + rand(-0.35, 0.35); b.vx = Math.cos(a) * S.speed; b.vy = Math.sin(a) * S.speed; }
}
const padW = () => S.pw0 * (S.wide > 0 ? 1.6 : 1);

function boom(x, y, col) { for (let i = 0; i < 7; i++) S.parts.push({ x, y, vx: rand(-120, 120), vy: rand(-120, 120), life: rand(0.25, 0.5), col }); }

function update(dt, api) {
  // 패들 이동
  const k = api.keys;
  if (k.has('arrowleft') || k.has('a')) S.px -= 520 * dt;
  if (k.has('arrowright') || k.has('d')) S.px += 520 * dt;
  if (api.pointer.down || (api.pointer.x && !('ontouchstart' in window))) S.px += (api.pointer.x - S.px) * Math.min(1, dt * 22);
  S.px = clamp(S.px, padW() / 2 + 6, api.w - padW() / 2 - 6);
  S.wide = Math.max(0, S.wide - dt); S.slow = Math.max(0, S.slow - dt);
  const spd = S.slow > 0 ? 0.65 : 1;

  for (const b of S.balls) {
    if (b.stuck) { b.x = S.px; b.y = S.py - 12; continue; }
    const steps = 3;
    for (let s = 0; s < steps; s++) {
      b.x += (b.vx * spd * dt) / steps; b.y += (b.vy * spd * dt) / steps;
      if (b.x < b.r) { b.x = b.r; b.vx = Math.abs(b.vx); }
      if (b.x > api.w - b.r) { b.x = api.w - b.r; b.vx = -Math.abs(b.vx); }
      if (b.y < b.r + 50) { b.y = b.r + 50; b.vy = Math.abs(b.vy); }
      // 패들
      if (b.vy > 0 && b.y + b.r >= S.py && b.y + b.r <= S.py + 16 && Math.abs(b.x - S.px) <= padW() / 2 + b.r) {
        const rel = clamp((b.x - S.px) / (padW() / 2), -1, 1);
        const sp = Math.hypot(b.vx, b.vy) * 1.012;
        const a = -Math.PI / 2 + rel * 1.05;
        b.vx = Math.cos(a) * sp; b.vy = Math.sin(a) * sp; b.y = S.py - b.r;
      }
      // 벽돌
      for (const br of S.bricks) {
        if (br.hp <= 0) continue;
        const x = 12 + br.c * S.bw, y = S.top + br.r * (S.bh + 4);
        if (b.x + b.r > x && b.x - b.r < x + S.bw - 3 && b.y + b.r > y && b.y - b.r < y + S.bh) {
          const ox = Math.min(b.x + b.r - x, x + S.bw - 3 - (b.x - b.r)), oy = Math.min(b.y + b.r - y, y + S.bh - (b.y - b.r));
          if (ox < oy) b.vx = -b.vx; else b.vy = -b.vy;
          br.hp--; api.addScore(br.max === 2 ? 15 : 10);
          boom(b.x, b.y, ROW_COL[br.r % ROW_COL.length]);
          if (br.hp <= 0 && Math.random() < 0.16) S.items.push({ x: x + S.bw / 2, y, t: ['W', 'M', 'S', '♥'][Math.floor(Math.random() * 4)] });
          break;
        }
      }
    }
  }
  S.balls = S.balls.filter((b) => b.y < api.h + 20);
  if (S.balls.length === 0) {
    S.lives--; S.wide = 0;
    if (S.lives <= 0) { api.gameOver('공을 모두 놓쳤어요'); return; }
    stick();
  }
  // 아이템
  for (const it of S.items) {
    it.y += 140 * dt;
    if (it.y > S.py - 6 && it.y < S.py + 20 && Math.abs(it.x - S.px) < padW() / 2 + 10) {
      it.dead = true; api.addScore(25);
      if (it.t === 'W') S.wide = 12;
      if (it.t === 'S') S.slow = 8;
      if (it.t === '♥') S.lives = Math.min(5, S.lives + 1);
      if (it.t === 'M') { const src = S.balls.find((b) => !b.stuck) || S.balls[0]; if (src && !src.stuck) for (const d of [-0.5, 0.5]) { const sp = Math.hypot(src.vx, src.vy), a = Math.atan2(src.vy, src.vx) + d; S.balls.push({ x: src.x, y: src.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, r: 7 }); } }
    }
    if (it.y > api.h + 20) it.dead = true;
  }
  S.items = S.items.filter((i) => !i.dead);
  for (const q of S.parts) { q.x += q.vx * dt; q.y += q.vy * dt; q.life -= dt; }
  S.parts = S.parts.filter((q) => q.life > 0);

  if (S.bricks.every((b) => b.hp <= 0)) {
    S.level++; S.speed = Math.min(560, S.speed + 28); api.addScore(100);
    buildLevel(api); stick(); S.items = []; S.lives = Math.min(5, S.lives + 1);
  }
}

function draw(ctx, api) {
  const g = ctx.createLinearGradient(0, 0, 0, api.h); g.addColorStop(0, '#0b0d26'); g.addColorStop(1, '#1b0b2e');
  ctx.fillStyle = g; ctx.fillRect(0, 0, api.w, api.h);
  for (const br of S.bricks) {
    if (br.hp <= 0) continue;
    const x = 12 + br.c * S.bw, y = S.top + br.r * (S.bh + 4), col = ROW_COL[br.r % ROW_COL.length];
    ctx.shadowColor = col; ctx.shadowBlur = 10;
    ctx.fillStyle = br.max === 2 && br.hp === 2 ? '#fff' : col;
    ctx.beginPath(); ctx.roundRect(x, y, S.bw - 3, S.bh, 6); ctx.fill();
    ctx.shadowBlur = 0;
    if (br.max === 2 && br.hp === 2) { ctx.fillStyle = col; ctx.beginPath(); ctx.roundRect(x + 4, y + 4, S.bw - 11, S.bh - 8, 4); ctx.fill(); }
  }
  for (const q of S.parts) { ctx.globalAlpha = clamp(q.life * 3, 0, 1); ctx.fillStyle = q.col; ctx.fillRect(q.x - 2, q.y - 2, 4, 4); }
  ctx.globalAlpha = 1;
  for (const it of S.items) {
    ctx.fillStyle = '#ffd84a'; ctx.beginPath(); ctx.arc(it.x, it.y, 12, 0, 7); ctx.fill();
    ctx.fillStyle = '#222'; ctx.font = '900 14px system-ui'; ctx.textAlign = 'center'; ctx.fillText(it.t, it.x, it.y + 5);
  }
  // 패들
  const pw = padW();
  ctx.shadowColor = '#4dd6ff'; ctx.shadowBlur = 16; ctx.fillStyle = S.wide > 0 ? '#ffd84a' : '#4dd6ff';
  ctx.beginPath(); ctx.roundRect(S.px - pw / 2, S.py, pw, 12, 6); ctx.fill(); ctx.shadowBlur = 0;
  for (const b of S.balls) { ctx.shadowColor = '#fff'; ctx.shadowBlur = 12; ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, 7); ctx.fill(); ctx.shadowBlur = 0; }
  if (S.balls.some((b) => b.stuck) && api.state === 'play') {
    ctx.fillStyle = 'rgba(255,255,255,.85)'; ctx.font = '800 16px system-ui'; ctx.textAlign = 'center';
    ctx.fillText(document.documentElement.dataset.input === 'touch' ? '화면을 눌러 발사!' : '스페이스 / 클릭으로 발사!', api.w / 2, api.h / 2 + 80);
  }
}

runArcade({
  slug: 'neon-breaker',
  title: '네온 브레이커',
  tag: '아케이드',
  accent: '#4dd6ff',
  desc: '공을 튕겨 네온 벽돌을 모두 깨세요. 아이템을 받으면 패들이 커지고 공이 늘어납니다.',
  howKb: '←→ / AD / 마우스: 패들 이동 · 스페이스 / 클릭: 발사 · P: 일시정지',
  howTouch: '화면을 누른 채 좌우로 드래그해서 패들 이동 · 탭해서 발사',
  reset, update, draw, resize: (api) => { if (S) { layout(api); S.py = api.h - 70; } },
  hud: () => `레벨 ${S.level} · ${'♥'.repeat(S.lives)}`,
  onKey(k) { if (k === ' ' || k === 'enter') launch(); },
  onPointer(type) { if (type === 'down') launch(); },
});
