/**
 * 스택 타워 — 한 번 탭으로 블록을 쌓는 타이밍 게임
 * 움직이는 블록을 정확히 맞춰 쌓을수록 점수가 커진다. 어긋난 부분은 잘려 나가 블록이 점점 좁아진다.
 * 완벽하게(오차 3px 이내) 연속으로 맞추면 블록이 다시 넓어진다.
 */
import { runArcade, rand, clamp } from '../../shared/arcade.js';

let S;
const H = 28;

function reset(api) {
  const w0 = Math.min(220, api.w * 0.55);
  S = { stack: [{ x: api.w / 2 - w0 / 2, w: w0, hue: 200 }], cur: null, speed: 190, dir: 1, cut: [], cam: 0, camTarget: 0, perfect: 0, flash: 0, floating: [], w0 };
  nextBlock(api);
}
function nextBlock(api) {
  const top = S.stack[S.stack.length - 1];
  S.dir = S.stack.length % 2 ? 1 : -1;
  S.cur = { x: S.dir > 0 ? 0 : api.w - top.w, w: top.w, hue: (top.hue + 11) % 360 };
  S.speed = Math.min(520, 190 + S.stack.length * 7);
}

function drop(api) {
  if (!S.cur || api.state !== 'play') return;
  const top = S.stack[S.stack.length - 1], c = S.cur;
  const left = Math.max(top.x, c.x), right = Math.min(top.x + top.w, c.x + c.w);
  const overlap = right - left;
  if (overlap <= 0) {
    S.cut.push({ x: c.x, y: yOf(S.stack.length), w: c.w, vy: 0, hue: c.hue });
    S.cur = null; api.gameOver('타워가 무너졌어요!'); return;
  }
  if (Math.abs(c.x - top.x) <= 3) {
    S.perfect++; S.flash = 0.35;
    const grow = Math.min(S.perfect >= 3 ? 10 : 0, S.w0 - top.w);
    S.stack.push({ x: top.x - grow / 2, w: top.w + grow, hue: c.hue });
    api.addScore(5 + S.perfect * 2);
    S.floating.push({ t: S.perfect >= 3 ? `PERFECT x${S.perfect}` : 'PERFECT', life: 0.9 });
  } else {
    S.perfect = 0;
    if (c.x < top.x) S.cut.push({ x: c.x, y: yOf(S.stack.length), w: top.x - c.x, vy: 0, hue: c.hue });
    else S.cut.push({ x: top.x + top.w, y: yOf(S.stack.length), w: c.x + c.w - (top.x + top.w), vy: 0, hue: c.hue });
    S.stack.push({ x: left, w: overlap, hue: c.hue });
    api.addScore(1 + Math.floor(S.stack.length / 10));
  }
  S.camTarget = Math.max(0, (S.stack.length - 7) * H);
  nextBlock(api);
}
const baseY = (api) => api.h - 90;
let curApi;
function yOf(i) { return -i * H; } // 위로 쌓이는 월드 좌표 (바닥 기준 음수)

function update(dt, api) {
  curApi = api;
  const c = S.cur;
  if (c) {
    c.x += S.dir * S.speed * dt;
    if (c.x + c.w > api.w + 30) { c.x = api.w + 30 - c.w; S.dir = -1; }
    if (c.x < -30) { c.x = -30; S.dir = 1; }
  }
  S.cam += (S.camTarget - S.cam) * Math.min(1, dt * 5);
  S.flash = Math.max(0, S.flash - dt);
  for (const p of S.cut) { p.vy += 900 * dt; p.y += p.vy * dt; }
  S.cut = S.cut.filter((p) => p.y < 600);
  for (const f of S.floating) f.life -= dt;
  S.floating = S.floating.filter((f) => f.life > 0);
}

function draw(ctx, api) {
  const g = ctx.createLinearGradient(0, 0, 0, api.h);
  const h = (S.stack.length * 4) % 360;
  g.addColorStop(0, `hsl(${(h + 230) % 360} 50% 18%)`); g.addColorStop(1, `hsl(${(h + 280) % 360} 55% 32%)`);
  ctx.fillStyle = g; ctx.fillRect(0, 0, api.w, api.h);
  const by = baseY(api) + S.cam;
  const blk = (x, y, w, hue) => {
    ctx.fillStyle = `hsl(${hue} 75% 58%)`; ctx.fillRect(x, y - H + 2, w, H - 2);
    ctx.fillStyle = `hsl(${hue} 75% 70%)`; ctx.fillRect(x, y - H + 2, w, 5);
  };
  S.stack.forEach((b, i) => blk(b.x, by + yOf(i), b.w, b.hue));
  if (S.cur) blk(S.cur.x, by + yOf(S.stack.length), S.cur.w, S.cur.hue);
  for (const p of S.cut) { ctx.globalAlpha = 0.85; blk(p.x, by + p.y, p.w, p.hue); }
  ctx.globalAlpha = 1;
  if (S.flash > 0) { ctx.fillStyle = `rgba(255,255,255,${S.flash * 0.5})`; ctx.fillRect(0, 0, api.w, api.h); }
  ctx.textAlign = 'center';
  for (const f of S.floating) { ctx.globalAlpha = clamp(f.life * 2, 0, 1); ctx.fillStyle = '#ffe66d'; ctx.font = '900 30px system-ui'; ctx.fillText(f.t, api.w / 2, api.h * 0.3 - (0.9 - f.life) * 40); }
  ctx.globalAlpha = 1;
  if (api.state === 'play' && S.stack.length < 3) {
    ctx.fillStyle = 'rgba(255,255,255,.85)'; ctx.font = '800 17px system-ui';
    ctx.fillText(document.documentElement.dataset.input === 'touch' ? '화면을 눌러 블록을 내려놓기' : '스페이스 / 클릭으로 블록 내려놓기', api.w / 2, api.h * 0.22);
  }
}

runArcade({
  slug: 'stack-tower',
  title: '스택 타워',
  tag: '타이밍',
  accent: '#ffd84a',
  desc: '움직이는 블록을 딱 맞춰 쌓아 하늘 높이 올라가세요. 완벽하게 맞추면 블록이 다시 커져요.',
  howKb: '스페이스 / 클릭 / ↓: 블록 내려놓기 · P: 일시정지',
  howTouch: '화면을 탭해서 블록 내려놓기',
  reset, update, draw,
  hud: () => `${S.stack.length - 1}층`,
  onKey(k, api) { if (k === ' ' || k === 'enter' || k === 'arrowdown') drop(api); },
  onPointer(type, x, y, api) { if (type === 'down') drop(api); },
});
