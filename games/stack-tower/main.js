/**
 * 스택 타워 v2 — 한 번 탭으로 블록을 쌓는 타이밍 게임
 * 완벽하게 맞추면(PERFECT) 연속 보너스와 함께 블록이 다시 넓어진다. 높이마다 배경이 노을 → 구름 → 우주로 바뀐다.
 */
import { runArcade, rand, clamp } from '../../shared/arcade.js';
import { createRunTracker } from '../../shared/rift-token.js';

const RUN = createRunTracker('stack-50');   // 리프트 토큰: 50층 (판정은 서버)

const H = 30;
let S, A;
const yOf = (i) => -i * H;

function reset(api) {
  A = api;
  const w0 = Math.min(250, api.w * 0.58);
  S = {
    stack: [{ x: api.w / 2 - w0 / 2, w: w0, hue: 195 }], cur: null, cut: [], floats: [], cam: 0, camT: 0, perfect: 0, flash: 0, w0, dir: 1, speed: 200, t: 0,
    clouds: Array.from({ length: 14 }, () => ({ x: Math.random(), h: rand(25, 130), s: rand(0.6, 1.6) })),
    stars: Array.from({ length: 90 }, () => ({ x: Math.random(), y: Math.random(), z: rand(0.3, 1) })),
    pulse: null, bannerT: null, over: false,
  };
  nextBlock(api);
}
function nextBlock(api) {
  const top = S.stack[S.stack.length - 1], n = S.stack.length;
  S.dir = n % 2 ? 1 : -1;
  S.cur = { x: S.dir > 0 ? -top.w * 0.2 : api.w - top.w * 0.8, w: top.w, hue: (top.hue + 9) % 360 };
  S.speed = Math.min(700, 210 + n * 10) * (S.perfect >= 5 ? 1.12 : 1);
}

function drop(api) {
  if (!S.cur || api.state !== 'play') return;
  A = api;
  const top = S.stack[S.stack.length - 1], c = S.cur, n = S.stack.length;
  const left = Math.max(top.x, c.x), right = Math.min(top.x + top.w, c.x + c.w), overlap = right - left;
  const baseY = api.h - 110;
  if (overlap <= 0) {
    S.cut.push({ x: c.x, y: yOf(n), w: c.w, vy: 0, vx: S.dir * 40, rot: 0, vr: S.dir * 1.4, hue: c.hue, life: 1.4 });
    S.cur = null; S.over = true; api.impact('#ff2d55', 1.4); api.sfx.play('hurt');
    api.gameOver(`${n - 1}층까지 쌓았어요!`); return;
  }
  const sy = baseY + S.cam + yOf(n) - H / 2;
  if (Math.abs(c.x - top.x) <= 4) {
    S.perfect++; S.flash = 0.3;
    const grow = S.perfect >= 3 ? Math.min(10, S.w0 - top.w) : 0;
    S.stack.push({ x: top.x - grow / 2, w: top.w + grow, hue: c.hue });
    api.addScore((3 + Math.min(S.perfect, 10) * 2) * (S.perfect >= 5 ? 2 : 1));
    api.hitStop(0.05); api.fx.punch(0.02 + Math.min(0.04, S.perfect * 0.004)); api.fx.shake(2 + Math.min(8, S.perfect));
    if (S.perfect === 5) { api.fx.banner('🔥 FEVER!', '#ff9f43', '점수 2배 · 더 빨라짐'); api.fx.flash('#ff9f43', 0.4); api.sfx.play('levelup'); }
    else if (S.perfect === 10 || S.perfect === 15 || S.perfect === 20) { api.fx.banner(`PERFECT x${S.perfect}`, '#ffe66d', '신의 타이밍!'); api.fx.flash('#ffe66d', 0.35); api.sfx.play('fanfare'); }
    api.sfx.play('perfect', S.perfect); api.vibrate(12);
    api.fx.ring(top.x + top.w / 2, sy, { r: top.w * 0.8, color: '#fff', width: 5 });
    api.fx.burst(top.x + top.w / 2, sy, { n: 16, color: ['#fff', '#ffe66d'], speed: 200, g: 240, size: 4, spread: Math.PI, angle: -Math.PI / 2 });
    api.fx.text(api.w / 2, api.h * 0.3, S.perfect >= 2 ? `PERFECT x${S.perfect}` : 'PERFECT!', { color: '#ffe66d', size: 30 });
    S.pulse = { t: 0, x: top.x - grow / 2, w: top.w + grow, y: yOf(n) };
  } else {
    if (S.perfect >= 5) { api.fx.text(api.w / 2, api.h * 0.32, 'FEVER 종료', { color: '#9fb4ff', size: 22 }); api.slowmo(0.5, 0.2); }
    S.perfect = 0;
    const cutX = c.x < top.x ? c.x : top.x + top.w, cutW = c.x < top.x ? top.x - c.x : c.x + c.w - (top.x + top.w);
    S.cut.push({ x: cutX, y: yOf(n), w: cutW, vy: 0, vx: (c.x < top.x ? -1 : 1) * 60, rot: 0, vr: (c.x < top.x ? -1 : 1) * 1.8, hue: c.hue, life: 1.4 });
    S.stack.push({ x: left, w: overlap, hue: c.hue });
    api.addScore(1 + Math.floor(n / 12));
    api.sfx.play('step', n); api.fx.shake(3); api.hitStop(0.03);
    if (overlap < S.w0 * 0.2) api.fx.text(api.w / 2, api.h * 0.3, '위험! 블록이 좁아요', { color: '#ff6b81', size: 22 });
    api.fx.burst(left + overlap / 2, sy, { n: 6, color: `hsl(${c.hue} 80% 70%)`, speed: 110, g: 300, size: 3, spread: Math.PI, angle: -Math.PI / 2 });
  }
  const floors = S.stack.length - 1;
  RUN.report(floors);
  if (floors % 10 === 0) {
    api.fx.banner(`${floors}층 돌파!`, '#ffe66d', `+${floors}점`); api.fx.flash('#fff', 0.35); api.slowmo(0.45, 0.35); api.sfx.play('fanfare'); api.addScore(floors);
    api.fx.burst(api.w / 2, api.h * 0.35, { n: 70, color: ['#ffe66d', '#ff7ad9', '#6dff8b', '#4dd6ff'], speed: 340, g: 260, size: 5, life: 1.3 });
  }
  S.camT = Math.max(0, (S.stack.length - 6) * H);
  nextBlock(api);
}

function update(dt, api) {
  A = api; S.t += dt;
  { const tw = S.stack[S.stack.length - 1].w; api.danger = tw < S.w0 * 0.22 ? 0.6 : tw < S.w0 * 0.35 ? 0.3 : 0;
    api.intensity = clamp((S.stack.length - 1) / 45 + S.perfect / 12, 0, 1); api.rush = S.perfect >= 5 ? clamp(0.4 + (S.perfect - 5) * 0.1, 0, 1) : 0; }
  const c = S.cur;
  if (c) {
    const spd = S.speed * (S.stack.length > 25 ? 1 + Math.sin(S.t * 1.7) * 0.18 : 1);
    c.x += S.dir * spd * dt;
    if (c.x + c.w > api.w + 40) { c.x = api.w + 40 - c.w; S.dir = -1; }
    if (c.x < -40) { c.x = -40; S.dir = 1; }
  }
  S.cam += (S.camT - S.cam) * Math.min(1, dt * 5);
  S.flash = Math.max(0, S.flash - dt);
  for (const p of S.cut) { p.vy += 1100 * dt; p.y += p.vy * dt; p.x += p.vx * dt; p.rot += p.vr * dt; p.life -= dt; }
  S.cut = S.cut.filter((p) => p.life > 0);
  if (S.pulse) { S.pulse.t += dt; if (S.pulse.t > 0.4) S.pulse = null; }
  if (S.bannerT) { S.bannerT.life -= dt; if (S.bannerT.life <= 0) S.bannerT = null; }
}

function skyColors(h) {
  // 높이(층)에 따라 노을 → 낮 하늘 → 성층권 → 우주
  const stops = [[0, [255, 150, 110], [90, 60, 150]], [18, [120, 190, 255], [60, 120, 220]], [45, [40, 60, 150], [10, 20, 70]], [80, [10, 8, 40], [2, 2, 18]]];
  let i = 0; while (i < stops.length - 2 && h > stops[i + 1][0]) i++;
  const a = stops[i], b = stops[i + 1], k = clamp((h - a[0]) / (b[0] - a[0]), 0, 1);
  const mix = (x, y) => x.map((v, j) => Math.round(v + (y[j] - v) * k));
  return [`rgb(${mix(a[1], b[1])})`, `rgb(${mix(a[2], b[2])})`];
}

function block(ctx, x, y, w, hue, glow) {
  const g = ctx.createLinearGradient(0, y - H, 0, y);
  g.addColorStop(0, `hsl(${hue} 80% 68%)`); g.addColorStop(1, `hsl(${hue} 75% 48%)`);
  if (glow) { ctx.shadowColor = `hsl(${hue} 90% 70%)`; ctx.shadowBlur = 18; }
  ctx.fillStyle = g; ctx.fillRect(x, y - H + 2, w, H - 2); ctx.shadowBlur = 0;
  ctx.fillStyle = `hsl(${hue} 90% 82%)`; ctx.fillRect(x, y - H + 2, w, 4);
  ctx.fillStyle = 'rgba(0,0,0,.18)'; ctx.fillRect(x + w - 7, y - H + 6, 7, H - 6);
  ctx.fillStyle = 'rgba(255,255,255,.16)'; for (let wx = x + 12; wx < x + w - 14; wx += 22) ctx.fillRect(wx, y - H + 11, 10, 8);
}

function draw(ctx, api) {
  A = api;
  const floors = S.stack.length - 1;
  const [c1, c2] = skyColors(floors);
  const g = ctx.createLinearGradient(0, 0, 0, api.h); g.addColorStop(0, c1); g.addColorStop(1, c2); ctx.fillStyle = g; ctx.fillRect(0, 0, api.w, api.h);
  const baseY = api.h - 110 + S.cam, camFloor = S.cam / H;
  // 별 (높이 40층부터)
  const starA = clamp((floors - 30) / 30, 0, 1);
  if (starA > 0) for (const s of S.stars) { ctx.fillStyle = `rgba(255,255,255,${starA * (0.3 + s.z * 0.6)})`; ctx.fillRect(s.x * api.w, (s.y * api.h + camFloor * 5 * s.z) % api.h, s.z * 2.2, s.z * 2.2); }
  // 구름 (패럴랙스)
  const cloudA = clamp(1 - (floors - 40) / 25, 0, 1);
  if (cloudA > 0) for (const c of S.clouds) {
    const y = baseY - c.h * H * 0.5 - (c.h * 8) + camFloor * 0 ; const yy = ((y - S.cam * 0.4) % (api.h + 200) + (api.h + 200)) % (api.h + 200) - 100;
    ctx.fillStyle = `rgba(255,255,255,${0.5 * cloudA})`; const cx = c.x * api.w + Math.sin(S.t * 0.1 * c.s + c.h) * 20;
    ctx.beginPath(); ctx.ellipse(cx, yy, 54 * c.s, 16 * c.s, 0, 0, 7); ctx.ellipse(cx + 28 * c.s, yy + 4, 38 * c.s, 13 * c.s, 0, 0, 7); ctx.ellipse(cx - 30 * c.s, yy + 5, 34 * c.s, 12 * c.s, 0, 0, 7); ctx.fill();
  }
  if (floors > 60) { ctx.fillStyle = 'rgba(180,140,255,.5)'; ctx.beginPath(); ctx.arc(api.w * 0.8, 130 + (S.cam * 0.05) % 40, 38, 0, 7); ctx.fill(); ctx.fillStyle = 'rgba(255,255,255,.08)'; ctx.beginPath(); ctx.ellipse(api.w * 0.8, 130 + (S.cam * 0.05) % 40, 60, 10, -0.4, 0, 7); ctx.fill(); }
  // 지면
  if (S.cam < 260) { ctx.fillStyle = '#17142a'; ctx.fillRect(0, baseY, api.w, api.h); ctx.fillStyle = '#3b2f66'; ctx.fillRect(0, baseY, api.w, 5); }
  // 가이드(맨 위 블록 가장자리)
  const top = S.stack[S.stack.length - 1];
  if (S.cur) { ctx.fillStyle = 'rgba(255,255,255,.07)'; ctx.fillRect(top.x, 0, top.w, api.h); ctx.fillStyle = 'rgba(255,255,255,.28)'; ctx.fillRect(top.x - 1, baseY + yOf(S.stack.length) - 2, 2, 60); ctx.fillRect(top.x + top.w - 1, baseY + yOf(S.stack.length) - 2, 2, 60); }
  S.stack.forEach((b, i) => { const y = baseY + yOf(i); if (y > -H && y < api.h + H) block(ctx, b.x, y, b.w, b.hue, i === S.stack.length - 1 && S.perfect >= 2); });
  if (S.pulse) { const k = S.pulse.t / 0.4; ctx.globalAlpha = 1 - k; ctx.strokeStyle = '#fff'; ctx.lineWidth = 3; ctx.strokeRect(S.pulse.x - k * 10, baseY + S.pulse.y - H + 2 - k * 6, S.pulse.w + k * 20, H - 2 + k * 12); ctx.globalAlpha = 1; }
  if (S.cur) block(ctx, S.cur.x, baseY + yOf(S.stack.length), S.cur.w, S.cur.hue, false);
  for (const p of S.cut) { ctx.save(); ctx.translate(p.x + p.w / 2, baseY + p.y - H / 2); ctx.rotate(p.rot); ctx.globalAlpha = clamp(p.life, 0, 1); block(ctx, -p.w / 2, H / 2, p.w, p.hue, false); ctx.restore(); }
  ctx.globalAlpha = 1;
  if (S.flash > 0) { ctx.fillStyle = `rgba(255,255,255,${S.flash * 0.35})`; ctx.fillRect(0, 0, api.w, api.h); }
  ctx.textAlign = 'center';
  if (S.bannerT) { ctx.font = '900 44px system-ui'; ctx.lineWidth = 7; ctx.strokeStyle = 'rgba(0,0,0,.55)'; ctx.fillStyle = '#ffe66d'; ctx.globalAlpha = clamp(S.bannerT.life, 0, 1); ctx.strokeText(S.bannerT.t, api.w / 2, api.h * 0.22); ctx.fillText(S.bannerT.t, api.w / 2, api.h * 0.22); ctx.globalAlpha = 1; }
  if (api.state === 'play' && floors < 3) { ctx.fillStyle = 'rgba(255,255,255,.92)'; ctx.font = '800 17px system-ui'; ctx.fillText(document.documentElement.dataset.input === 'touch' ? '화면을 눌러 블록을 내려놓기' : '스페이스 / 클릭으로 블록 내려놓기', api.w / 2, api.h * 0.4); }
}

runArcade({
  onStart: () => RUN.begin(),
  slug: 'stack-tower', musicRoot: 123.5,
  title: '스택 타워',
  tag: '타이밍',
  accent: '#ffd84a',
  desc: '점점 빨라지는 블록! PERFECT 5연속이면 FEVER — 점수 2배! 움직이는 블록을 딱 맞춰 쌓아 노을 하늘에서 우주까지! 완벽하게 맞추면 연속 보너스와 함께 블록이 다시 커져요.',
  howKb: '스페이스 / 클릭 / ↓: 블록 내려놓기 · P: 일시정지',
  howTouch: '화면을 탭해서 블록 내려놓기',
  reset, update, draw,
  hud: () => `${S.stack.length - 1}층${S.perfect >= 2 ? ` · 완벽 x${S.perfect}` : ''}`,
  onKey(k, api) { if (k === ' ' || k === 'enter' || k === 'arrowdown') drop(api); },
  onPointer(type, x, y, api) { if (type === 'down') drop(api); },
});
