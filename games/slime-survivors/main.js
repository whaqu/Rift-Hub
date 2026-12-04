/**
 * 슬라임 서바이벌 — 자동 공격 서바이벌
 * 이동만 하면 가장 가까운 적에게 자동으로 발사. 경험치 구슬을 모아 레벨업하고 강화를 고른다.
 */
import { runArcade, rand, clamp } from '../../shared/arcade.js';

const UPGRADES = [
  { id: 'rate', name: '빠른 손', desc: '공격 속도 +20%', apply: (p) => { p.fireRate *= 1.2; } },
  { id: 'multi', name: '다중 발사', desc: '발사체 +1', apply: (p) => { p.shots += 1; } },
  { id: 'dmg', name: '날카로운 가시', desc: '공격력 +30%', apply: (p) => { p.dmg *= 1.3; } },
  { id: 'speed', name: '가벼운 몸', desc: '이동 속도 +15%', apply: (p) => { p.speed *= 1.15; } },
  { id: 'hp', name: '튼튼한 몸', desc: '최대 체력 +30, 체력 회복', apply: (p) => { p.maxHp += 30; p.hp = Math.min(p.maxHp, p.hp + 40); } },
  { id: 'magnet', name: '자석', desc: '구슬 흡수 범위 +40%', apply: (p) => { p.magnet *= 1.4; } },
  { id: 'pierce', name: '관통', desc: '발사체가 적을 1회 더 관통', apply: (p) => { p.pierce += 1; } },
  { id: 'nova', name: '충격파', desc: '주변을 주기적으로 밀쳐내는 충격파', apply: (p) => { p.nova += 1; } },
];

let S;

function reset() {
  S = {
    p: { x: 0, y: 0, r: 14, hp: 100, maxHp: 100, speed: 170, fireRate: 2, shots: 1, dmg: 10, magnet: 70, pierce: 0, nova: 0, inv: 0, cd: 0, novaCd: 4, face: 1 },
    enemies: [], bullets: [], gems: [], parts: [], texts: [],
    xp: 0, lvl: 1, need: 5, kills: 0, spawn: 0, choosing: null, stick: null, cam: { x: 0, y: 0 },
  };
}

function spawnEnemy(api) {
  const t = api.time;
  const ang = rand(0, Math.PI * 2);
  const dist = Math.hypot(api.w, api.h) / 2 + 40;
  let type = 'a';
  const roll = Math.random();
  if (t > 30 && roll < 0.2) type = 'fast';
  if (t > 60 && roll > 0.88) type = 'tank';
  const base = { a: [1, 55, 12, '#ff6b81'], fast: [0.6, 110, 9, '#ffa94d'], tank: [6, 38, 20, '#9b59ff'] }[type];
  const scale = 1 + t / 70;
  S.enemies.push({
    x: S.p.x + Math.cos(ang) * dist, y: S.p.y + Math.sin(ang) * dist,
    hp: 12 * base[0] * scale, maxHp: 12 * base[0] * scale, sp: base[1] * (1 + Math.min(0.6, t / 400)), r: base[2], col: base[3], hit: 0, type,
  });
}

function nearest() {
  let best = null, bd = 1e9;
  for (const e of S.enemies) { const d = (e.x - S.p.x) ** 2 + (e.y - S.p.y) ** 2; if (d < bd) { bd = d; best = e; } }
  return bd < 420 * 420 ? best : null;
}

function offerUpgrades() {
  const pool = [...UPGRADES].sort(() => Math.random() - 0.5).slice(0, 3);
  S.choosing = pool;
}
function pick(i) {
  if (!S.choosing || !S.choosing[i]) return;
  S.choosing[i].apply(S.p);
  S.choosing = null;
  S.stick = null;
}

function pop(x, y, col, n = 6) {
  for (let i = 0; i < n; i++) S.parts.push({ x, y, vx: rand(-90, 90), vy: rand(-90, 90), life: rand(0.25, 0.5), col });
}

function update(dt, api) {
  if (S.choosing) return;
  const p = S.p;
  // 이동 입력
  let ix = 0, iy = 0;
  const k = api.keys;
  if (k.has('arrowleft') || k.has('a')) ix -= 1;
  if (k.has('arrowright') || k.has('d')) ix += 1;
  if (k.has('arrowup') || k.has('w')) iy -= 1;
  if (k.has('arrowdown') || k.has('s')) iy += 1;
  if (S.stick) {
    const dx = api.pointer.x - S.stick.x, dy = api.pointer.y - S.stick.y;
    const d = Math.hypot(dx, dy);
    if (d > 8) { const m = Math.min(1, d / 60); ix += (dx / d) * m; iy += (dy / d) * m; }
  }
  const len = Math.hypot(ix, iy);
  if (len > 1) { ix /= len; iy /= len; }
  p.x += ix * p.speed * dt; p.y += iy * p.speed * dt;
  if (ix) p.face = ix > 0 ? 1 : -1;
  p.inv = Math.max(0, p.inv - dt);

  // 자동 공격
  p.cd -= dt;
  if (p.cd <= 0) {
    const t = nearest();
    if (t) {
      p.cd = 1 / p.fireRate;
      const base = Math.atan2(t.y - p.y, t.x - p.x);
      for (let i = 0; i < p.shots; i++) {
        const a = base + (i - (p.shots - 1) / 2) * 0.18;
        S.bullets.push({ x: p.x, y: p.y, vx: Math.cos(a) * 380, vy: Math.sin(a) * 380, life: 1.1, dmg: p.dmg, pierce: p.pierce, hit: new Set() });
      }
    }
  }
  // 충격파
  if (p.nova) {
    p.novaCd -= dt;
    if (p.novaCd <= 0) {
      p.novaCd = Math.max(1.5, 5 - p.nova * 0.6);
      S.nova = { t: 0, r: 0, max: 80 + p.nova * 25 };
      for (const e of S.enemies) {
        const d = Math.hypot(e.x - p.x, e.y - p.y);
        if (d < S.nova.max) { e.hp -= p.dmg * 1.5; e.hit = 0.1; const a = Math.atan2(e.y - p.y, e.x - p.x); e.x += Math.cos(a) * 60; e.y += Math.sin(a) * 60; }
      }
    }
  }
  if (S.nova) { S.nova.t += dt; S.nova.r = (S.nova.t / 0.35) * S.nova.max; if (S.nova.t > 0.35) S.nova = null; }

  // 적 생성 (시간이 지날수록 빽빽해짐)
  S.spawn -= dt;
  const rate = clamp(0.9 - api.time / 110, 0.12, 0.9);
  while (S.spawn <= 0) { spawnEnemy(api); S.spawn += rate; if (S.enemies.length > 260) break; }

  // 적 이동 + 접촉
  for (const e of S.enemies) {
    const a = Math.atan2(p.y - e.y, p.x - e.x);
    e.x += Math.cos(a) * e.sp * dt; e.y += Math.sin(a) * e.sp * dt;
    e.hit = Math.max(0, e.hit - dt);
    if (Math.hypot(e.x - p.x, e.y - p.y) < e.r + p.r && p.inv <= 0) {
      p.hp -= e.type === 'tank' ? 18 : 10; p.inv = 0.8;
      pop(p.x, p.y, '#ff4d6d', 8);
      if (p.hp <= 0) { api.gameOver('슬라임이 터졌어요!'); return; }
    }
  }
  // 적끼리 겹침 방지 (가벼운 밀어내기)
  for (let i = 0; i < S.enemies.length; i += 2) {
    const a = S.enemies[i], b = S.enemies[(i * 7 + 3) % S.enemies.length];
    if (a === b) continue;
    const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy), m = a.r + b.r;
    if (d > 0 && d < m) { const push = (m - d) / 2; a.x -= (dx / d) * push; a.y -= (dy / d) * push; b.x += (dx / d) * push; b.y += (dy / d) * push; }
  }

  // 발사체
  for (const b of S.bullets) {
    b.x += b.vx * dt; b.y += b.vy * dt; b.life -= dt;
    for (const e of S.enemies) {
      if (b.life <= 0) break;
      if (b.hit.has(e) || e.hp <= 0) continue;
      if (Math.hypot(e.x - b.x, e.y - b.y) < e.r + 5) {
        e.hp -= b.dmg; e.hit = 0.08; b.hit.add(e);
        pop(b.x, b.y, '#fff', 3);
        if (b.pierce-- <= 0) b.life = 0;
      }
    }
  }
  S.bullets = S.bullets.filter((b) => b.life > 0);

  // 처치
  const alive = [];
  for (const e of S.enemies) {
    if (e.hp > 0) { alive.push(e); continue; }
    S.kills++; api.addScore(e.type === 'tank' ? 30 : 10);
    pop(e.x, e.y, e.col, 8);
    S.gems.push({ x: e.x, y: e.y, v: e.type === 'tank' ? 4 : 1 });
  }
  S.enemies = alive;

  // 구슬
  for (const g of S.gems) {
    const d = Math.hypot(p.x - g.x, p.y - g.y);
    if (d < p.magnet || g.pull) { g.pull = true; const a = Math.atan2(p.y - g.y, p.x - g.x); g.x += Math.cos(a) * 320 * dt; g.y += Math.sin(a) * 320 * dt; }
    if (d < p.r + 6) { g.dead = true; S.xp += g.v; api.addScore(1); }
  }
  S.gems = S.gems.filter((g) => !g.dead);
  if (S.xp >= S.need) { S.xp -= S.need; S.lvl++; S.need = Math.round(S.need * 1.35 + 2); offerUpgrades(); }

  for (const q of S.parts) { q.x += q.vx * dt; q.y += q.vy * dt; q.life -= dt; }
  S.parts = S.parts.filter((q) => q.life > 0);
  S.cam.x += (p.x - S.cam.x) * Math.min(1, dt * 8); S.cam.y += (p.y - S.cam.y) * Math.min(1, dt * 8);
}

function choiceRects(api) {
  const w = Math.min(190, (api.w - 40) / 3 - 8), h = 150, gap = 12;
  const total = w * 3 + gap * 2, x0 = (api.w - total) / 2, y = api.h / 2 - h / 2;
  if (w < 120) { // 좁은 화면: 세로 배치
    const ww = Math.min(300, api.w - 40), hh = 80;
    return [0, 1, 2].map((i) => ({ x: (api.w - ww) / 2, y: api.h / 2 - 130 + i * (hh + 10), w: ww, h: hh }));
  }
  return [0, 1, 2].map((i) => ({ x: x0 + i * (w + gap), y, w, h }));
}

function draw(ctx, api) {
  const p = S.p, cx = api.w / 2 - S.cam.x, cy = api.h / 2 - S.cam.y;
  // 바닥 격자
  ctx.fillStyle = '#16301f'; ctx.fillRect(0, 0, api.w, api.h);
  ctx.strokeStyle = 'rgba(255,255,255,.05)'; ctx.lineWidth = 1;
  const step = 64, ox = ((cx % step) + step) % step, oy = ((cy % step) + step) % step;
  ctx.beginPath();
  for (let x = ox; x < api.w; x += step) { ctx.moveTo(x, 0); ctx.lineTo(x, api.h); }
  for (let y = oy; y < api.h; y += step) { ctx.moveTo(0, y); ctx.lineTo(api.w, y); }
  ctx.stroke();

  for (const g of S.gems) { ctx.fillStyle = '#5ee6ff'; ctx.beginPath(); ctx.arc(g.x + cx, g.y + cy, 4 + g.v * 0.6, 0, 7); ctx.fill(); }
  if (S.nova) { ctx.strokeStyle = `rgba(150,230,255,${1 - S.nova.t / 0.35})`; ctx.lineWidth = 5; ctx.beginPath(); ctx.arc(p.x + cx, p.y + cy, S.nova.r, 0, 7); ctx.stroke(); }
  for (const e of S.enemies) {
    const x = e.x + cx, y = e.y + cy;
    if (x < -40 || y < -40 || x > api.w + 40 || y > api.h + 40) continue;
    ctx.fillStyle = e.hit > 0 ? '#fff' : e.col;
    ctx.beginPath(); ctx.arc(x, y, e.r, 0, 7); ctx.fill();
    ctx.fillStyle = '#220'; ctx.beginPath(); ctx.arc(x - e.r * 0.3, y - e.r * 0.15, e.r * 0.14, 0, 7); ctx.arc(x + e.r * 0.3, y - e.r * 0.15, e.r * 0.14, 0, 7); ctx.fill();
    if (e.maxHp > 20) { ctx.fillStyle = 'rgba(0,0,0,.5)'; ctx.fillRect(x - e.r, y - e.r - 8, e.r * 2, 4); ctx.fillStyle = '#7dff6b'; ctx.fillRect(x - e.r, y - e.r - 8, e.r * 2 * clamp(e.hp / e.maxHp, 0, 1), 4); }
  }
  ctx.fillStyle = '#fff59a';
  for (const b of S.bullets) { ctx.beginPath(); ctx.arc(b.x + cx, b.y + cy, 5, 0, 7); ctx.fill(); }
  for (const q of S.parts) { ctx.globalAlpha = clamp(q.life * 3, 0, 1); ctx.fillStyle = q.col; ctx.fillRect(q.x + cx - 2, q.y + cy - 2, 4, 4); }
  ctx.globalAlpha = 1;

  // 플레이어 슬라임
  const px = p.x + cx, py = p.y + cy;
  const squish = 1 + Math.sin(performance.now() / 120) * 0.06;
  if (!(p.inv > 0 && Math.floor(performance.now() / 70) % 2)) {
    ctx.fillStyle = '#6dff8b';
    ctx.beginPath(); ctx.ellipse(px, py + 2, p.r * 1.1 / squish, p.r * squish, 0, 0, 7); ctx.fill();
    ctx.fillStyle = '#133'; ctx.beginPath(); ctx.arc(px - 5 + p.face * 2, py - 2, 2.6, 0, 7); ctx.arc(px + 5 + p.face * 2, py - 2, 2.6, 0, 7); ctx.fill();
  }
  // 조이스틱
  if (S.stick) {
    ctx.strokeStyle = 'rgba(255,255,255,.35)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(S.stick.x, S.stick.y, 50, 0, 7); ctx.stroke();
    const dx = api.pointer.x - S.stick.x, dy = api.pointer.y - S.stick.y, d = Math.min(50, Math.hypot(dx, dy)), a = Math.atan2(dy, dx);
    ctx.fillStyle = 'rgba(255,255,255,.45)'; ctx.beginPath(); ctx.arc(S.stick.x + Math.cos(a) * d, S.stick.y + Math.sin(a) * d, 22, 0, 7); ctx.fill();
  }
  // 체력/경험치 바
  const bw = Math.min(360, api.w - 40), bx = (api.w - bw) / 2, by = api.h - 38;
  ctx.fillStyle = 'rgba(0,0,0,.55)'; ctx.fillRect(bx, by, bw, 12); ctx.fillStyle = '#5ee6ff'; ctx.fillRect(bx, by, bw * clamp(S.xp / S.need, 0, 1), 12);
  ctx.fillStyle = 'rgba(0,0,0,.55)'; ctx.fillRect(bx, by + 16, bw, 12); ctx.fillStyle = '#ff6b81'; ctx.fillRect(bx, by + 16, bw * clamp(p.hp / p.maxHp, 0, 1), 12);
  ctx.fillStyle = '#fff'; ctx.font = '800 12px system-ui'; ctx.textAlign = 'center'; ctx.fillText(`Lv ${S.lvl}`, api.w / 2, by - 4);

  if (S.choosing) {
    ctx.fillStyle = 'rgba(0,0,0,.6)'; ctx.fillRect(0, 0, api.w, api.h);
    ctx.fillStyle = '#fff'; ctx.font = '900 26px system-ui'; ctx.fillText('레벨 업! 강화를 고르세요', api.w / 2, api.h / 2 - (choiceRects(api)[0].h > 100 ? 110 : 160));
    choiceRects(api).forEach((r, i) => {
      ctx.fillStyle = '#1d2a55'; ctx.strokeStyle = '#6dff8b'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.roundRect(r.x, r.y, r.w, r.h, 14); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#6dff8b'; ctx.font = '900 20px system-ui'; ctx.fillText(S.choosing[i].name, r.x + r.w / 2, r.y + 36);
      ctx.fillStyle = '#dfe6ff'; ctx.font = '600 14px system-ui'; wrapText(ctx, S.choosing[i].desc, r.x + r.w / 2, r.y + 62, r.w - 24, 19);
      ctx.fillStyle = '#9ab'; ctx.font = '700 12px system-ui'; if (document.documentElement.dataset.input !== 'touch') ctx.fillText(`[${i + 1}]`, r.x + r.w - 20, r.y + 20);
    });
  }
}

function wrapText(ctx, text, x, y, maxW, lh) {
  let line = '';
  for (const ch of text) {
    if (ctx.measureText(line + ch).width > maxW && line) { ctx.fillText(line, x, y); y += lh; line = ch; } else line += ch;
  }
  ctx.fillText(line, x, y);
}

runArcade({
  debugState: () => S,
  slug: 'slime-survivors',
  title: '슬라임 서바이벌',
  tag: '서바이벌',
  accent: '#6dff8b',
  desc: '몰려오는 적을 피해 움직이면 자동으로 공격! 구슬을 모아 레벨업하고 강화를 골라 최대한 오래 살아남으세요.',
  howKb: 'WASD / 방향키: 이동 · 1 2 3: 강화 선택 · P: 일시정지',
  howTouch: '화면을 누른 채 드래그해서 이동 · 강화 카드를 눌러 선택',
  reset, update, draw,
  hud: () => `처치 ${S.kills}`,
  onKey(k) { if (S.choosing && ['1', '2', '3'].includes(k)) pick(Number(k) - 1); },
  onPointer(type, x, y, api) {
    if (S.choosing) return;
    if (type === 'down') S.stick = { x, y };
    if (type === 'up') S.stick = null;
  },
  onTap(x, y, api) {
    if (!S.choosing) return;
    choiceRects(api).forEach((r, i) => { if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) pick(i); });
  },
});
