/**
 * 구름 점프 v2 — 끝없이 위로 뛰어오르는 고양이
 * 구름·스프링·부서지는 구름, 코인, 프로펠러/로켓/방패 아이템, 새와 UFO(밟으면 격파). 하늘 → 우주까지.
 */
import { runArcade, rand, clamp } from '../../shared/arcade.js';

let S, A;
const GRAV = 1500, JUMP = 770, SPRING = 1180;

function reset(api) {
  A = api;
  S = {
    p: { x: api.w / 2, y: api.h - 130, vx: 0, vy: -JUMP, face: 1, fly: 0, flyKind: '', shield: false, squash: 0, t: 0 },
    plats: [], coins: [], items: [], enemies: [], camY: 0, y0: api.h - 130, minY: api.h - 130, topY: api.h - 60, bonus: 0, nextEnemy: -600, ms: 0, banner: null, storm: api.h + 700, chain: 0, lastM: 0,
    stars: Array.from({ length: 80 }, () => ({ x: Math.random(), y: Math.random(), z: rand(0.3, 1) })),
    clouds: Array.from({ length: 10 }, () => ({ x: Math.random(), y: Math.random(), s: rand(0.7, 1.7) })),
  };
  S.plats.push({ x: api.w / 2 - 55, y: api.h - 60, w: 110, type: 'n', dir: 1, gone: false, bounce: 0, fade: 1 });
  while (S.topY > -api.h) genPlat(api);
}
const climb = (api) => Math.max(0, (S.y0 - S.minY) / 10);

function genPlat(api) {
  const h = climb(api);
  S.topY -= rand(54, 66 + Math.min(44, h * 0.12));
  const roll = Math.random();
  let type = 'n';
  if (h > 8 && roll < 0.2) type = 'move';
  else if (h > 20 && roll < 0.34) type = 'break';
  else if (h > 40 && roll < 0.42) type = 'vanish';
  else if (roll > 0.93) type = 'spring';
  const w = Math.max(56, 96 - h * 0.18), x = rand(8, api.w - w - 8);
  const pl = { x, y: S.topY, w, type, dir: Math.random() < 0.5 ? 1 : -1, gone: false, bounce: 0, fade: 1 };
  S.plats.push(pl);
  if (type !== 'break') {
    const r = Math.random();
    if (r < 0.055) S.items.push({ t: 'prop', x: x + w / 2, y: S.topY - 22 });
    else if (r < 0.065) S.items.push({ t: 'rocket', x: x + w / 2, y: S.topY - 24 });
    else if (r < 0.1) S.items.push({ t: 'shield', x: x + w / 2, y: S.topY - 22 });
    else if (r < 0.38) for (let i = -1; i <= 1; i++) S.coins.push({ x: x + w / 2 + i * 26, y: S.topY - 52 - (1 - Math.abs(i)) * 14, got: false });
  }
  if (S.topY < S.nextEnemy && h > 25) {
    S.nextEnemy -= rand(520, 900) - Math.min(250, h * 0.8);
    const ufo = h > 90 && Math.random() < 0.5;
    S.enemies.push({ kind: ufo ? 'ufo' : 'bird', x: rand(40, api.w - 40), y: S.topY - 60, dir: Math.random() < 0.5 ? 1 : -1, sp: rand(60, 110), ph: rand(0, 6), dead: false });
  }
}

function hurt(api) {
  if (S.p.fly > 0) return;
  if (S.p.shield) { S.p.shield = false; api.sfx.play('boom'); api.fx.shake(8); const [x, y] = [S.p.x, S.p.y - S.camY]; api.fx.ring(x, y, { r: 70, color: '#7ad8ff' }); S.p.vy = -JUMP * 0.8; return; }
  api.impact('#ff2d55', 1.3); api.vibrate(80); api.fx.burst(S.p.x, S.p.y - S.camY, { n: 24, color: ['#ffb347', '#fff'], speed: 220, g: 400 });
  api.gameOver('부딪혔어요!');
}

function update(dt, api) {
  A = api;
  const p = S.p; p.t += dt; S.ms += dt;
  let dir = 0; const k = api.keys;
  if (k.has('arrowleft') || k.has('a')) dir -= 1;
  if (k.has('arrowright') || k.has('d')) dir += 1;
  if (api.pointer.down) dir = api.pointer.x < api.w / 2 ? -1 : 1;
  p.vx += (dir * 340 - p.vx) * Math.min(1, dt * 10);
  if (dir) p.face = dir;
  p.x += p.vx * dt;
  if (p.x < -14) p.x = api.w + 14; if (p.x > api.w + 14) p.x = -14;
  p.squash = Math.max(0, p.squash - dt * 5);

  const prevY = p.y;
  if (p.fly > 0) {
    p.fly -= dt; p.vy = p.flyKind === 'rocket' ? -900 : -560; p.y += p.vy * dt;
    api.fx.burst(p.x - p.face * 4, p.y - S.camY + 16, { n: 2, color: p.flyKind === 'rocket' ? ['#ff9f43', '#ffd84a'] : ['#fff', '#cde'], speed: 90, angle: Math.PI / 2, spread: 0.8, g: 100, size: 4, life: 0.4 });
    if (p.fly <= 0) { p.vy = -200; api.sfx.play('whoosh'); }
  } else {
    p.vy += GRAV * dt; p.y += p.vy * dt;
    if (p.vy > 0) for (const pl of S.plats) {
      if (pl.gone || pl.fade < 0.3) continue;
      if (prevY + 14 <= pl.y + 2 && p.y + 14 >= pl.y && p.x > pl.x - 8 && p.x < pl.x + pl.w + 8) {
        const sx = p.x, sy = pl.y - S.camY; S.chain = 0;
        if (pl.type === 'break') { pl.gone = true; api.sfx.play('break', 3); api.fx.burst(pl.x + pl.w / 2, sy, { n: 12, color: '#c9a27e', speed: 150, g: 500, size: 4 }); p.vy = -JUMP * 0.95; }
        else {
          if (pl.type === 'spring') { p.vy = -SPRING; api.sfx.play('spring'); api.fx.ring(sx, sy, { r: 50, color: '#6dff8b' }); api.vibrate(15); }
          else { p.vy = -JUMP; api.sfx.play('jump'); }
          if (pl.type === 'vanish') pl.vanish = true;
          pl.bounce = 0.3; p.squash = 1;
          api.fx.burst(sx, sy, { n: 5, color: '#fff', speed: 70, angle: Math.PI / 2, spread: 2, g: 100, size: 3, life: 0.35 });
        }
        break;
      }
    }
  }
  for (const pl of S.plats) {
    if (pl.type === 'move') { pl.x += pl.dir * 75 * dt; if (pl.x < 4 || pl.x + pl.w > api.w - 4) pl.dir *= -1; }
    pl.bounce = Math.max(0, pl.bounce - dt);
    if (pl.vanish) pl.fade -= dt * 3;
  }
  // 코인 / 아이템
  for (const c of S.coins) if (!c.got && Math.hypot(c.x - p.x, c.y - p.y) < 24) { c.got = true; S.bonus += 5; api.sfx.play('coin', Math.floor(S.ms * 4) % 10); api.fx.burst(c.x, c.y - S.camY, { n: 6, color: '#ffd84a', speed: 110, size: 3, circle: true, life: 0.4 }); api.fx.text(c.x, c.y - S.camY - 10, '+5', { color: '#ffd84a', size: 14, life: 0.5, rise: 24 }); }
  for (const it of S.items) if (!it.got && Math.hypot(it.x - p.x, it.y - p.y) < 28) {
    it.got = true; api.sfx.play('power'); api.vibrate(20); api.fx.ring(it.x, it.y - S.camY, { r: 60, color: '#fff' });
    if (it.t === 'prop') { p.fly = 2.4; p.flyKind = 'prop'; api.fx.text(it.x, it.y - S.camY - 20, '프로펠러!', { color: '#bde', size: 20 }); }
    if (it.t === 'rocket') { p.fly = 3.4; p.flyKind = 'rocket'; api.fx.banner('🚀 로켓 부스트!', '#ff9f43'); api.fx.flash('#ff9f43', 0.35); api.slowmo(0.5, 0.25); S.storm += 700; api.fx.text(it.x, it.y - S.camY - 20, '로켓!', { color: '#ff9f43', size: 22 }); api.fx.shake(6); }
    if (it.t === 'shield') { p.shield = true; api.fx.text(it.x, it.y - S.camY - 20, '방패!', { color: '#7ad8ff', size: 20 }); }
  }
  // 적
  for (const e of S.enemies) {
    if (e.dead) continue;
    e.ph += dt * 5;
    if (e.kind === 'bird') { e.x += e.dir * e.sp * dt; if (e.x < 20 || e.x > api.w - 20) e.dir *= -1; e.y += Math.sin(e.ph) * 0.6; } else { e.x += Math.sin(e.ph * 0.4) * 50 * dt; }
    if (!e.near && Math.hypot(e.x - p.x, e.y - p.y) < 46 && Math.hypot(e.x - p.x, e.y - p.y) >= 30) { e.near = true; S.bonus += 10; api.fx.text(p.x, p.y - S.camY - 30, 'NEAR MISS +10', { color: '#ff9fb0', size: 14, life: 0.6 }); api.sfx.play('whoosh'); }
    if (Math.hypot(e.x - p.x, e.y - p.y) < 28) {
      if (p.fly > 0) { e.dead = true; api.fx.burst(e.x, e.y - S.camY, { n: 14, color: ['#fff', '#ffb347'], speed: 200, g: 300 }); api.sfx.play('boom'); S.bonus += 30; }
      else if (p.vy > 0 && p.y < e.y - 4) { e.dead = true; p.vy = -JUMP * 1.05; S.chain++; S.bonus += 50 * S.chain; p.squash = 1; api.sfx.play('break', 6 + S.chain); api.fx.shake(6); api.hitStop(0.07); api.fx.punch(0.03); S.storm += 120; api.fx.text(e.x, e.y - S.camY - 16, S.chain > 1 ? `STOMP x${S.chain}  +${50 * S.chain}` : '+50', { color: '#ffd84a', size: 22 }); if (S.chain >= 2) api.fx.flash('#ffd84a', 0.2); api.fx.burst(e.x, e.y - S.camY, { n: 16, color: ['#fff', e.kind === 'ufo' ? '#9bf' : '#ffb347'], speed: 220, g: 360 }); api.vibrate(20); }
      else hurt(api);
    }
  }
  if (p.y < S.minY) S.minY = p.y;
  { // 폭풍: 15m 이후 아래에서 차오른다. 닿으면 끝!
    const hh = climb(api);
    if (hh > 15) S.storm -= (42 + hh * 0.16) * dt;
    S.storm = Math.min(S.storm, S.camY + api.h + 520);
    const gap = S.storm - p.y; // 플레이어 아래 여유 거리
    api.danger = hh > 15 ? clamp((260 - gap) / 260, 0, 1) : 0;
    api.rush = p.fly > 0 ? 1 : 0;
    api.intensity = clamp(hh / 350 + (hh > 15 ? 0.2 : 0) + api.danger * 0.4 + (p.fly > 0 ? 0.3 : 0), 0, 1);
    if (hh > 15 && p.fly <= 0 && p.y + 14 > S.storm) { api.impact('#a070ff', 1.4); api.fx.burst(p.x, p.y - S.camY, { n: 24, color: ['#a070ff', '#fff'], speed: 220, g: 300 }); api.gameOver('폭풍에 휩쓸렸어요!'); return; }
  }
  const target = p.y - api.h * 0.42; if (target < S.camY) S.camY += (target - S.camY) * Math.min(1, dt * 9);
  const h = climb(api);
  api.setScore(Math.max(api.score, Math.floor(h) + S.bonus));
  const m100 = Math.floor(h / 100); if (m100 > (S.lastM || 0)) { S.lastM = m100; api.fx.banner(`${m100 * 100}m 돌파!`, '#fff', '폭풍이 더 빨라져요'); api.fx.flash('#fff', 0.3); api.sfx.play('fanfare'); api.fx.burst(api.w / 2, api.h * 0.3, { n: 40, color: ['#ffd84a', '#fff', '#ff7ad9'], speed: 280, g: 240, size: 4, life: 1 }); }
  if (S.banner) { S.banner.life -= dt; if (S.banner.life <= 0) S.banner = null; }
  while (S.topY > S.camY - 260) genPlat(api);
  const lim = S.camY + api.h + 90;
  S.plats = S.plats.filter((x) => x.y < lim && !x.gone && x.fade > 0);
  S.coins = S.coins.filter((c) => !c.got && c.y < lim); S.items = S.items.filter((c) => !c.got && c.y < lim); S.enemies = S.enemies.filter((e) => !e.dead && e.y < lim + 200);
  if (p.y > S.camY + api.h + 40) { api.fx.shake(10); api.sfx.play('hurt'); api.gameOver('아래로 떨어졌어요!'); }
}

function sky(h) {
  const stops = [[0, [135, 206, 255], [220, 240, 255]], [60, [90, 160, 240], [170, 215, 250]], [160, [40, 50, 130], [90, 110, 190]], [300, [8, 8, 30], [30, 20, 70]]];
  let i = 0; while (i < stops.length - 2 && h > stops[i + 1][0]) i++;
  const a = stops[i], b = stops[i + 1], k = clamp((h - a[0]) / (b[0] - a[0]), 0, 1), mix = (x, y) => x.map((v, j) => Math.round(v + (y[j] - v) * k));
  return [`rgb(${mix(a[1], b[1])})`, `rgb(${mix(a[2], b[2])})`];
}
function puff(ctx, x, y, w, col, sq) {
  ctx.fillStyle = col;
  ctx.beginPath(); ctx.roundRect(x, y - 2, w, 14 * sq, 8); ctx.fill();
  ctx.beginPath(); ctx.arc(x + w * 0.25, y - 2, 8, 0, 7); ctx.arc(x + w * 0.5, y - 5, 10, 0, 7); ctx.arc(x + w * 0.75, y - 2, 8, 0, 7); ctx.fill();
}

function draw(ctx, api) {
  A = api;
  const h = climb(api), [c1, c2] = sky(h), cy = -S.camY;
  const g = ctx.createLinearGradient(0, 0, 0, api.h); g.addColorStop(0, c1); g.addColorStop(1, c2); ctx.fillStyle = g; ctx.fillRect(0, 0, api.w, api.h);
  const sa = clamp((h - 90) / 120, 0, 1);
  if (sa > 0) for (const s of S.stars) { ctx.fillStyle = `rgba(255,255,255,${sa * (0.3 + s.z * 0.6)})`; ctx.fillRect(s.x * api.w, (s.y * api.h + S.camY * 0.08 * s.z) % api.h, s.z * 2.2, s.z * 2.2); }
  if (h > 180) { ctx.fillStyle = `rgba(190,150,255,${clamp((h - 180) / 80, 0, 0.6)})`; ctx.beginPath(); ctx.arc(api.w * 0.2, 150 + (S.camY * 0.03) % 30, 44, 0, 7); ctx.fill(); ctx.fillStyle = 'rgba(255,255,255,.12)'; ctx.beginPath(); ctx.ellipse(api.w * 0.2, 150 + (S.camY * 0.03) % 30, 74, 12, -0.4, 0, 7); ctx.fill(); }
  const ca = clamp(1 - (h - 80) / 100, 0, 1);
  if (ca > 0) for (const c of S.clouds) { const yy = (((c.y * api.h * 1.4 - S.camY * 0.25 * c.s) % (api.h + 100)) + api.h + 100) % (api.h + 100) - 50, cx = c.x * api.w; ctx.fillStyle = `rgba(255,255,255,${0.5 * ca})`; ctx.beginPath(); ctx.ellipse(cx, yy, 50 * c.s, 15 * c.s, 0, 0, 7); ctx.ellipse(cx + 28 * c.s, yy + 4, 34 * c.s, 12 * c.s, 0, 0, 7); ctx.ellipse(cx - 26 * c.s, yy + 4, 30 * c.s, 11 * c.s, 0, 0, 7); ctx.fill(); }

  for (const pl of S.plats) {
    const y = pl.y + cy; if (y < -40 || y > api.h + 40) continue;
    const sq = pl.bounce > 0 ? 1 - Math.sin((pl.bounce / 0.3) * Math.PI) * 0.4 : 1;
    ctx.globalAlpha = clamp(pl.fade, 0, 1);
    const col = pl.type === 'break' ? '#e0c19a' : pl.type === 'move' ? '#ffd0f0' : pl.type === 'spring' ? '#c9f7cf' : pl.type === 'vanish' ? '#cfe9ff' : '#ffffff';
    puff(ctx, pl.x, y, pl.w, col, sq);
    ctx.fillStyle = 'rgba(0,0,0,.07)'; ctx.fillRect(pl.x + 6, y + 8, pl.w - 12, 3);
    if (pl.type === 'spring') { ctx.fillStyle = '#ff5d73'; ctx.fillRect(pl.x + pl.w / 2 - 9, y - 14 + (1 - sq) * 8, 18, 8 * sq); ctx.strokeStyle = '#a02040'; ctx.lineWidth = 2; ctx.strokeRect(pl.x + pl.w / 2 - 9, y - 14 + (1 - sq) * 8, 18, 8 * sq); }
    if (pl.type === 'break') { ctx.strokeStyle = '#8a6a4a'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(pl.x + pl.w * 0.4, y - 8); ctx.lineTo(pl.x + pl.w * 0.5, y + 4); ctx.lineTo(pl.x + pl.w * 0.58, y + 10); ctx.stroke(); }
    if (pl.type === 'move') { ctx.fillStyle = '#d070b0'; ctx.fillRect(pl.x + 6, y + 3, 6, 3); ctx.fillRect(pl.x + pl.w - 12, y + 3, 6, 3); }
    ctx.globalAlpha = 1;
  }
  const tt = performance.now() / 1000;
  for (const c of S.coins) { const y = c.y + cy; if (y < -20 || y > api.h + 20) continue; const w = Math.abs(Math.cos(tt * 4 + c.x)) * 9 + 2; ctx.fillStyle = '#ffd84a'; ctx.shadowColor = '#ffd84a'; ctx.shadowBlur = 8; ctx.beginPath(); ctx.ellipse(c.x, y, w, 9, 0, 0, 7); ctx.fill(); ctx.shadowBlur = 0; }
  ctx.textAlign = 'center'; ctx.font = '26px system-ui';
  for (const it of S.items) { const y = it.y + cy + Math.sin(tt * 4 + it.x) * 3; ctx.fillText(it.t === 'prop' ? '🚁' : it.t === 'rocket' ? '🚀' : '🛡️', it.x, y + 8); }
  for (const e of S.enemies) {
    const x = e.x, y = e.y + cy; if (y < -40 || y > api.h + 40) continue;
    if (e.kind === 'bird') {
      const fl = Math.sin(e.ph * 2) * 8; ctx.fillStyle = '#e8506a'; ctx.beginPath(); ctx.ellipse(x, y, 14, 10, 0, 0, 7); ctx.fill();
      ctx.beginPath(); ctx.moveTo(x - 4, y - 2); ctx.lineTo(x - 22, y - 12 + fl); ctx.lineTo(x - 8, y + 4); ctx.moveTo(x + 4, y - 2); ctx.lineTo(x + 22, y - 12 + fl); ctx.lineTo(x + 8, y + 4); ctx.fill();
      ctx.fillStyle = '#ffd84a'; ctx.beginPath(); ctx.moveTo(x + e.dir * 12, y - 2); ctx.lineTo(x + e.dir * 22, y + 2); ctx.lineTo(x + e.dir * 12, y + 5); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(x + e.dir * 5, y - 3, 3, 0, 7); ctx.fill(); ctx.fillStyle = '#222'; ctx.beginPath(); ctx.arc(x + e.dir * 6, y - 3, 1.5, 0, 7); ctx.fill();
    } else {
      ctx.fillStyle = 'rgba(120,255,200,.2)'; ctx.beginPath(); ctx.moveTo(x - 8, y + 10); ctx.lineTo(x + 8, y + 10); ctx.lineTo(x + 22, y + 60); ctx.lineTo(x - 22, y + 60); ctx.fill();
      ctx.fillStyle = '#9bb4d0'; ctx.beginPath(); ctx.ellipse(x, y, 24, 8, 0, 0, 7); ctx.fill(); ctx.fillStyle = '#7ad8ff'; ctx.beginPath(); ctx.ellipse(x, y - 6, 12, 9, 0, Math.PI, 0); ctx.fill();
      ctx.fillStyle = '#ffd84a'; for (let i = -1; i <= 1; i++) { ctx.beginPath(); ctx.arc(x + i * 12, y + 2, 2, 0, 7); ctx.fill(); }
    }
  }
  { // 폭풍 구름
    const sy = S.storm + cy;
    if (sy < api.h + 60) {
      const t2 = performance.now() / 1000, gg = ctx.createLinearGradient(0, sy - 90, 0, sy + 40); gg.addColorStop(0, 'rgba(60,30,110,0)'); gg.addColorStop(0.5, 'rgba(60,30,110,.8)'); gg.addColorStop(1, 'rgba(25,10,60,.97)');
      ctx.fillStyle = gg; ctx.fillRect(0, sy - 90, api.w, api.h - sy + 130);
      ctx.fillStyle = 'rgba(40,18,85,.95)'; for (let i = -1; i < api.w / 60 + 1; i++) { ctx.beginPath(); ctx.arc(i * 60 + Math.sin(t2 + i) * 8, sy - 6 + Math.sin(t2 * 1.6 + i * 2) * 6, 40, 0, 7); ctx.fill(); }
      if (Math.sin(t2 * 7) > 0.93) { ctx.strokeStyle = '#e8d8ff'; ctx.lineWidth = 3; ctx.shadowColor = '#b090ff'; ctx.shadowBlur = 12; const lx = (Math.floor(t2 * 7) * 97) % api.w; ctx.beginPath(); ctx.moveTo(lx, sy - 20); ctx.lineTo(lx + 14, sy + 18); ctx.lineTo(lx - 6, sy + 30); ctx.stroke(); ctx.shadowBlur = 0; }
    }
  }
  // 고양이
  const p = S.p, x = p.x, y = p.y + cy;
  ctx.save(); ctx.translate(x, y); ctx.scale(p.face, 1);
  const stretch = p.fly > 0 ? 1.1 : clamp(1 + p.vy / 3400, 0.88, 1.18) - p.squash * 0.18;
  ctx.scale(1 / stretch, stretch);
  if (p.shield) { ctx.strokeStyle = 'rgba(120,220,255,.85)'; ctx.fillStyle = 'rgba(120,220,255,.18)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(0, 0, 26, 0, 7); ctx.fill(); ctx.stroke(); }
  const tail = Math.sin(p.t * 8) * 6;
  ctx.strokeStyle = '#ffa63d'; ctx.lineWidth = 5; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(-12, 6); ctx.quadraticCurveTo(-28, 4 + tail, -22, -12); ctx.stroke();
  ctx.fillStyle = '#ffb347'; ctx.beginPath(); ctx.ellipse(0, 0, 15, 15, 0, 0, 7); ctx.fill();
  ctx.fillStyle = '#ffe3b8'; ctx.beginPath(); ctx.ellipse(0, 6, 9, 8, 0, 0, 7); ctx.fill();
  ctx.fillStyle = '#ffb347'; ctx.beginPath(); ctx.moveTo(-13, -10); ctx.lineTo(-9, -27); ctx.lineTo(-2, -14); ctx.moveTo(13, -10); ctx.lineTo(9, -27); ctx.lineTo(2, -14); ctx.fill();
  ctx.fillStyle = '#ff9aa8'; ctx.beginPath(); ctx.moveTo(-9, -15); ctx.lineTo(-8, -22); ctx.lineTo(-5, -15); ctx.moveTo(9, -15); ctx.lineTo(8, -22); ctx.lineTo(5, -15); ctx.fill();
  ctx.fillStyle = '#222'; ctx.beginPath(); ctx.arc(-5, -4, 2.6, 0, 7); ctx.arc(6, -4, 2.6, 0, 7); ctx.fill();
  ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(-4.2, -4.8, 0.9, 0, 7); ctx.arc(6.8, -4.8, 0.9, 0, 7); ctx.fill();
  ctx.fillStyle = '#ff6f86'; ctx.beginPath(); ctx.arc(0.5, 1, 1.8, 0, 7); ctx.fill();
  ctx.strokeStyle = '#7a4a1a'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(-13, 0); ctx.lineTo(-20, -2); ctx.moveTo(-13, 3); ctx.lineTo(-20, 4); ctx.moveTo(14, 0); ctx.lineTo(21, -2); ctx.moveTo(14, 3); ctx.lineTo(21, 4); ctx.stroke();
  if (p.fly > 0) {
    if (p.flyKind === 'prop') { ctx.strokeStyle = '#cde'; ctx.lineWidth = 3; const a = Math.sin(p.t * 40) * 22; ctx.beginPath(); ctx.moveTo(-a, -30); ctx.lineTo(a, -30); ctx.moveTo(0, -30); ctx.lineTo(0, -22); ctx.stroke(); }
    else { ctx.fillStyle = '#ff6b81'; ctx.fillRect(-9, 12, 18, 14); ctx.fillStyle = '#ffd84a'; ctx.beginPath(); ctx.moveTo(-8, 26); ctx.lineTo(0, 26 + 10 + Math.random() * 10); ctx.lineTo(8, 26); ctx.fill(); }
  }
  ctx.restore();
  if (S.banner) { ctx.textAlign = 'center'; ctx.font = '900 40px system-ui'; ctx.lineWidth = 7; ctx.strokeStyle = 'rgba(0,0,0,.45)'; ctx.fillStyle = '#fff'; ctx.globalAlpha = clamp(S.banner.life, 0, 1); ctx.strokeText(S.banner.t, api.w / 2, api.h * 0.25); ctx.fillText(S.banner.t, api.w / 2, api.h * 0.25); ctx.globalAlpha = 1; }
  if (api.state === 'play' && api.score < 3) { ctx.fillStyle = 'rgba(0,0,0,.6)'; ctx.font = '800 16px system-ui'; ctx.textAlign = 'center'; ctx.fillText(document.documentElement.dataset.input === 'touch' ? '화면 왼쪽/오른쪽을 누른 채로 이동' : '← → / A D 로 좌우 이동 · 적은 위에서 밟으세요!', api.w / 2, api.h * 0.3); }
}

runArcade({
  slug: 'cloud-hop', musicRoot: 110,
  title: '구름 점프',
  tag: '캐주얼',
  accent: '#ffb347',
  desc: '아래에서 폭풍이 차오른다! 멈추면 끝 — 쉬지 말고 올라가세요. 구름을 밟고 하늘 끝, 우주까지! 코인을 모으고 새와 UFO를 밟아 쓰러뜨리세요. 프로펠러·로켓·방패 아이템이 도와줘요.',
  howKb: '← → / A D: 좌우 이동 · 적은 위에서 밟으면 격파 · P: 일시정지',
  howTouch: '화면의 왼쪽 / 오른쪽을 누르고 있으면 그쪽으로 이동',
  reset, update, draw,
  hud: (api) => `${Math.floor(climb(api))}m`,
});
