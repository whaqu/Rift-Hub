/**
 * 무한의 계단 — 끝없이 올라가는 계단 게임
 * [오르기]는 보고 있는 방향으로 한 칸, [방향전환]은 몸을 돌려 반대 방향으로 한 칸.
 * 틀리면 추락! 시간 게이지가 다 닳아도 끝. 빠르게 올라 피버를 모으고 100층마다 새로운 세계로.
 */
import { runArcade, rand, clamp } from '../../shared/arcade.js';
import { createRunTracker } from '../../shared/rift-token.js';

const RUN = createRunTracker('stairs-500');   // 리프트 토큰: 500층 (판정은 서버)

const SW = 74;       // 계단 한 칸의 가로 이동
const SH = 36;       // 한 칸의 높이
const BIOMES = [
  { name: '노을 도시', top: [255, 140, 100], bot: [70, 40, 120], tile: ['#ffe0b8', '#e09a60'], skin: 0 },
  { name: '구름 위', top: [110, 190, 255], bot: [225, 245, 255], tile: ['#ffffff', '#b4d4ff'], skin: 1 },
  { name: '우주', top: [8, 6, 34], bot: [46, 22, 90], tile: ['#9fb0ff', '#4a55c0'], skin: 2 },
  { name: '용암 동굴', top: [50, 6, 6], bot: [210, 70, 20], tile: ['#8a7272', '#46302e'], skin: 3 },
  { name: '크리스탈 숲', top: [10, 50, 72], bot: [100, 44, 140], tile: ['#a8fff0', '#3aa2b4'], skin: 4 },
  { name: '무지개 나라', top: [255, 120, 200], bot: [120, 220, 255], tile: ['#fff', '#fff'], skin: 5 },
];
const SKINS = ['병아리', '토끼', '곰', '고양이', '판다', '유니콘'];
const BIOME_LEN = 100;
let S, A;

const biomeAt = (n) => Math.floor(n / BIOME_LEN) % BIOMES.length;
const stairX = (i) => S.X[i];
const stairY = (i) => -i * SH;

function ensure(n) {
  while (S.dirs.length < n + 80) {
    const i = S.dirs.length, prev = S.dirs[i - 1];
    // 같은 방향이 이어지거나 꺾이거나 (너무 단조롭지 않게)
    const turn = Math.random() < 0.5;
    const d = turn ? -prev : prev;
    S.dirs.push(d);
    S.X.push(S.X[i - 1] + d * SW);
    S.items.push(Math.random() < 0.11 ? 'coin' : Math.random() < 0.012 ? 'clock' : null);
  }
}

function reset(api) {
  A = api;
  S = {
    dirs: [1], X: [0], items: [null], n: 0, face: 1, px: 0, py: 0, hop: 1, time: 1, combo: 0, best: 0, fever: 0, gauge: 0, gaugeNeed: 24, feverCount: 0,
    cam: { x: 0, y: 0 }, dead: null, bonus: 0, banner: null, t: 0, flash: 0, bgSeed: Array.from({ length: 36 }, () => ({ x: Math.random(), y: Math.random(), z: rand(0.3, 1), s: rand(0.6, 1.6) })),
    press: { turn: 0, climb: 0 }, lastBiome: 0,
  };
  ensure(0);
}

function act(kind, api) {
  A = api;
  if (S.dead || api.state !== 'play') return;
  const need = S.dirs[S.n + 1];
  S.press[kind] = 1;
  let ok;
  if (S.fever > 0) { ok = true; S.face = need; } else if (kind === 'climb') ok = S.face === need; else { S.face = -S.face; ok = S.face === need; }
  if (!ok) { fall(api); return; }
  step(api, need);
}

function step(api, need) {
  S.n++; S.face = need; S.hop = 0; S.combo++;
  S.time = Math.min(1, S.time + (S.fever > 0 ? 0 : 0.07));
  api.addScore(S.fever > 0 ? 2 : 1);
  api.sfx.play('step', S.combo % 15 + (S.fever > 0 ? 5 : 0));
  const sx = A.w / 2 + (stairX(S.n) - S.cam.x), sy = A.h * 0.6 + (stairY(S.n) - S.cam.y);
  api.fx.burst(sx, sy + 8, { n: 3, color: 'rgba(255,255,255,.8)', speed: 60, g: 80, size: 3, life: 0.35, spread: Math.PI, angle: Math.PI / 2 });
  const it = S.items[S.n];
  if (it === 'coin') { S.items[S.n] = null; S.bonus += 5; api.addScore(5); api.sfx.play('coin', S.combo % 10); api.fx.text(sx, sy - 40, '+5', { color: '#ffd84a', size: 20, life: 0.6 }); api.fx.burst(sx, sy - 22, { n: 8, color: '#ffd84a', speed: 130, size: 3, circle: true, life: 0.4 }); }
  if (it === 'clock') { S.items[S.n] = null; S.time = Math.min(1, S.time + 0.4); api.sfx.play('power'); api.fx.text(sx, sy - 40, '시간 +', { color: '#7ad8ff', size: 20, life: 0.8 }); }
  if (S.fever <= 0) {
    S.gauge++;
    if (S.gauge >= S.gaugeNeed) {
      S.fever = 7; S.gauge = 0; S.gaugeNeed = Math.min(60, S.gaugeNeed + 8); S.feverCount++;
      api.sfx.play('fanfare'); api.fx.shake(8); S.banner = { t: '🔥 피버 타임! 아무 버튼이나 눌러요!', life: 2 };
      api.fx.ring(A.w / 2, A.h * 0.6, { r: 260, color: '#ffd84a', width: 8 }); api.vibrate(40);
    }
  }
  S.best = Math.max(S.best, S.n);
  RUN.report(S.n);
  const b = biomeAt(S.n);
  if (S.n > 0 && S.n % BIOME_LEN === 0) {
    S.banner = { t: `${S.n}층 · ${BIOMES[b].name}`, life: 2.6 }; S.flash = 0.6; api.sfx.play('fanfare');
    api.fx.burst(api.w / 2, api.h * 0.35, { n: 80, color: ['#ffe66d', '#ff7ad9', '#6dff8b', '#4dd6ff', '#fff'], speed: 380, g: 280, size: 5, life: 1.3 });
    api.addScore(50);
  } else if (S.n % 25 === 0) { api.fx.text(api.w / 2, api.h * 0.3, `${S.n}층!`, { color: '#fff', size: 30 }); }
  ensure(S.n);
}

function fall(api) {
  S.dead = { t: 0, dir: S.face, vy: -260 };
  S.combo = 0; api.sfx.play('hurt'); api.fx.shake(12); api.vibrate(80);
}

function update(dt, api) {
  A = api; S.t += dt;
  S.hop = Math.min(1, S.hop + dt * 12);
  for (const k of ['turn', 'climb']) S.press[k] = Math.max(0, S.press[k] - dt * 6);
  S.flash = Math.max(0, S.flash - dt);
  if (S.banner) { S.banner.life -= dt; if (S.banner.life <= 0) S.banner = null; }
  if (S.dead) {
    S.dead.t += dt; S.dead.vy += 1500 * dt; S.py += S.dead.vy * dt; S.px += S.dead.dir * 110 * dt;
    if (S.dead.t > 0.55) api.gameOver(S.timeout ? '시간 초과!' : `${S.n}층에서 추락!`);
    return;
  }
  if (S.fever > 0) { S.fever -= dt; if (S.fever <= 0) { S.fever = 0; S.banner = { t: '피버 종료', life: 1 }; } }
  else {
    api.danger = clamp((0.3 - S.time) / 0.3, 0, 1); api.rush = S.fever > 0 ? 0.8 : 0; api.intensity = clamp(S.n / 200 + (S.fever > 0 ? 0.35 : 0) + S.combo / 80 + api.danger * 0.3, 0, 1);
    const drain = Math.min(0.58, 0.2 + S.n * 0.0009);
    S.time -= drain * dt;
    if (S.time <= 0) { S.time = 0; S.timeout = true; S.dead = { t: 0, dir: S.face, vy: -100 }; api.sfx.play('hurt'); api.fx.shake(8); }
  }
  // 위치 보간 (논리 위치는 즉시, 화면은 부드럽게)
  const tx = stairX(S.n), ty = stairY(S.n), k = Math.min(1, dt * 26);
  S.px += (tx - S.px) * k; S.py += (ty - S.py) * k;
  S.cam.x += (tx - S.cam.x) * Math.min(1, dt * 9); S.cam.y += (ty - S.cam.y) * Math.min(1, dt * 9);
}

const mix = (a, b, k) => a.map((v, i) => Math.round(v + (b[i] - v) * k));
function skyFor(n, t) {
  const b = n / BIOME_LEN, i = Math.floor(b) % BIOMES.length, j = (i + 1) % BIOMES.length, k = clamp((b - Math.floor(b) - 0.88) / 0.12, 0, 1);
  let A1 = BIOMES[i], B1 = BIOMES[j];
  const col = (bio, which) => (bio === BIOMES[5] ? (which === 'top' ? hsl(t * 20, 90, 62) : hsl(t * 20 + 120, 90, 72)) : bio[which]);
  return [mix(col(A1, 'top'), col(B1, 'top'), k), mix(col(A1, 'bot'), col(B1, 'bot'), k)];
}
function hsl(h, s, l) { // → [r,g,b]
  h = ((h % 360) + 360) % 360; s /= 100; l /= 100; const a = s * Math.min(l, 1 - l), f = (n) => { const k = (n + h / 30) % 12; return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)); };
  return [Math.round(f(0) * 255), Math.round(f(8) * 255), Math.round(f(4) * 255)];
}

function drawBg(ctx, api) {
  const n = S.n, b = biomeAt(n), [top, bot] = skyFor(n, S.t);
  const g = ctx.createLinearGradient(0, 0, 0, api.h); g.addColorStop(0, `rgb(${top})`); g.addColorStop(1, `rgb(${bot})`); ctx.fillStyle = g; ctx.fillRect(0, 0, api.w, api.h);
  const camY = S.cam.y, camX = S.cam.x;
  // 장식 (패럴랙스)
  for (const o of S.bgSeed) {
    const px = ((o.x * api.w * 1.2 - camX * 0.12 * o.z) % (api.w + 120) + api.w + 120) % (api.w + 120) - 60;
    const py = (((o.y * api.h * 1.3 + camY * 0.3 * o.z) % (api.h + 120)) + api.h + 120) % (api.h + 120) - 60;
    if (b === 1) { ctx.fillStyle = 'rgba(255,255,255,.55)'; ctx.beginPath(); ctx.ellipse(px, py, 46 * o.s, 14 * o.s, 0, 0, 7); ctx.ellipse(px + 26 * o.s, py + 3, 30 * o.s, 11 * o.s, 0, 0, 7); ctx.fill(); }
    else if (b === 2) { ctx.fillStyle = `rgba(255,255,255,${0.35 + o.z * 0.55})`; ctx.fillRect(px, py, o.z * 2.4, o.z * 2.4); if (o.s > 1.45) { ctx.fillStyle = 'rgba(190,150,255,.4)'; ctx.beginPath(); ctx.arc(px, py, 18 * o.s, 0, 7); ctx.fill(); } }
    else if (b === 3) { ctx.fillStyle = `rgba(255,${120 + Math.floor(o.z * 100)},40,${0.4 + o.z * 0.5})`; const y2 = (py - S.t * 30 * o.z + api.h + 120) % (api.h + 120) - 60; ctx.beginPath(); ctx.arc(px, y2, 2 + o.z * 3, 0, 7); ctx.fill(); }
    else if (b === 4) { ctx.fillStyle = `rgba(190,255,245,${0.18 + o.z * 0.2})`; ctx.beginPath(); ctx.moveTo(px, py - 40 * o.s); ctx.lineTo(px + 12 * o.s, py); ctx.lineTo(px, py + 40 * o.s); ctx.lineTo(px - 12 * o.s, py); ctx.fill(); }
    else if (b === 5) { ctx.fillStyle = `hsla(${(o.x * 360 + S.t * 40) % 360},90%,70%,.35)`; ctx.beginPath(); ctx.arc(px, py, 10 * o.s, 0, 7); ctx.fill(); }
    else { ctx.fillStyle = 'rgba(255,255,255,.25)'; ctx.fillRect(px, py, o.z * 2, o.z * 2); }
  }
  // 도시 실루엣 (지면 근처에서만)
  if (n < 70) {
    const gy = api.h * 0.6 - (camY - 0) * 1 + SH * 0.4;
    const hp = clamp((70 - n) / 70, 0, 1);
    ctx.globalAlpha = hp;
    for (let i = 0; i < 16; i++) {
      const bx = ((i * 97 + 40 - camX * 0.25) % (api.w + 200) + api.w + 200) % (api.w + 200) - 100, bw = 52 + (i * 37) % 50, bh = 90 + (i * 61) % 190;
      ctx.fillStyle = i % 2 ? '#2a1b4d' : '#38235e'; ctx.fillRect(bx, gy - bh, bw, bh + 600);
      ctx.fillStyle = 'rgba(255,220,130,.65)'; for (let wy = gy - bh + 14; wy < gy - 8; wy += 22) for (let wx = bx + 8; wx < bx + bw - 10; wx += 16) if (((wx * 7 + wy * 3 + i) | 0) % 5 > 1) ctx.fillRect(wx, wy, 7, 10);
    }
    ctx.globalAlpha = 1;
  }
  if (S.fever > 0) {
    ctx.fillStyle = `rgba(255,${180 + Math.sin(S.t * 14) * 60},60,.16)`; ctx.fillRect(0, 0, api.w, api.h);
    ctx.strokeStyle = 'rgba(255,255,255,.25)'; ctx.lineWidth = 2;
    for (let i = 0; i < 14; i++) { const x = ((i * 91 + S.t * 400) % api.w), y0 = (i * 53) % api.h; ctx.beginPath(); ctx.moveTo(x, y0); ctx.lineTo(x - 30, y0 + 120); ctx.stroke(); }
  }
}

function tileColors(i) {
  const b = BIOMES[biomeAt(i)];
  if (biomeAt(i) === 5 || S.fever > 0) { const h = (i * 24 + S.t * 90) % 360; return [`hsl(${h} 85% 78%)`, `hsl(${h} 75% 55%)`]; }
  return b.tile;
}

function drawChar(ctx, x, y, face, skin, dead, hop) {
  ctx.save(); ctx.translate(x, y); ctx.scale(face, 1);
  if (dead) ctx.rotate(dead.t * 7 * -face);
  const bob = Math.sin(hop * Math.PI) * 16, sq = 1 + Math.sin(hop * Math.PI) * 0.08;
  ctx.translate(0, -bob);
  ctx.fillStyle = 'rgba(0,0,0,.25)'; ctx.beginPath(); ctx.ellipse(0, bob + 2, 14, 4, 0, 0, 7); ctx.fill();
  const body = ['#ffd84a', '#ffffff', '#b07a4a', '#ffa63d', '#f4f4f4', '#ffe0f4'][skin];
  ctx.scale(1 / sq, sq);
  // 귀 / 장식
  if (skin === 1) { ctx.fillStyle = body; ctx.beginPath(); ctx.ellipse(-6, -42, 5, 15, -0.15, 0, 7); ctx.ellipse(6, -42, 5, 15, 0.15, 0, 7); ctx.fill(); ctx.fillStyle = '#ffb3c6'; ctx.beginPath(); ctx.ellipse(-6, -42, 2.4, 10, -0.15, 0, 7); ctx.ellipse(6, -42, 2.4, 10, 0.15, 0, 7); ctx.fill(); }
  if (skin === 2 || skin === 4) { ctx.fillStyle = skin === 4 ? '#222' : body; ctx.beginPath(); ctx.arc(-11, -33, 6, 0, 7); ctx.arc(11, -33, 6, 0, 7); ctx.fill(); }
  if (skin === 3) { ctx.fillStyle = body; ctx.beginPath(); ctx.moveTo(-13, -30); ctx.lineTo(-9, -46); ctx.lineTo(-2, -33); ctx.moveTo(13, -30); ctx.lineTo(9, -46); ctx.lineTo(2, -33); ctx.fill(); }
  if (skin === 5) { ctx.fillStyle = '#ffd84a'; ctx.beginPath(); ctx.moveTo(-3, -34); ctx.lineTo(0, -54); ctx.lineTo(3, -34); ctx.fill(); ctx.fillStyle = '#ff7ad9'; ctx.beginPath(); ctx.arc(-11, -30, 6, 0, 7); ctx.fill(); }
  ctx.fillStyle = body; ctx.beginPath(); ctx.ellipse(0, -18, 16, 17, 0, 0, 7); ctx.fill();   // 몸
  if (skin === 4) { ctx.fillStyle = '#222'; ctx.beginPath(); ctx.ellipse(-6, -22, 4.5, 6, 0.3, 0, 7); ctx.ellipse(8, -22, 4.5, 6, -0.3, 0, 7); ctx.fill(); }
  ctx.fillStyle = 'rgba(255,255,255,.35)'; ctx.beginPath(); ctx.ellipse(-5, -28, 5, 3, -0.4, 0, 7); ctx.fill();
  ctx.fillStyle = dead ? '#fff' : '#222'; ctx.beginPath(); ctx.arc(-5, -20, 2.8, 0, 7); ctx.arc(7, -20, 2.8, 0, 7); ctx.fill();
  if (!dead) { ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(-4.2, -20.8, 0.9, 0, 7); ctx.arc(7.8, -20.8, 0.9, 0, 7); ctx.fill(); }
  ctx.fillStyle = skin === 0 ? '#ff9a3c' : '#ff7a8f'; ctx.beginPath(); if (skin === 0) { ctx.moveTo(10, -15); ctx.lineTo(19, -13); ctx.lineTo(10, -10); } else { ctx.arc(1, -13, 2, 0, 7); } ctx.fill();
  ctx.fillStyle = 'rgba(255,100,130,.35)'; ctx.beginPath(); ctx.ellipse(-9, -13, 3.4, 2.2, 0, 0, 7); ctx.fill();
  ctx.restore();
}

function draw(ctx, api) {
  A = api;
  drawBg(ctx, api);
  const ox = api.w / 2 - S.cam.x, oy = api.h * 0.6 - S.cam.y;
  const lo = Math.max(0, S.n - 4), hi = S.n + Math.ceil(api.h / SH) + 2;
  ensure(hi);
  // 기둥(구조감)
  for (let i = lo; i < Math.min(hi, S.n + 1); i++) { const x = stairX(i) + ox, y = stairY(i) + oy; const gr = ctx.createLinearGradient(0, y + SH, 0, y + SH + 260); gr.addColorStop(0, 'rgba(0,0,0,.28)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); ctx.fillStyle = gr; ctx.fillRect(x - SW * 0.22, y + SH * 0.4, SW * 0.44, 280); }
  for (let i = hi; i >= lo; i--) {
    const x = stairX(i) + ox, y = stairY(i) + oy;
    if (y < -SH * 2 || y > api.h + SH * 3) continue;
    const [top, front] = tileColors(i);
    ctx.fillStyle = front; ctx.beginPath(); ctx.roundRect(x - SW / 2 + 2, y + 2, SW - 4, SH - 4, 6); ctx.fill();
    ctx.fillStyle = top; ctx.beginPath(); ctx.roundRect(x - SW / 2, y - 7, SW, 15, 7); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.4)'; ctx.fillRect(x - SW / 2 + 8, y - 5, SW - 16, 2);
    if (i % 10 === 0 && i > 0) { ctx.fillStyle = 'rgba(0,0,0,.5)'; ctx.font = '900 12px system-ui'; ctx.textAlign = 'center'; ctx.fillText(i, x, y + 21); }
    const it = S.items[i];
    if (it && i > S.n) {
      const bounce = Math.sin(S.t * 5 + i) * 3;
      if (it === 'coin') { const w = Math.abs(Math.cos(S.t * 4 + i)) * 9 + 2; ctx.fillStyle = '#ffd84a'; ctx.shadowColor = '#ffd84a'; ctx.shadowBlur = 8; ctx.beginPath(); ctx.ellipse(x, y - 24 + bounce, w, 10, 0, 0, 7); ctx.fill(); ctx.shadowBlur = 0; }
      else { ctx.font = '24px system-ui'; ctx.textAlign = 'center'; ctx.fillText('⏱️', x, y - 16 + bounce); }
    }
  }
  // 캐릭터
  const cx = S.px + ox, cy = S.py + oy;
  const skin = BIOMES[biomeAt(S.n)].skin;
  if (S.fever > 0) { ctx.fillStyle = 'rgba(255,220,100,.28)'; ctx.beginPath(); ctx.arc(cx, cy - 20, 34 + Math.sin(S.t * 18) * 4, 0, 7); ctx.fill(); }
  drawChar(ctx, cx, cy, S.face, skin, S.dead, S.hop);

  // 다음 방향 힌트 (처음 몇 칸)
  if (api.state === 'play' && S.n < 6 && !S.dead) {
    const need = S.dirs[S.n + 1], act2 = S.fever > 0 ? '아무거나' : need === S.face ? '오르기' : '방향전환';
    ctx.fillStyle = 'rgba(255,255,255,.95)'; ctx.font = '900 18px system-ui'; ctx.textAlign = 'center'; ctx.strokeStyle = 'rgba(0,0,0,.5)'; ctx.lineWidth = 5;
    ctx.strokeText(`👉 ${act2}!`, api.w / 2, api.h * 0.3); ctx.fillText(`👉 ${act2}!`, api.w / 2, api.h * 0.3);
  }
  // 시간 게이지 / 피버 게이지
  const bw = Math.min(420, api.w - 40), bx = (api.w - bw) / 2;
  ctx.fillStyle = 'rgba(0,0,0,.45)'; ctx.beginPath(); ctx.roundRect(bx, 76, bw, 14, 7); ctx.fill();
  const tcol = S.fever > 0 ? '#ffd84a' : S.time < 0.3 ? '#ff4d6d' : '#6dff8b';
  ctx.fillStyle = tcol; ctx.beginPath(); ctx.roundRect(bx, 76, Math.max(14, bw * (S.fever > 0 ? clamp(S.fever / 7, 0, 1) : S.time)), 14, 7); ctx.fill();
  ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.beginPath(); ctx.roundRect(bx, 96, bw, 7, 4); ctx.fill();
  ctx.fillStyle = '#ff9f43'; ctx.beginPath(); ctx.roundRect(bx, 96, Math.max(7, bw * (S.fever > 0 ? 1 : S.gauge / S.gaugeNeed)), 7, 4); ctx.fill();
  ctx.font = '800 11px system-ui'; ctx.textAlign = 'left'; ctx.fillStyle = '#fff'; ctx.fillText(S.fever > 0 ? '🔥 FEVER' : '⏱ 시간', bx, 70); ctx.textAlign = 'right'; ctx.fillText(S.fever > 0 ? '' : `피버 ${S.gauge}/${S.gaugeNeed}`, bx + bw, 70);
  // 큰 층수
  ctx.textAlign = 'center'; ctx.font = '900 46px system-ui'; ctx.lineWidth = 7; ctx.strokeStyle = 'rgba(0,0,0,.4)'; ctx.fillStyle = '#fff';
  ctx.strokeText(`${S.n}`, api.w / 2, 158); ctx.fillText(`${S.n}`, api.w / 2, 158); ctx.font = '800 13px system-ui'; ctx.lineWidth = 4; ctx.strokeText('층', api.w / 2, 176); ctx.fillText('층', api.w / 2, 176);
  if (S.combo >= 10) { ctx.font = '900 16px system-ui'; ctx.fillStyle = '#ffd84a'; ctx.fillText(`${S.combo} COMBO`, api.w / 2, 198); }
  // 버튼
  const bwid = (api.w - 44) / 2, bh = clamp(api.h * 0.15, 78, 110), by = api.h - bh - 16 - 0;
  const btns = [{ k: 'turn', x: 16, label: '방향전환', icon: '↺', col: '#ff9f43' }, { k: 'climb', x: 28 + bwid, label: '오르기', icon: '↑', col: '#6dff8b' }];
  const need = S.dirs[S.n + 1], hint = S.n < 6 && !S.dead ? (S.fever > 0 ? '' : need === S.face ? 'climb' : 'turn') : '';
  for (const b of btns) {
    const pr = S.press[b.k], yy = by + pr * 6;
    ctx.globalAlpha = 0.92; ctx.fillStyle = b.col; ctx.beginPath(); ctx.roundRect(b.x, yy, bwid, bh - pr * 6, 20); ctx.fill();
    ctx.fillStyle = 'rgba(0,0,0,.2)'; ctx.fillRect(b.x + 12, yy + bh - pr * 6 - 10, bwid - 24, 3);
    if (hint === b.k) { ctx.strokeStyle = '#fff'; ctx.lineWidth = 4 + Math.sin(S.t * 10) * 2; ctx.beginPath(); ctx.roundRect(b.x - 3, yy - 3, bwid + 6, bh - pr * 6 + 6, 22); ctx.stroke(); }
    ctx.globalAlpha = 1; ctx.fillStyle = '#10142a'; ctx.textAlign = 'center'; ctx.font = '900 30px system-ui'; ctx.fillText(b.icon, b.x + bwid / 2, yy + bh * 0.42);
    ctx.font = '900 18px system-ui'; ctx.fillText(b.label, b.x + bwid / 2, yy + bh * 0.72);
    if (document.documentElement.dataset.input !== 'touch') { ctx.font = '800 11px system-ui'; ctx.fillStyle = 'rgba(0,0,0,.55)'; ctx.fillText(b.k === 'turn' ? '← / A / Z' : '→ / D / 스페이스', b.x + bwid / 2, yy + bh - 8); }
  }
  if (S.flash > 0) { ctx.fillStyle = `rgba(255,255,255,${S.flash * 0.7})`; ctx.fillRect(0, 0, api.w, api.h); }
  if (S.banner) { ctx.textAlign = 'center'; ctx.font = '900 32px system-ui'; ctx.lineWidth = 7; ctx.strokeStyle = 'rgba(0,0,0,.55)'; ctx.fillStyle = '#ffe66d'; ctx.globalAlpha = clamp(S.banner.life, 0, 1); ctx.strokeText(S.banner.t, api.w / 2, api.h * 0.4); ctx.fillText(S.banner.t, api.w / 2, api.h * 0.4); ctx.globalAlpha = 1; }
}

runArcade({
  onStart: () => RUN.begin(),
  debugState: () => S,
  slug: 'infinite-stairs',
  title: '무한의 계단',
  tag: '무한 모드',
  accent: '#ff6bb5',
  desc: '끝없이 이어지는 계단을 빠르게 올라가세요! 방향을 잘못 고르거나 시간이 다 닳으면 추락. 100층마다 새로운 세계와 새 친구가 나타나요.',
  howKb: '← / A / Z: 방향전환 · → / D / 스페이스: 오르기 · P: 일시정지',
  howTouch: '화면 왼쪽을 누르면 방향전환, 오른쪽을 누르면 오르기',
  reset, update, draw,
  hud: () => `${S.n}층 · ${SKINS[BIOMES[biomeAt(S.n)].skin]}`,
  onKey(k, api) {
    if (['arrowleft', 'a', 'z', 'j'].includes(k)) act('turn', api);
    else if (['arrowright', 'd', 'x', 'k', ' ', 'arrowup', 'w', 'enter'].includes(k)) act('climb', api);
  },
  onPointer(type, x, y, api) { if (type === 'down') act(x < api.w / 2 ? 'turn' : 'climb', api); },
});
