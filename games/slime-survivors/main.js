/**
 * 슬라임 서바이벌 v2 — 자동 공격 서바이벌
 * 무기 4종(마법탄·회전 칼날·충격파·번개 사슬)을 키우고, 적 6종과 보스를 버티며 최대한 오래 생존.
 * 이동만 하면 자동 공격. 구슬 → 레벨업 → 강화 3택1. 보스를 잡으면 보너스 강화.
 */
import { runArcade, rand, clamp } from '../../shared/arcade.js';

/* ───────── 데이터 ───────── */
const WEAPONS = {
  bolt:  { name: '마법탄', icon: '✨', max: 6, text: ['기본 발사체', '공격 속도 증가', '발사체 +1', '공격력·관통 증가', '발사체 +1', '관통 +1, 공격력 증가'] },
  orbit: { name: '회전 칼날', icon: '🌀', max: 5, text: ['칼날 2개가 주변을 돈다', '칼날 +1', '공격력 증가', '칼날 +1', '칼날 +1, 공격력 증가'] },
  nova:  { name: '충격파', icon: '💥', max: 5, text: ['주기적으로 밀쳐내는 충격파', '범위·공격력 증가', '더 자주', '범위·공격력 증가', '더 자주, 아주 강하게'] },
  chain: { name: '번개 사슬', icon: '⚡', max: 5, text: ['가까운 적에게 번개가 튄다', '튀는 횟수 +1', '공격력 증가', '튀는 횟수 +1, 더 자주', '튀는 횟수 +2, 공격력 증가'] },
};
const STATS = {
  speed:  { name: '가벼운 몸', icon: '👟', max: 5, text: '이동 속도 +12%' },
  hp:     { name: '튼튼한 몸', icon: '🛡️', max: 5, text: '최대 체력 +25, 체력 회복' },
  magnet: { name: '자석', icon: '🧲', max: 4, text: '구슬 흡수 범위 +35%' },
  regen:  { name: '재생', icon: '💚', max: 4, text: '체력이 천천히 회복' },
  dmg:    { name: '날카로운 가시', icon: '🗡️', max: 5, text: '모든 공격력 +20%' },
  rate:   { name: '빠른 손', icon: '⚙️', max: 4, text: '모든 공격 속도 +18%' },
};
const BOLT = { shots: [1, 1, 2, 2, 3, 3], rate: [1.8, 2.3, 2.3, 2.8, 2.8, 3.4], pierce: [0, 0, 0, 1, 1, 2], dmg: [10, 10, 10, 13, 13, 16] };
const ORBIT = { n: [2, 3, 3, 4, 5], dmg: [8, 8, 11, 11, 15] };
const NOVA = { every: [5, 4.5, 3.6, 3.2, 2.4], r: [90, 110, 125, 150, 175], dmg: [18, 24, 28, 36, 48] };
const CHAIN = { every: [3.2, 2.8, 2.6, 2.1, 1.6], jumps: [2, 3, 3, 4, 6], dmg: [20, 24, 30, 36, 46] };

const KINDS = {
  blob:     { hp: 12, sp: 55, r: 12, col: '#ff6b81', dmg: 10, xp: 1 },
  bat:      { hp: 7,  sp: 108, r: 9,  col: '#ffa94d', dmg: 8,  xp: 1 },
  tank:     { hp: 70, sp: 36, r: 21, col: '#9b59ff', dmg: 18, xp: 4 },
  splitter: { hp: 30, sp: 50, r: 16, col: '#4dd6ff', dmg: 10, xp: 2 },
  mini:     { hp: 6,  sp: 88, r: 8,  col: '#8fe8ff', dmg: 6,  xp: 1 },
  shooter:  { hp: 22, sp: 46, r: 13, col: '#ffd84a', dmg: 9,  xp: 3 },
  boss:     { hp: 900, sp: 46, r: 44, col: '#ff3d6e', dmg: 26, xp: 30 },
};

let S, A;
const pad = (n) => String(n).padStart(2, '0');
const toS = (x, y) => [x - S.cam.x + A.w / 2, y - S.cam.y + A.h / 2];
const lv = (id) => S.p.w[id] || 0;
const st = (id) => S.p.s[id] || 0;
const maxHp = () => 100 + 25 * st('hp');
const dmgMul = () => 1 + 0.2 * st('dmg');
const rateMul = () => 1 + 0.18 * st('rate');

function reset(api) {
  A = api;
  S = {
    p: { x: 0, y: 0, r: 14, hp: 100, speed: 170, inv: 0, face: 1, w: { bolt: 1 }, s: {}, cd: 0, novaT: 3, chainT: 2, ang: 0, shots: 0 },
    enemies: [], bullets: [], ebullets: [], gems: [], pickups: [],
    xp: 0, lvl: 1, need: 5, kills: 0, spawn: 0, swarmT: 25, bossT: 70, bossN: 0, boss: null,
    combo: 0, comboT: 0, bestCombo: 0, dash: 0, dashCd: 0, dx: 0, dy: 0, ghosts: [],
    choosing: null, chooseTitle: '', pendingChoices: 0, stick: null, cam: { x: 0, y: 0 }, bolts: [], novaFx: null, banner: null, magnetBoost: 0,
  };
}

/* ───────── 강화 ───────── */
function offerUpgrades(title = '레벨 업! 강화를 고르세요') {
  const pool = [];
  for (const id of Object.keys(WEAPONS)) if (lv(id) < WEAPONS[id].max) pool.push({ kind: 'w', id, w: lv(id) === 0 ? 1.6 : 1 });
  for (const id of Object.keys(STATS)) if (st(id) < STATS[id].max) pool.push({ kind: 's', id, w: 1 });
  const out = [];
  while (out.length < 3 && pool.length) {
    const total = pool.reduce((a, b) => a + b.w, 0);
    let r = Math.random() * total, i = 0;
    while (i < pool.length - 1 && (r -= pool[i].w) > 0) i++;
    out.push(pool.splice(i, 1)[0]);
  }
  if (!out.length) { S.p.hp = maxHp(); return; }
  S.choosing = out; S.chooseTitle = title;
  A.sfx.play('levelup'); A.fx.flash('#6dff8b', 0.3); A.fx.punch(0.04);
}
function describe(o) {
  if (o.kind === 'w') { const L = lv(o.id); return { name: WEAPONS[o.id].name, icon: WEAPONS[o.id].icon, lvl: L, max: WEAPONS[o.id].max, text: WEAPONS[o.id].text[L], isNew: L === 0 }; }
  return { name: STATS[o.id].name, icon: STATS[o.id].icon, lvl: st(o.id), max: STATS[o.id].max, text: STATS[o.id].text, isNew: false };
}
function pick(i) {
  const o = S.choosing?.[i]; if (!o) return;
  const p = S.p;
  if (o.kind === 'w') p.w[o.id] = lv(o.id) + 1; else p.s[o.id] = st(o.id) + 1;
  if (o.id === 'hp') p.hp = Math.min(maxHp(), p.hp + 40);
  p.speed = 170 * (1 + 0.12 * st('speed'));
  S.choosing = null; S.stick = null;
  A.sfx.play('power');
  const [sx, sy] = toS(p.x, p.y);
  A.fx.ring(sx, sy, { r: 70, color: '#6dff8b' }); A.fx.burst(sx, sy, { n: 18, color: ['#6dff8b', '#fff'], speed: 160, g: 120 });
  if (S.pendingChoices > 0) { S.pendingChoices--; offerUpgrades(); }
}

/* ───────── 적 ───────── */
function spawnEnemy(kind, x, y) {
  const K = KINDS[kind], scale = 1 + A.time / 85;
  const hp = kind === 'boss' ? K.hp * (1 + S.bossN * 0.7) : K.hp * scale;
  const e = { kind, x, y, hp, maxHp: hp, sp: K.sp * (1 + Math.min(0.5, A.time / 420)), r: K.r, col: K.col, dmg: K.dmg, hit: 0, ob: 0, shootT: rand(1, 2.2), ph: rand(0, 6) };
  S.enemies.push(e); return e;
}
function edgePos() {
  const ang = rand(0, Math.PI * 2), d = Math.hypot(A.w, A.h) / 2 + 40;
  return [S.p.x + Math.cos(ang) * d, S.p.y + Math.sin(ang) * d];
}
function pickKind(t) {
  const r = Math.random();
  if (t > 70 && r > 0.93) return 'shooter';
  if (t > 40 && r > 0.86) return 'splitter';
  if (t > 50 && r > 0.8) return 'tank';
  if (t > 22 && r > 0.72) return 'bat';
  return 'blob';
}
function nearest(maxD = 460, from = S.p, skip) {
  let best = null, bd = maxD * maxD;
  for (const e of S.enemies) { if (e === skip || e.hp <= 0) continue; const d = (e.x - from.x) ** 2 + (e.y - from.y) ** 2; if (d < bd) { bd = d; best = e; } }
  return best;
}

function hurtEnemy(e, dmg, o = {}) {
  e.hp -= dmg; e.hit = 0.09;
  const [sx, sy] = toS(e.x, e.y);
  if (!o.quiet) A.fx.text(sx, sy - e.r - 6, String(Math.round(dmg)), { size: 14, life: 0.55, rise: 28, color: dmg > 30 ? '#ffd84a' : '#fff' });
  A.fx.burst(sx, sy, { n: 3, color: '#fff', speed: 90, size: 2.5, life: 0.3 });
}
function playerHurt(d) {
  const p = S.p; if (p.inv > 0) return;
  p.hp -= d; p.inv = 0.8;
  const [sx, sy] = toS(p.x, p.y);
  A.fx.burst(sx, sy, { n: 14, color: ['#ff4d6d', '#fff'], speed: 170, g: 80 }); A.fx.shake(9); A.sfx.play('hurt'); A.vibrate(40);
  A.fx.text(sx, sy - 24, `-${d}`, { color: '#ff6b81', size: 22 });
  A.hitStop(0.07); A.fx.flash('#ff2d55', 0.28); A.fx.punch(0.03); S.combo = 0;
  if (p.hp <= 0) A.gameOver(`${pad(Math.floor(A.time / 60))}:${pad(Math.floor(A.time % 60))} 생존!`);
}
function killEnemy(e) {
  S.kills++; S.combo++; S.comboT = 2.2; S.bestCombo = Math.max(S.bestCombo, S.combo);
  A.addScore((e.kind === 'boss' ? 300 : e.kind === 'tank' ? 30 : 10) * (1 + Math.floor(S.combo / 15) * 0.25));
  if ([10, 25, 50, 100, 150, 200, 300, 400, 500].includes(S.combo)) {
    const names = { 10: '난타!', 25: '폭주!', 50: '학살!', 100: '전설의 슬라임!' };
    A.fx.banner(`${S.combo} COMBO`, '#ffd84a', names[S.combo] || '멈출 수 없다!'); A.fx.flash('#ffd84a', 0.3); A.fx.punch(0.05); A.sfx.play('levelup'); A.addScore(S.combo * 5);
  }
  if (e.kind === 'tank' || e.kind === 'shooter') { A.hitStop(0.04); A.fx.shake(5); }
  const [sx, sy] = toS(e.x, e.y);
  A.fx.burst(sx, sy, { n: e.kind === 'boss' ? 60 : 9, color: [e.col, '#fff'], speed: e.kind === 'boss' ? 300 : 140, g: 60, size: 4, life: 0.6 });
  A.sfx.play('hit', S.kills % 7);
  if (e.kind === 'splitter') for (let i = 0; i < 2; i++) { const m = spawnEnemy('mini', e.x + rand(-10, 10), e.y + rand(-10, 10)); m.hp = m.maxHp = 6 + A.time / 30; }
  const K = KINDS[e.kind];
  S.gems.push({ x: e.x, y: e.y, v: K.xp });
  const roll = Math.random();
  if (e.kind !== 'mini') {
    if (roll < 0.025) S.pickups.push({ x: e.x, y: e.y, t: 'heart' });
    else if (roll < 0.035) S.pickups.push({ x: e.x, y: e.y, t: 'magnet' });
    else if (roll < 0.04) S.pickups.push({ x: e.x, y: e.y, t: 'bomb' });
  }
  if (e.kind === 'boss') {
    A.fx.shake(18); A.sfx.play('boom'); A.fx.ring(sx, sy, { r: 240, color: '#ffd84a', width: 8 }); A.hitStop(0.18); A.slowmo(0.3, 0.7); A.fx.flash('#fff', 0.6); A.fx.banner('보스 격파!', '#ff3d6e', '+보너스 강화');
    for (const o of S.enemies) if (o !== e && o.kind !== 'boss') o.hp = 0;
    S.boss = null; 
    for (let i = 0; i < 5; i++) S.pickups.push({ x: e.x + rand(-50, 50), y: e.y + rand(-50, 50), t: 'heart' });
    for (let i = 0; i < 25; i++) S.gems.push({ x: e.x + rand(-80, 80), y: e.y + rand(-80, 80), v: 3 });
    offerUpgrades('보스 보상! 강화를 고르세요');
  }
}

/* ───────── 업데이트 ───────── */
function update(dt, api) {
  A = api;
  if (S.choosing) return;
  const p = S.p, t = api.time;
  let ix = 0, iy = 0;
  const k = api.keys;
  if (k.has('arrowleft') || k.has('a')) ix -= 1;
  if (k.has('arrowright') || k.has('d')) ix += 1;
  if (k.has('arrowup') || k.has('w')) iy -= 1;
  if (k.has('arrowdown') || k.has('s')) iy += 1;
  if (S.stick) {
    const dx = api.pointer.x - S.stick.x, dy = api.pointer.y - S.stick.y, d = Math.hypot(dx, dy);
    if (d > 8) { const m = Math.min(1, d / 60); ix += (dx / d) * m; iy += (dy / d) * m; }
  }
  const len = Math.hypot(ix, iy); if (len > 1) { ix /= len; iy /= len; }
  if (ix || iy) { S.dx = ix; S.dy = iy; }
  S.comboT -= dt; if (S.comboT <= 0 && S.combo) { if (S.combo >= 10) api.fx.text(api.w / 2, api.h * 0.4, `콤보 종료 ${S.combo}`, { size: 18, color: '#9fb4ff' }); S.combo = 0; }
  S.dashCd = Math.max(0, S.dashCd - dt);
  if (S.dash > 0) {
    S.dash -= dt; p.inv = Math.max(p.inv, 0.12);
    p.x += S.dx * 640 * dt; p.y += S.dy * 640 * dt;
    S.ghosts.push({ x: p.x, y: p.y, life: 0.22 });
    for (const e of S.enemies) if (e.ob <= 0 && Math.hypot(e.x - p.x, e.y - p.y) < e.r + 26) { hurtEnemy(e, 22 * dmgMul()); e.ob = 0.3; }
  } else { p.x += ix * p.speed * dt; p.y += iy * p.speed * dt; }
  for (const g of S.ghosts) g.life -= dt; S.ghosts = S.ghosts.filter((g) => g.life > 0);
  api.danger = clamp((0.42 - p.hp / maxHp()) / 0.42, 0, 1);
  api.intensity = clamp(0.12 + S.enemies.length / 110 + t / 420 + (S.boss ? 0.3 : 0) + S.combo / 160, 0, 1);
  api.rush = S.dash > 0 ? 0.7 : 0;
  if (ix) p.face = ix > 0 ? 1 : -1;
  p.inv = Math.max(0, p.inv - dt);
  if (st('regen')) p.hp = Math.min(maxHp(), p.hp + st('regen') * 0.7 * dt);

  // 마법탄
  p.cd -= dt;
  if (p.cd <= 0) {
    const tg = nearest(430);
    if (tg) {
      const L = lv('bolt') - 1;
      p.cd = 1 / (BOLT.rate[L] * rateMul());
      const base = Math.atan2(tg.y - p.y, tg.x - p.x), n = BOLT.shots[L];
      for (let i = 0; i < n; i++) {
        const a = base + (i - (n - 1) / 2) * 0.2;
        S.bullets.push({ x: p.x, y: p.y, vx: Math.cos(a) * 400, vy: Math.sin(a) * 400, life: 1.1, dmg: BOLT.dmg[L] * dmgMul(), pierce: BOLT.pierce[L], hit: new Set() });
      }
      api.sfx.play('shoot');
    }
  }
  // 회전 칼날
  if (lv('orbit')) {
    const L = lv('orbit') - 1, n = ORBIT.n[L]; p.ang += dt * 3.4;
    for (let i = 0; i < n; i++) {
      const a = p.ang + (i * Math.PI * 2) / n, bx = p.x + Math.cos(a) * 58, by = p.y + Math.sin(a) * 58;
      for (const e of S.enemies) {
        if (e.ob > 0 || e.hp <= 0) continue;
        if (Math.hypot(e.x - bx, e.y - by) < e.r + 11) { hurtEnemy(e, ORBIT.dmg[L] * dmgMul()); e.ob = 0.35; }
      }
    }
  }
  // 충격파
  if (lv('nova')) {
    p.novaT -= dt;
    if (p.novaT <= 0) {
      const L = lv('nova') - 1; p.novaT = NOVA.every[L] / rateMul();
      S.novaFx = { t: 0, max: NOVA.r[L] };
      for (const e of S.enemies) {
        const d = Math.hypot(e.x - p.x, e.y - p.y);
        if (d < NOVA.r[L] + e.r) { hurtEnemy(e, NOVA.dmg[L] * dmgMul()); if (e.kind !== 'boss') { const a = Math.atan2(e.y - p.y, e.x - p.x); e.x += Math.cos(a) * 70; e.y += Math.sin(a) * 70; } }
      }
      api.sfx.play('whoosh'); api.fx.shake(3);
    }
  }
  if (S.novaFx) { S.novaFx.t += dt; if (S.novaFx.t > 0.4) S.novaFx = null; }
  // 번개 사슬
  if (lv('chain')) {
    p.chainT -= dt;
    if (p.chainT <= 0) {
      const L = lv('chain') - 1; let tg = nearest(340); p.chainT = CHAIN.every[L] / rateMul();
      if (tg) {
        let from = p; const used = new Set(); const pts = [[p.x, p.y]];
        for (let j = 0; j < CHAIN.jumps[L] && tg; j++) {
          used.add(tg); hurtEnemy(tg, CHAIN.dmg[L] * dmgMul()); pts.push([tg.x, tg.y]); from = tg;
          tg = nearest(170, from, null); if (tg && used.has(tg)) { let c = null, bd = 170 * 170; for (const e of S.enemies) { if (used.has(e) || e.hp <= 0) continue; const d = (e.x - from.x) ** 2 + (e.y - from.y) ** 2; if (d < bd) { bd = d; c = e; } } tg = c; }
        }
        S.bolts.push({ pts, life: 0.22 }); api.sfx.play('shoot'); api.fx.shake(2);
      }
    }
  }
  for (const b of S.bolts) b.life -= dt;
  S.bolts = S.bolts.filter((b) => b.life > 0);

  // 생성
  S.spawn -= dt;
  const rate = clamp(0.6 - t / 150, 0.1, 0.6);
  let guard = 0;
  while (S.spawn <= 0 && guard++ < 4) { const [x, y] = edgePos(); spawnEnemy(pickKind(t), x, y); S.spawn += rate; if (S.enemies.length > 230) { S.spawn = 0.3; break; } }
  S.swarmT -= dt;
  if (S.swarmT <= 0) {
    S.swarmT = Math.max(13, 28 - t / 14); api.fx.banner('포위당했다!', '#ff6b81', '대시로 뚫고 나가세요'); api.sfx.play('boom'); api.fx.shake(8); api.fx.flash('#ff2d55', 0.2);
    for (let i = 0; i < 18; i++) { const a = (i / 18) * Math.PI * 2, d = Math.hypot(api.w, api.h) / 2 + 30; spawnEnemy(t > 40 ? 'bat' : 'blob', p.x + Math.cos(a) * d, p.y + Math.sin(a) * d); }
  }
  S.bossT -= dt;
  if (S.bossT <= 0 && !S.boss) {
    S.bossT = 75; const [x, y] = edgePos(); S.boss = spawnEnemy('boss', x, y); S.bossN++;
    api.fx.banner('⚠ 슬라임 킹 등장!', '#ff3d6e', '쓰러뜨리면 보너스 강화'); api.sfx.play('boom'); api.fx.shake(12); api.fx.flash('#ff2d55', 0.35); api.slowmo(0.45, 0.5);
  }

  // 적 이동
  for (const e of S.enemies) {
    const dx = p.x - e.x, dy = p.y - e.y, d = Math.hypot(dx, dy) || 1;
    e.hit = Math.max(0, e.hit - dt); e.ob = Math.max(0, e.ob - dt); e.ph += dt * 6;
    let move = 1;
    if (e.kind === 'shooter') {
      if (d < 230) move = -0.6; else if (d < 290) move = 0;
      e.shootT -= dt;
      if (e.shootT <= 0 && d < 420) { e.shootT = 2.3; S.ebullets.push({ x: e.x, y: e.y, vx: (dx / d) * 150, vy: (dy / d) * 150, life: 4 }); }
    }
    if (e.kind === 'boss') {
      e.shootT -= dt;
      if (e.shootT <= 0) { e.shootT = 3.2; for (let i = 0; i < 4; i++) { const a = rand(0, 6.28); spawnEnemy('blob', e.x + Math.cos(a) * 60, e.y + Math.sin(a) * 60); } }
    }
    e.x += (dx / d) * e.sp * dt * move; e.y += (dy / d) * e.sp * dt * move;
    if (d < e.r + p.r) playerHurt(e.dmg);
  }
  if (p.hp <= 0) return;
  for (let i = 0; i < S.enemies.length; i += 2) { // 가벼운 겹침 해소
    const a = S.enemies[i], b = S.enemies[(i * 7 + 3) % S.enemies.length];
    if (a === b) continue;
    const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy), m = a.r + b.r;
    if (d > 0 && d < m) { const push = (m - d) / 2; a.x -= (dx / d) * push; a.y -= (dy / d) * push; b.x += (dx / d) * push; b.y += (dy / d) * push; }
  }
  for (const b of S.ebullets) {
    b.x += b.vx * dt; b.y += b.vy * dt; b.life -= dt;
    if (Math.hypot(b.x - p.x, b.y - p.y) < p.r + 5) { b.life = 0; playerHurt(8); }
  }
  S.ebullets = S.ebullets.filter((b) => b.life > 0);

  // 발사체
  for (const b of S.bullets) {
    b.x += b.vx * dt; b.y += b.vy * dt; b.life -= dt;
    for (const e of S.enemies) {
      if (b.life <= 0) break;
      if (b.hit.has(e) || e.hp <= 0) continue;
      if (Math.hypot(e.x - b.x, e.y - b.y) < e.r + 5) { hurtEnemy(e, b.dmg); b.hit.add(e); if (b.pierce-- <= 0) b.life = 0; }
    }
  }
  S.bullets = S.bullets.filter((b) => b.life > 0);

  // 처치
  const alive = [];
  for (const e of S.enemies) { if (e.hp > 0) alive.push(e); else killEnemy(e); }
  S.enemies = alive;
  if (S.boss && S.boss.hp <= 0) S.boss = null;

  // 구슬 / 아이템
  const mag = 70 * (1 + 0.35 * st('magnet'));
  S.magnetBoost = Math.max(0, S.magnetBoost - dt);
  for (const g of S.gems) {
    const d = Math.hypot(p.x - g.x, p.y - g.y);
    if (d < mag || g.pull || S.magnetBoost > 0) { g.pull = true; const a = Math.atan2(p.y - g.y, p.x - g.x); g.x += Math.cos(a) * 360 * dt; g.y += Math.sin(a) * 360 * dt; }
    if (d < p.r + 7) { g.dead = true; S.xp += g.v; api.addScore(1); api.sfx.play('coin', Math.min(10, S.xp)); }
  }
  S.gems = S.gems.filter((g) => !g.dead);
  if (S.gems.length > 400) S.gems.splice(0, S.gems.length - 400);
  for (const it of S.pickups) {
    if (Math.hypot(p.x - it.x, p.y - it.y) < p.r + 14) {
      it.dead = true; const [sx, sy] = toS(it.x, it.y);
      if (it.t === 'heart') { p.hp = Math.min(maxHp(), p.hp + 30); api.fx.text(sx, sy, '+30', { color: '#6dff8b' }); }
      if (it.t === 'magnet') { S.magnetBoost = 2.5; api.fx.text(sx, sy, '자석!', { color: '#5ee6ff' }); }
      if (it.t === 'bomb') { for (const e of S.enemies) if (e.kind !== 'boss') hurtEnemy(e, 60 * dmgMul(), { quiet: true }); else hurtEnemy(e, 60, { quiet: true }); api.impact('#ff9f43', 1.6); api.sfx.play('boom'); api.fx.ring(sx, sy, { r: 300, color: '#ff9f43', width: 8 }); api.fx.text(sx, sy, '폭탄!', { color: '#ff9f43' }); }
      api.sfx.play('power');
    }
  }
  S.pickups = S.pickups.filter((i) => !i.dead);

  while (S.xp >= S.need) {
    S.xp -= S.need; S.lvl++; S.need = Math.round(S.need * 1.3 + 3);
    if (S.choosing) S.pendingChoices++; else offerUpgrades();
  }
  if (S.banner) { S.banner.life -= dt; if (S.banner.life <= 0) S.banner = null; }
  S.cam.x += (p.x - S.cam.x) * Math.min(1, dt * 8); S.cam.y += (p.y - S.cam.y) * Math.min(1, dt * 8);
}

/* ───────── 그리기 ───────── */
const hash = (x, y) => { let h = (x * 374761393 + y * 668265263) | 0; h = (h ^ (h >>> 13)) * 1274126177; return ((h ^ (h >>> 16)) >>> 0) / 4294967295; };

function drawGround(ctx, api) {
  const cx = api.w / 2 - S.cam.x, cy = api.h / 2 - S.cam.y;
  ctx.fillStyle = '#1a3a24'; ctx.fillRect(0, 0, api.w, api.h);
  const cell = 96, x0 = Math.floor(-cx / cell) - 1, y0 = Math.floor(-cy / cell) - 1, nx = Math.ceil(api.w / cell) + 2, ny = Math.ceil(api.h / cell) + 2;
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const gx = x0 + i, gy = y0 + j, h = hash(gx, gy), px = gx * cell + cx, py = gy * cell + cy;
    if ((gx + gy) & 1) { ctx.fillStyle = 'rgba(255,255,255,.025)'; ctx.fillRect(px, py, cell, cell); }
    if (h < 0.35) { ctx.fillStyle = '#2b5a37'; const x = px + h * 260 % 80 + 8, y = py + (h * 777 % 1) * 80 + 8; ctx.fillRect(x, y, 3, 8); ctx.fillRect(x + 5, y + 3, 3, 6); ctx.fillRect(x - 5, y + 2, 3, 6); }
    else if (h < 0.42) { ctx.fillStyle = ['#ff9ec1', '#fff08a', '#9ad8ff'][Math.floor(h * 100) % 3]; ctx.beginPath(); ctx.arc(px + (h * 311 % 1) * 80 + 8, py + (h * 513 % 1) * 80 + 8, 3.4, 0, 7); ctx.fill(); }
    else if (h < 0.46) { ctx.fillStyle = '#3d5248'; ctx.beginPath(); ctx.ellipse(px + 40, py + 44, 13, 8, 0, 0, 7); ctx.fill(); ctx.fillStyle = '#4c6459'; ctx.beginPath(); ctx.ellipse(px + 38, py + 41, 9, 5, 0, 0, 7); ctx.fill(); }
  }
  const vg = ctx.createRadialGradient(api.w / 2, api.h / 2, Math.min(api.w, api.h) * 0.35, api.w / 2, api.h / 2, Math.max(api.w, api.h) * 0.75);
  vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,.45)'); ctx.fillStyle = vg; ctx.fillRect(0, 0, api.w, api.h);
}

function drawEnemy(ctx, e, x, y) {
  const wob = Math.sin(e.ph) * 1.5;
  ctx.fillStyle = 'rgba(0,0,0,.28)'; ctx.beginPath(); ctx.ellipse(x, y + e.r * 0.8, e.r * 0.9, e.r * 0.35, 0, 0, 7); ctx.fill();
  const col = e.hit > 0 ? '#fff' : e.col;
  ctx.fillStyle = col;
  if (e.kind === 'bat') {
    const fl = Math.sin(e.ph * 2) * 6;
    ctx.beginPath(); ctx.moveTo(x - 4, y); ctx.lineTo(x - 16, y - 8 + fl); ctx.lineTo(x - 9, y + 5); ctx.moveTo(x + 4, y); ctx.lineTo(x + 16, y - 8 + fl); ctx.lineTo(x + 9, y + 5); ctx.fill();
    ctx.beginPath(); ctx.arc(x, y, e.r * 0.8, 0, 7); ctx.fill();
  } else if (e.kind === 'tank' || e.kind === 'boss') {
    ctx.beginPath(); ctx.ellipse(x, y + wob * 0.4, e.r, e.r * 0.92 - wob * 0.3, 0, 0, 7); ctx.fill();
    ctx.fillStyle = e.hit > 0 ? '#fff' : (e.kind === 'boss' ? '#ffd84a' : '#c9a6ff');
    const n = e.kind === 'boss' ? 5 : 3; for (let i = 0; i < n; i++) { const a = -Math.PI / 2 + (i - (n - 1) / 2) * 0.5; ctx.beginPath(); ctx.moveTo(x + Math.cos(a - 0.12) * e.r * 0.9, y + Math.sin(a - 0.12) * e.r * 0.9); ctx.lineTo(x + Math.cos(a) * e.r * 1.3, y + Math.sin(a) * e.r * 1.3); ctx.lineTo(x + Math.cos(a + 0.12) * e.r * 0.9, y + Math.sin(a + 0.12) * e.r * 0.9); ctx.fill(); }
  } else if (e.kind === 'shooter') {
    ctx.beginPath(); ctx.arc(x, y, e.r, 0, 7); ctx.fill(); ctx.fillStyle = '#7a5b00'; ctx.fillRect(x - e.r, y - e.r * 0.7, e.r * 2, 4);
  } else { ctx.beginPath(); ctx.ellipse(x, y + wob * 0.4, e.r + wob * 0.4, e.r - wob * 0.4, 0, 0, 7); ctx.fill(); }
  ctx.fillStyle = e.kind === 'boss' ? '#400' : '#210';
  const er = e.r * (e.kind === 'boss' ? 0.14 : 0.16);
  ctx.beginPath(); ctx.arc(x - e.r * 0.32, y - e.r * 0.15, er, 0, 7); ctx.arc(x + e.r * 0.32, y - e.r * 0.15, er, 0, 7); ctx.fill();
  if (e.maxHp > 40 && e.kind !== 'boss') { ctx.fillStyle = 'rgba(0,0,0,.55)'; ctx.fillRect(x - e.r, y - e.r - 9, e.r * 2, 4); ctx.fillStyle = '#7dff6b'; ctx.fillRect(x - e.r, y - e.r - 9, e.r * 2 * clamp(e.hp / e.maxHp, 0, 1), 4); }
}

function draw(ctx, api) {
  A = api;
  const p = S.p, cx = api.w / 2 - S.cam.x, cy = api.h / 2 - S.cam.y;
  drawGround(ctx, api);
  for (const it of S.pickups) { const x = it.x + cx, y = it.y + cy + Math.sin(performance.now() / 200 + it.x) * 3; ctx.font = '22px system-ui'; ctx.textAlign = 'center'; ctx.fillText(it.t === 'heart' ? '❤️' : it.t === 'magnet' ? '🧲' : '💣', x, y + 7); }
  for (const g of S.gems) { const x = g.x + cx, y = g.y + cy; ctx.fillStyle = g.v >= 3 ? '#7dff9b' : '#5ee6ff'; ctx.beginPath(); ctx.moveTo(x, y - 6 - g.v * 0.4); ctx.lineTo(x + 5, y); ctx.lineTo(x, y + 6 + g.v * 0.4); ctx.lineTo(x - 5, y); ctx.fill(); }
  if (S.novaFx) { const k = S.novaFx.t / 0.4; ctx.strokeStyle = `rgba(160,235,255,${1 - k})`; ctx.lineWidth = 7 * (1 - k) + 1; ctx.beginPath(); ctx.arc(p.x + cx, p.y + cy, S.novaFx.max * k, 0, 7); ctx.stroke(); ctx.fillStyle = `rgba(160,235,255,${0.12 * (1 - k)})`; ctx.fill(); }
  // 플레이어 그림자 + 칼날
  const px = p.x + cx, py = p.y + cy;
  for (const g of S.ghosts) { ctx.globalAlpha = g.life / 0.22 * 0.5; ctx.fillStyle = '#9dffb2'; ctx.beginPath(); ctx.ellipse(g.x + cx, g.y + cy + 2, 15, 13, 0, 0, 7); ctx.fill(); }
  ctx.globalAlpha = 1;
  if (lv('orbit')) { const n = ORBIT.n[lv('orbit') - 1]; for (let i = 0; i < n; i++) { const a = p.ang + (i * Math.PI * 2) / n, bx = px + Math.cos(a) * 58, by = py + Math.sin(a) * 58; ctx.save(); ctx.translate(bx, by); ctx.rotate(a + Math.PI / 2); ctx.fillStyle = '#e8f6ff'; ctx.beginPath(); ctx.moveTo(0, -13); ctx.lineTo(6, 6); ctx.lineTo(0, 2); ctx.lineTo(-6, 6); ctx.fill(); ctx.restore(); } }
  const list = [...S.enemies].sort((a, b) => a.y - b.y);
  for (const e of list) { const x = e.x + cx, y = e.y + cy; if (x < -70 || y < -70 || x > api.w + 70 || y > api.h + 70) continue; drawEnemy(ctx, e, x, y); }
  ctx.fillStyle = '#ff8a8a'; for (const b of S.ebullets) { ctx.beginPath(); ctx.arc(b.x + cx, b.y + cy, 5, 0, 7); ctx.fill(); }
  for (const b of S.bullets) { ctx.fillStyle = 'rgba(255,245,150,.35)'; ctx.beginPath(); ctx.arc(b.x + cx, b.y + cy, 9, 0, 7); ctx.fill(); ctx.fillStyle = '#fff59a'; ctx.beginPath(); ctx.arc(b.x + cx, b.y + cy, 5, 0, 7); ctx.fill(); }
  for (const b of S.bolts) { ctx.strokeStyle = `rgba(190,230,255,${b.life / 0.22})`; ctx.lineWidth = 4; ctx.shadowColor = '#8fd0ff'; ctx.shadowBlur = 14; ctx.beginPath(); b.pts.forEach(([x, y], i) => { const jx = i ? rand(-5, 5) : 0, jy = i ? rand(-5, 5) : 0; i ? ctx.lineTo(x + cx + jx, y + cy + jy) : ctx.moveTo(x + cx, y + cy); }); ctx.stroke(); ctx.shadowBlur = 0; }
  // 슬라임
  if (!(p.inv > 0 && Math.floor(performance.now() / 70) % 2)) {
    const sq = 1 + Math.sin(performance.now() / 110) * 0.07;
    ctx.fillStyle = 'rgba(0,0,0,.3)'; ctx.beginPath(); ctx.ellipse(px, py + 13, 15, 5, 0, 0, 7); ctx.fill();
    ctx.fillStyle = '#6dff8b'; ctx.beginPath(); ctx.ellipse(px, py + 2, p.r * 1.12 / sq, p.r * sq, 0, 0, 7); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.45)'; ctx.beginPath(); ctx.ellipse(px - 5, py - 6, 5, 3, -0.5, 0, 7); ctx.fill();
    ctx.fillStyle = '#123'; ctx.beginPath(); ctx.arc(px - 5 + p.face * 2, py - 1, 2.8, 0, 7); ctx.arc(px + 5 + p.face * 2, py - 1, 2.8, 0, 7); ctx.fill();
  }
  if (S.stick) {
    ctx.strokeStyle = 'rgba(255,255,255,.35)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(S.stick.x, S.stick.y, 50, 0, 7); ctx.stroke();
    const dx = api.pointer.x - S.stick.x, dy = api.pointer.y - S.stick.y, d = Math.min(50, Math.hypot(dx, dy)), a = Math.atan2(dy, dx);
    ctx.fillStyle = 'rgba(255,255,255,.45)'; ctx.beginPath(); ctx.arc(S.stick.x + Math.cos(a) * d, S.stick.y + Math.sin(a) * d, 22, 0, 7); ctx.fill();
  }
  // 하단 바
  const bw = Math.min(380, api.w - 40), bx = (api.w - bw) / 2, by = api.h - 40;
  ctx.fillStyle = 'rgba(0,0,0,.6)'; ctx.fillRect(bx, by, bw, 12); ctx.fillStyle = '#5ee6ff'; ctx.fillRect(bx, by, bw * clamp(S.xp / S.need, 0, 1), 12);
  ctx.fillStyle = 'rgba(0,0,0,.6)'; ctx.fillRect(bx, by + 16, bw, 12); ctx.fillStyle = '#ff6b81'; ctx.fillRect(bx, by + 16, bw * clamp(p.hp / maxHp(), 0, 1), 12);
  ctx.fillStyle = '#fff'; ctx.font = '800 12px system-ui'; ctx.textAlign = 'center'; ctx.fillText(`Lv ${S.lvl}`, api.w / 2, by - 5);
  // 대시 쿨타임 + 콤보
  ctx.fillStyle = 'rgba(0,0,0,.6)'; ctx.fillRect(bx, by + 32, bw, 6); ctx.fillStyle = S.dashCd > 0 ? '#889' : '#ffd84a'; ctx.fillRect(bx, by + 32, bw * (1 - S.dashCd / 1.5), 6);
  if (S.combo >= 3) {
    const big = Math.min(1.6, 1 + S.combo / 80); ctx.save(); ctx.textAlign = 'right'; ctx.translate(api.w - 16, 110); ctx.scale(big, big);
    ctx.font = '900 30px system-ui'; ctx.lineWidth = 5; ctx.strokeStyle = 'rgba(0,0,0,.8)'; ctx.fillStyle = S.combo >= 50 ? '#ff6b81' : S.combo >= 25 ? '#ffd84a' : '#fff';
    ctx.strokeText(`${S.combo} COMBO`, 0, 0); ctx.fillText(`${S.combo} COMBO`, 0, 0);
    ctx.fillStyle = 'rgba(255,255,255,.25)'; ctx.fillRect(-120, 8, 120, 5); ctx.fillStyle = '#ffd84a'; ctx.fillRect(-120, 8, 120 * clamp(S.comboT / 2.2, 0, 1), 5); ctx.restore();
  }
  ctx.textAlign = 'left'; ctx.font = '16px system-ui';
  const icons = Object.keys(S.p.w).filter((id) => lv(id)).map((id) => `${WEAPONS[id].icon}${lv(id)}`).join('  ');
  ctx.fillStyle = 'rgba(255,255,255,.9)'; ctx.fillText(icons, 14, api.h - 46);
  if (S.boss && S.boss.hp > 0) {
    const w = Math.min(420, api.w - 40), x = (api.w - w) / 2;
    ctx.fillStyle = 'rgba(0,0,0,.6)'; ctx.fillRect(x, 64, w, 14); ctx.fillStyle = '#ff3d6e'; ctx.fillRect(x, 64, w * clamp(S.boss.hp / S.boss.maxHp, 0, 1), 14);
    ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.font = '800 12px system-ui'; ctx.fillText('슬라임 킹', api.w / 2, 60);
  }
  if (S.banner) { ctx.textAlign = 'center'; ctx.font = '900 34px system-ui'; ctx.lineWidth = 6; ctx.strokeStyle = 'rgba(0,0,0,.7)'; ctx.fillStyle = '#ffd84a'; ctx.globalAlpha = clamp(S.banner.life, 0, 1); ctx.strokeText(S.banner.t, api.w / 2, api.h * 0.25); ctx.fillText(S.banner.t, api.w / 2, api.h * 0.25); ctx.globalAlpha = 1; }

  if (S.choosing) drawChoices(ctx, api);
}

function choiceRects(api) {
  const narrow = api.w < 560;
  if (narrow) { const ww = Math.min(340, api.w - 30), hh = 92; return [0, 1, 2].map((i) => ({ x: (api.w - ww) / 2, y: api.h / 2 - 150 + i * (hh + 10), w: ww, h: hh })); }
  const w = Math.min(210, (api.w - 60) / 3), h = 190, gap = 14, x0 = (api.w - (w * 3 + gap * 2)) / 2;
  return [0, 1, 2].map((i) => ({ x: x0 + i * (w + gap), y: api.h / 2 - h / 2, w, h }));
}
function wrapText(ctx, text, x, y, maxW, lh) {
  let line = '';
  for (const ch of text) { if (ctx.measureText(line + ch).width > maxW && line) { ctx.fillText(line, x, y); y += lh; line = ch; } else line += ch; }
  ctx.fillText(line, x, y);
}
function drawChoices(ctx, api) {
  ctx.fillStyle = 'rgba(5,10,25,.72)'; ctx.fillRect(0, 0, api.w, api.h);
  const rects = choiceRects(api), narrow = api.w < 560;
  ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.font = '900 26px system-ui'; ctx.fillText(S.chooseTitle, api.w / 2, rects[0].y - 24);
  const touch = document.documentElement.dataset.input === 'touch';
  rects.forEach((r, i) => {
    const d = describe(S.choosing[i]);
    ctx.fillStyle = '#1b2a57'; ctx.strokeStyle = d.isNew ? '#ffd84a' : '#6dff8b'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.roundRect(r.x, r.y, r.w, r.h, 16); ctx.fill(); ctx.stroke();
    if (narrow) {
      ctx.font = '34px system-ui'; ctx.textAlign = 'left'; ctx.fillStyle = '#fff'; ctx.fillText(d.icon, r.x + 14, r.y + 52);
      ctx.fillStyle = d.isNew ? '#ffd84a' : '#6dff8b'; ctx.font = '900 18px system-ui'; ctx.fillText(d.name + (d.isNew ? '  NEW' : `  Lv${d.lvl}→${d.lvl + 1}`), r.x + 62, r.y + 34);
      ctx.fillStyle = '#dfe6ff'; ctx.font = '600 13px system-ui'; wrapText(ctx, d.text, r.x + 62, r.y + 56, r.w - 76, 17);
    } else {
      ctx.textAlign = 'center'; ctx.font = '44px system-ui'; ctx.fillStyle = '#fff'; ctx.fillText(d.icon, r.x + r.w / 2, r.y + 62);
      ctx.fillStyle = d.isNew ? '#ffd84a' : '#6dff8b'; ctx.font = '900 19px system-ui'; ctx.fillText(d.name, r.x + r.w / 2, r.y + 94);
      ctx.fillStyle = '#9fb4ff'; ctx.font = '800 12px system-ui'; ctx.fillText(d.isNew ? '새 무기!' : `Lv ${d.lvl} → ${d.lvl + 1}`, r.x + r.w / 2, r.y + 114);
      ctx.fillStyle = '#dfe6ff'; ctx.font = '600 13px system-ui'; wrapText(ctx, d.text, r.x + r.w / 2, r.y + 140, r.w - 26, 17);
      if (!touch) { ctx.fillStyle = '#8aa'; ctx.font = '700 12px system-ui'; ctx.fillText(`[${i + 1}]`, r.x + r.w / 2, r.y + r.h - 10); }
    }
  });
}

function doDash(api) {
  if (S.dashCd > 0 || S.dash > 0) return;
  if (!S.dx && !S.dy) { S.dx = S.p.face; S.dy = 0; }
  const l = Math.hypot(S.dx, S.dy) || 1; S.dx /= l; S.dy /= l;
  S.dash = 0.2; S.dashCd = 1.5; api.sfx.play('whoosh'); api.fx.punch(0.025); api.vibrate(15);
}

runArcade({
  debugState: () => S,
  slug: 'slime-survivors',
  title: '슬라임 서바이벌',
  tag: '서바이벌',
  accent: '#6dff8b',
  desc: '몰려오는 적을 피해 움직이면 자동 공격! 무기 4종을 키우고 보스 슬라임 킹을 쓰러뜨리며 끝까지 살아남으세요.',
  musicRoot: 98,
  howKb: 'WASD / 방향키: 이동 · 스페이스: 대시(무적·관통) · 1 2 3: 강화 선택 · P: 일시정지',
  howTouch: '화면을 누른 채 드래그해서 이동 · 짧게 톡 치면 대시 · 강화 카드를 눌러 선택',
  reset, update, draw,
  hud: (api) => `${pad(Math.floor(api.time / 60))}:${pad(Math.floor(api.time % 60))} · 처치 ${S.kills}`,
  onKey(k, api) { if (S.choosing && ['1', '2', '3'].includes(k)) pick(Number(k) - 1); else if ((k === ' ' || k === 'shift') && !S.choosing) doDash(api); },
  onPointer(type, x, y) {
    if (S.choosing) return;
    if (type === 'down') S.stick = { x, y };
    if (type === 'up') S.stick = null;
  },
  onTap(x, y, api) {
    if (!S.choosing) { doDash(api); return; }
    choiceRects(api).forEach((r, i) => { if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) pick(i); });
  },
});
