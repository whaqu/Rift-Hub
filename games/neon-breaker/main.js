/**
 * 네온 브레이커 v2 — 벽돌깨기
 * 콤보 배율, 폭탄 벽돌, 단단한 벽돌, 레이저·파이어볼·멀티볼 등 아이템 7종, 레벨마다 다른 배치.
 */
import { runArcade, rand, clamp } from '../../shared/arcade.js';

const COLS = 11;
const ROW_COL = ['#ff4d6d', '#ff9f43', '#ffd84a', '#6dff8b', '#4dd6ff', '#9b7bff', '#ff7ad9', '#7affd1', '#ffb37a'];
const ITEMS = {
  W: { col: '#4dd6ff', name: '큰 패들' }, M: { col: '#ff7ad9', name: '멀티볼' }, S: { col: '#9b7bff', name: '슬로' },
  L: { col: '#ff4d6d', name: '레이저' }, F: { col: '#ff9f43', name: '파이어볼' }, H: { col: '#6dff8b', name: '생명 +1' }, B: { col: '#ffd84a', name: '보너스' },
};
const ITEM_KEYS = ['W', 'M', 'S', 'L', 'F', 'H', 'B', 'W', 'M', 'L'];
let S, A;

function dims(api) {
  S.bw = (api.w - 24) / COLS; S.bh = clamp(api.h / 24, 18, 28); S.top = 86; S.gap = 4;
  S.pw0 = clamp(api.w / 5.2, 84, 140);
}
const bx = (br) => 12 + br.c * S.bw;
const by = (br) => S.top + br.r * (S.bh + S.gap);

function buildLevel() {
  const L = S.level, rows = Math.min(9, 4 + Math.ceil(L / 2)), pat = (L - 1) % 6;
  S.bricks = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < COLS; c++) {
    let keep = true;
    if (pat === 1) keep = c >= r && c < COLS - r;
    else if (pat === 2) keep = (r + c) % 2 === 0;
    else if (pat === 3) keep = Math.abs(c - (COLS - 1) / 2) + Math.abs(r - (rows - 1) / 2) * 1.6 <= 5.6;
    else if (pat === 4) keep = c % 3 !== 1;
    else if (pat === 5) keep = r > 0.6 + Math.sin(c * 0.9) * 1.6;
    if (!keep) continue;
    let type = 'n', hp = 1;
    const roll = Math.random();
    if (L >= 2 && roll < 0.07) type = 'x';
    else if (L >= 4 && roll < 0.11 && r > 0) type = 'm';
    else if (r < Math.min(3, Math.floor(L / 2))) { type = 't'; hp = 2; }
    if (type === 'm') hp = 99;
    S.bricks.push({ c, r, hp, max: hp, type, flash: 0 });
  }
  if (!S.bricks.some((b) => b.type !== 'm')) S.bricks.push({ c: 5, r: 0, hp: 1, max: 1, type: 'n', flash: 0 });
}
const breakable = () => S.bricks.filter((b) => b.hp > 0 && b.type !== 'm');

function newBall(x, y, vx = 0, vy = 0, stuck = false) { return { x, y, vx, vy, stuck, r: 7, trail: [] }; }
function stick() { S.balls = [newBall(S.px, S.py - 12, 0, 0, true)]; S.combo = 0; }

function reset(api) {
  A = api;
  S = { level: 1, lives: 3, bricks: [], balls: [], items: [], lasers: [], px: api.w / 2, py: api.h - 76, speed: 340, combo: 0, comboT: 0, wide: 0, slow: 0, laser: 0, fire: 0, laserCd: 0, squash: 0, banner: { t: '레벨 1', life: 1.6 }, stars: Array.from({ length: 70 }, () => ({ x: Math.random(), y: Math.random(), z: rand(0.2, 1) })), bgT: 0 };
  dims(api); S.px = api.w / 2; S.py = api.h - 76;
  buildLevel(); stick();
}
const padW = () => S.pw0 * (S.wide > 0 ? 1.55 : 1);

function launch() {
  for (const b of S.balls) if (b.stuck) {
    b.stuck = false; const a = -Math.PI / 2 + rand(-0.3, 0.3); b.vx = Math.cos(a) * S.speed; b.vy = Math.sin(a) * S.speed; A.sfx.play('jump');
  }
}

function addItem(x, y, t) { S.items.push({ x, y, t }); }

function damageBrick(br, power, ball, silent) {
  if (br.hp <= 0) return;
  if (br.type === 'm') { A.sfx.play('hit', 0); br.flash = 0.1; return; }
  br.hp -= power; br.flash = 0.12;
  S.combo++; S.comboT = 2.2;
  const mult = Math.min(8, 1 + Math.floor(S.combo / 4));
  const x = bx(br) + S.bw / 2, y = by(br) + S.bh / 2, col = br.type === 'x' ? '#ff9f43' : ROW_COL[br.r % ROW_COL.length];
  if (br.hp > 0) { A.sfx.play('hit', S.combo % 12); A.fx.burst(x, y, { n: 4, color: '#fff', speed: 90, size: 2.5, life: 0.3 }); A.addScore(5 * mult); return; }
  A.sfx.play('break', S.combo % 14);
  for (const bl of S.balls) { const sp = Math.hypot(bl.vx, bl.vy); if (sp > 0 && sp < 700) { bl.vx *= 1.007; bl.vy *= 1.007; } }
  if ([8, 16, 24, 32, 48].includes(S.combo)) { A.fx.banner(`${S.combo} COMBO`, '#ffd84a', ['좋아!', '굉장해!', '미쳤다!', '신의 손!', '전설!'][[8, 16, 24, 32, 48].indexOf(S.combo)]); A.fx.flash('#ffd84a', 0.22); A.fx.punch(0.03); A.sfx.play('levelup'); A.addScore(S.combo * 10); }
  A.fx.burst(x, y, { n: 12, color: [col, '#fff'], speed: 190, g: 260, size: 4, life: 0.6 });
  A.addScore((br.type === 'x' ? 25 : 10) * mult);
  if (S.combo % 5 === 0) A.fx.text(x, y - 14, `콤보 x${mult}`, { color: '#ffd84a', size: 20 });
  if (br.type === 'x') explode(br);
  if (!silent && Math.random() < 0.15) addItem(x, y, ITEM_KEYS[Math.floor(Math.random() * ITEM_KEYS.length)]);
}
function explode(br) {
  A.sfx.play('boom'); A.impact('#ff9f43', 1.3);
  const x = bx(br) + S.bw / 2, y = by(br) + S.bh / 2;
  A.fx.ring(x, y, { r: S.bw * 2.2, color: '#ff9f43', width: 6 }); A.fx.burst(x, y, { n: 26, color: ['#ff9f43', '#ffd84a', '#fff'], speed: 260, g: 200, size: 5 });
  for (const o of S.bricks) {
    if (o === br || o.hp <= 0 || o.type === 'm') continue;
    if (Math.abs(o.c - br.c) <= 1 && Math.abs(o.r - br.r) <= 1) setTimeout(() => damageBrick(o, 2, null, true), 90);
  }
}

function update(dt, api) {
  A = api;
  const k = api.keys, prevPx = S.px;
  if (k.has('arrowleft') || k.has('a')) S.px -= 560 * dt;
  if (k.has('arrowright') || k.has('d')) S.px += 560 * dt;
  if (api.pointer.down || (api.pointer.x && !('ontouchstart' in window))) S.px += (api.pointer.x - S.px) * Math.min(1, dt * 24);
  S.px = clamp(S.px, padW() / 2 + 6, api.w - padW() / 2 - 6);
  S.wide = Math.max(0, S.wide - dt); S.slow = Math.max(0, S.slow - dt); S.laser = Math.max(0, S.laser - dt); S.fire = Math.max(0, S.fire - dt);
  S.squash = Math.max(0, S.squash - dt * 5); S.bgT += dt;
  S.comboT -= dt; if (S.comboT <= 0) S.combo = 0;
  { // 긴장감: 공이 패들 옆으로 빠지려 할 때 + 마지막 생명
    let near = 0, maxSp = 0;
    for (const b of S.balls) {
      maxSp = Math.max(maxSp, Math.hypot(b.vx, b.vy));
      if (!b.stuck && b.vy > 0 && b.y > S.py - 150 && b.y < S.py + 14 && Math.abs(b.x - S.px) > padW() / 2 + 4) near = Math.max(near, 0.35 + (b.y - (S.py - 150)) / 150 * 0.6);
    }
    api.danger = Math.max(near, S.lives <= 1 ? 0.28 : 0);
    api.rush = clamp((maxSp - 520) / 160, 0, 1);
    api.intensity = clamp(S.level / 9 + S.combo / 40 + (maxSp - 340) / 500 + (S.lives <= 1 ? 0.2 : 0), 0, 1);
  }
  if (S.banner) { S.banner.life -= dt; if (S.banner.life <= 0) S.banner = null; }
  const spd = S.slow > 0 ? 0.62 : 1;

  // 레이저
  if (S.laser > 0) {
    S.laserCd -= dt;
    if (S.laserCd <= 0) { S.laserCd = 0.32; const w = padW(); for (const sx of [-w / 2 + 8, w / 2 - 8]) S.lasers.push({ x: S.px + sx, y: S.py }); api.sfx.play('shoot'); }
  }
  for (const l of S.lasers) {
    l.y -= 720 * dt;
    for (const br of S.bricks) {
      if (br.hp <= 0) continue;
      if (l.x > bx(br) && l.x < bx(br) + S.bw && l.y < by(br) + S.bh && l.y > by(br) - 10) { l.dead = true; damageBrick(br, 1); break; }
    }
    if (l.y < 40) l.dead = true;
  }
  S.lasers = S.lasers.filter((l) => !l.dead);

  for (const b of S.balls) {
    if (b.stuck) { b.x = S.px; b.y = S.py - 12; continue; }
    const speed = Math.hypot(b.vx, b.vy) * spd, steps = Math.max(2, Math.ceil((speed * dt) / 5));
    for (let s = 0; s < steps; s++) {
      b.x += (b.vx * spd * dt) / steps; b.y += (b.vy * spd * dt) / steps;
      if (b.x < b.r) { b.x = b.r; b.vx = Math.abs(b.vx); api.sfx.play('hit', 2); }
      if (b.x > api.w - b.r) { b.x = api.w - b.r; b.vx = -Math.abs(b.vx); api.sfx.play('hit', 2); }
      if (b.y < b.r + 56) { b.y = b.r + 56; b.vy = Math.abs(b.vy); api.sfx.play('hit', 3); }
      if (b.vy > 0 && b.y + b.r >= S.py && b.y + b.r <= S.py + 18 && Math.abs(b.x - S.px) <= padW() / 2 + b.r) {
        const rel = clamp((b.x - S.px) / (padW() / 2), -1, 1), sp = Math.min(640, Math.hypot(b.vx, b.vy) * 1.01), a = -Math.PI / 2 + rel * 1.08;
        const edge = Math.abs(rel) > 0.88, hot = sp > 540;
        b.vx = Math.cos(a) * sp; b.vy = Math.sin(a) * sp; b.y = S.py - b.r; S.squash = 1; S.combo = 0;
        if (edge) { api.fx.banner('CLUTCH!', '#ff6b81', '아슬아슬 세이브 +50'); api.addScore(50); api.hitStop(0.09); api.fx.flash('#ff6b81', 0.25); api.sfx.play('perfect', 6); api.fx.punch(0.04); }
        else if (Math.abs(rel) < 0.12) { api.fx.text(b.x, S.py - 26, 'PERFECT', { color: '#6dff8b', size: 16 }); api.addScore(10); api.sfx.play('perfect', 2); }
        if (hot) api.fx.shake(4);
        api.sfx.play('step', 4); api.fx.burst(b.x, S.py, { n: 6, color: '#4dd6ff', speed: 110, angle: -Math.PI / 2, spread: 2, g: 200, size: 3 }); api.vibrate(8);
      }
      for (const br of S.bricks) {
        if (br.hp <= 0) continue;
        const x = bx(br), y = by(br), w = S.bw - S.gap, h = S.bh;
        if (b.x + b.r > x && b.x - b.r < x + w && b.y + b.r > y && b.y - b.r < y + h) {
          if (S.fire > 0 && br.type !== 'm') { damageBrick(br, 3, b); continue; }
          const ox = Math.min(b.x + b.r - x, x + w - (b.x - b.r)), oy = Math.min(b.y + b.r - y, y + h - (b.y - b.r));
          if (ox < oy) { b.vx = (b.x < x + w / 2 ? -1 : 1) * Math.abs(b.vx); b.x += b.x < x + w / 2 ? -ox : ox; } else { b.vy = (b.y < y + h / 2 ? -1 : 1) * Math.abs(b.vy); b.y += b.y < y + h / 2 ? -oy : oy; }
          damageBrick(br, 1, b); break;
        }
      }
    }
    b.trail.push({ x: b.x, y: b.y }); if (b.trail.length > 12) b.trail.shift();
  }
  S.balls = S.balls.filter((b) => b.y < api.h + 24);
  if (S.balls.length === 0) {
    S.lives--; S.wide = 0; S.laser = 0; S.fire = 0; S.combo = 0;
    api.impact('#ff2d55', 1.4); api.slowmo(0.3, 0.5); api.sfx.play('hurt'); api.vibrate(80); api.fx.burst(S.px, S.py, { n: 24, color: '#4dd6ff', speed: 220, g: 300 });
    if (S.lives <= 0) { api.gameOver('공을 모두 놓쳤어요'); return; }
    stick();
  }

  for (const it of S.items) {
    it.y += 150 * dt;
    if (it.y > S.py - 8 && it.y < S.py + 22 && Math.abs(it.x - S.px) < padW() / 2 + 12) {
      it.dead = true; api.addScore(30); api.sfx.play('power'); api.vibrate(15);
      api.fx.text(it.x, S.py - 24, ITEMS[it.t].name, { color: ITEMS[it.t].col, size: 18 }); api.fx.ring(it.x, S.py, { r: 50, color: ITEMS[it.t].col });
      if (it.t === 'W') S.wide = 14;
      if (it.t === 'S') S.slow = 9;
      if (it.t === 'L') S.laser = 10;
      if (it.t === 'F') S.fire = 7;
      if (it.t === 'H') S.lives = Math.min(5, S.lives + 1);
      if (it.t === 'B') api.addScore(150);
      if (it.t === 'M') {
        const src = S.balls.find((b) => !b.stuck) || S.balls[0];
        if (src && !src.stuck) for (const d of [-0.45, 0.45]) { const sp = Math.hypot(src.vx, src.vy), a = Math.atan2(src.vy, src.vx) + d; S.balls.push(newBall(src.x, src.y, Math.cos(a) * sp, Math.sin(a) * sp)); }
      }
    }
    if (it.y > api.h + 20) it.dead = true;
  }
  S.items = S.items.filter((i) => !i.dead);
  for (const br of S.bricks) br.flash = Math.max(0, br.flash - dt);
  S.bricks = S.bricks.filter((b) => b.hp > 0 || b.flash > 0 || b.type === 'm');
  void prevPx;

  if (breakable().length === 0) {
    S.level++; S.speed = Math.min(580, S.speed + 26); api.addScore(150 + S.lives * 30);
    api.sfx.play('fanfare'); api.fx.banner(`레벨 ${S.level}`, '#6dff8b', '공이 더 빨라집니다!'); api.impact('#6dff8b', 1.6); api.slowmo(0.35, 0.45);
    api.fx.burst(api.w / 2, api.h / 2, { n: 60, color: ROW_COL, speed: 320, g: 200, size: 5, life: 1 });
    buildLevel(); stick(); S.items = []; S.lasers = []; S.lives = Math.min(5, S.lives + 1);
  }
}

function draw(ctx, api) {
  const hue = (S.level * 37 + 230) % 360;
  const g = ctx.createLinearGradient(0, 0, 0, api.h); g.addColorStop(0, `hsl(${hue} 60% 9%)`); g.addColorStop(1, `hsl(${(hue + 50) % 360} 55% 16%)`);
  ctx.fillStyle = g; ctx.fillRect(0, 0, api.w, api.h);
  for (const s of S.stars) { const y = (s.y * api.h + S.bgT * 14 * s.z) % api.h; ctx.fillStyle = `rgba(255,255,255,${0.25 + s.z * 0.5})`; ctx.fillRect(s.x * api.w, y, s.z * 2, s.z * 2); }
  ctx.strokeStyle = 'rgba(255,255,255,.04)'; ctx.lineWidth = 1; ctx.beginPath();
  for (let x = 0; x < api.w; x += 48) { ctx.moveTo(x, 56); ctx.lineTo(x, api.h); }
  for (let y = 56; y < api.h; y += 48) { ctx.moveTo(0, y); ctx.lineTo(api.w, y); }
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,.12)'; ctx.fillRect(0, 54, api.w, 2);

  for (const br of S.bricks) {
    const x = bx(br), y = by(br), w = S.bw - S.gap, h = S.bh, col = br.type === 'm' ? '#8a93a8' : br.type === 'x' ? '#ff9f43' : ROW_COL[br.r % ROW_COL.length];
    if (br.hp <= 0) { ctx.globalAlpha = br.flash / 0.12; ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.roundRect(x, y, w, h, 6); ctx.fill(); ctx.globalAlpha = 1; continue; }
    ctx.shadowColor = col; ctx.shadowBlur = br.type === 'x' ? 16 : 8;
    ctx.fillStyle = br.flash > 0 ? '#fff' : col; ctx.beginPath(); ctx.roundRect(x, y, w, h, 6); ctx.fill(); ctx.shadowBlur = 0;
    ctx.fillStyle = 'rgba(255,255,255,.28)'; ctx.fillRect(x + 3, y + 2, w - 6, h * 0.28);
    if (br.type === 't') { ctx.strokeStyle = br.hp === 2 ? '#fff' : 'rgba(0,0,0,.35)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.roundRect(x + 3, y + 3, w - 6, h - 6, 4); ctx.stroke(); if (br.hp === 1) { ctx.beginPath(); ctx.moveTo(x + w * 0.3, y + 2); ctx.lineTo(x + w * 0.45, y + h * 0.6); ctx.lineTo(x + w * 0.6, y + h - 2); ctx.stroke(); } }
    if (br.type === 'x') { ctx.fillStyle = '#3a1500'; ctx.font = `900 ${h * 0.7}px system-ui`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('💥', x + w / 2, y + h / 2 + 1); ctx.textBaseline = 'alphabetic'; }
    if (br.type === 'm') { ctx.strokeStyle = 'rgba(255,255,255,.35)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x + 6, y + h - 5); ctx.lineTo(x + w - 6, y + 5); ctx.stroke(); }
  }
  for (const l of S.lasers) { ctx.fillStyle = '#ff6b81'; ctx.shadowColor = '#ff4d6d'; ctx.shadowBlur = 10; ctx.fillRect(l.x - 2, l.y - 14, 4, 16); ctx.shadowBlur = 0; }
  for (const it of S.items) {
    const c = ITEMS[it.t].col; ctx.shadowColor = c; ctx.shadowBlur = 14; ctx.fillStyle = c; ctx.beginPath(); ctx.roundRect(it.x - 14, it.y - 11, 28, 22, 8); ctx.fill(); ctx.shadowBlur = 0;
    ctx.fillStyle = '#10142a'; ctx.font = '900 14px system-ui'; ctx.textAlign = 'center'; ctx.fillText(it.t, it.x, it.y + 5);
  }
  // 패들
  const pw = padW(), sq = 1 - S.squash * 0.35;
  ctx.shadowColor = S.fire > 0 ? '#ff9f43' : '#4dd6ff'; ctx.shadowBlur = 18;
  ctx.fillStyle = S.laser > 0 ? '#ff6b81' : S.wide > 0 ? '#ffd84a' : '#4dd6ff';
  ctx.beginPath(); ctx.roundRect(S.px - pw / 2, S.py + (1 - sq) * 6, pw, 12 * sq, 6); ctx.fill(); ctx.shadowBlur = 0;
  ctx.fillStyle = 'rgba(255,255,255,.5)'; ctx.fillRect(S.px - pw / 2 + 8, S.py + 2 + (1 - sq) * 6, pw - 16, 2);
  if (S.laser > 0) { ctx.fillStyle = '#fff'; ctx.fillRect(S.px - pw / 2 + 4, S.py - 6, 6, 8); ctx.fillRect(S.px + pw / 2 - 10, S.py - 6, 6, 8); }
  // 공 + 꼬리
  for (const b of S.balls) {
    const fire = S.fire > 0;
    b.trail.forEach((t, i) => { ctx.globalAlpha = (i / b.trail.length) * 0.5; ctx.fillStyle = fire ? '#ff9f43' : '#9fe8ff'; ctx.beginPath(); ctx.arc(t.x, t.y, b.r * (i / b.trail.length), 0, 7); ctx.fill(); });
    ctx.globalAlpha = 1; ctx.shadowColor = fire ? '#ff7a00' : '#fff'; ctx.shadowBlur = 16; ctx.fillStyle = fire ? '#ffd2a0' : '#fff'; ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, 7); ctx.fill(); ctx.shadowBlur = 0;
  }
  // 상태 아이콘
  let ix = 14; ctx.textAlign = 'left'; ctx.font = '800 12px system-ui';
  for (const [key, t, col] of [['큰 패들', S.wide, '#4dd6ff'], ['슬로', S.slow, '#9b7bff'], ['레이저', S.laser, '#ff6b81'], ['파이어볼', S.fire, '#ff9f43']]) {
    if (t <= 0) continue;
    ctx.fillStyle = 'rgba(0,0,0,.55)'; ctx.beginPath(); ctx.roundRect(ix, api.h - 28, 78, 20, 10); ctx.fill();
    ctx.fillStyle = col; ctx.beginPath(); ctx.roundRect(ix, api.h - 28, 78 * clamp(t / 14, 0.05, 1), 20, 10); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.fillText(key, ix + 8, api.h - 14); ix += 86;
  }
  if (S.combo >= 4) { ctx.textAlign = 'center'; ctx.font = `900 ${18 + Math.min(10, S.combo / 3)}px system-ui`; ctx.fillStyle = '#ffd84a'; ctx.globalAlpha = clamp(S.comboT, 0, 1); ctx.fillText(`${S.combo} COMBO`, api.w / 2, api.h * 0.62); ctx.globalAlpha = 1; }
  if (S.banner) { ctx.textAlign = 'center'; ctx.font = '900 44px system-ui'; ctx.lineWidth = 7; ctx.strokeStyle = 'rgba(0,0,0,.6)'; ctx.fillStyle = '#fff'; ctx.globalAlpha = clamp(S.banner.life, 0, 1); ctx.strokeText(S.banner.t, api.w / 2, api.h * 0.55); ctx.fillText(S.banner.t, api.w / 2, api.h * 0.55); ctx.globalAlpha = 1; }
  if (S.balls.some((b) => b.stuck) && api.state === 'play') {
    ctx.fillStyle = 'rgba(255,255,255,.9)'; ctx.font = '800 16px system-ui'; ctx.textAlign = 'center';
    ctx.fillText(document.documentElement.dataset.input === 'touch' ? '화면을 눌러 발사!' : '스페이스 / 클릭으로 발사!', api.w / 2, api.h / 2 + 110);
  }
}

runArcade({
  slug: 'neon-breaker', musicRoot: 130.8,
  title: '네온 브레이커',
  tag: '아케이드',
  accent: '#4dd6ff',
  desc: '벽돌을 부술수록 공이 빨라진다! 패들 끝으로 아슬아슬하게 살리면 CLUTCH 보너스. 콤보를 이어 네온 벽돌을 부수세요! 폭탄 벽돌 연쇄, 레이저·파이어볼·멀티볼 아이템과 끝없는 레벨.',
  howKb: '←→ / AD / 마우스: 패들 이동 · 스페이스 / 클릭: 발사 · P: 일시정지',
  howTouch: '화면을 누른 채 좌우로 드래그해서 패들 이동 · 탭해서 발사',
  reset, update, draw, resize: (api) => { if (S) { dims(api); S.py = api.h - 76; } },
  hud: () => `레벨 ${S.level} · ${'♥'.repeat(S.lives)}`,
  onKey(k) { if (k === ' ' || k === 'enter') launch(); },
  onPointer(type) { if (type === 'down') launch(); },
});
