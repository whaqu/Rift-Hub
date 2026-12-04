/**
 * 구름 점프 — 끝없이 위로 뛰어오르는 고양이
 * 구름을 밟으면 자동으로 점프. 좌우로만 조종. 움직이는 구름, 한 번 밟으면 사라지는 구름, 스프링 구름이 나온다.
 */
import { runArcade, rand, clamp } from '../../shared/arcade.js';

let S;
const GRAV = 1500, JUMP = 760, SPRING = 1150;

function makePlatform(y, api) {
  const h = Math.max(0, (api.h - 120 - S.maxY) / 100); // 높이에 따른 난이도
  const roll = Math.random();
  let type = 'n';
  if (h > 12 && roll < 0.2) type = 'move';
  else if (h > 25 && roll < 0.35) type = 'break';
  else if (roll > 0.94) type = 'spring';
  const w = Math.max(54, 90 - h * 0.35);
  return { x: rand(10, api.w - w - 10), y, w, type, dir: Math.random() < 0.5 ? 1 : -1, gone: false, bounce: 0 };
}

function reset(api) {
  S = { p: { x: api.w / 2, y: api.h - 120, vx: 0, vy: -JUMP, face: 1 }, plats: [], camY: 0, maxY: api.h - 120, stars: [] };
  S.plats.push({ x: api.w / 2 - 50, y: api.h - 60, w: 100, type: 'n', dir: 1, gone: false, bounce: 0 });
  let y = api.h - 60;
  while (y > -api.h) { y -= rand(55, 92); S.plats.push(makePlatform(y, api)); }
  S.stars = Array.from({ length: 40 }, () => ({ x: rand(0, api.w), y: rand(0, api.h), s: rand(0.5, 2) }));
}

function update(dt, api) {
  const p = S.p, k = api.keys;
  let dir = 0;
  if (k.has('arrowleft') || k.has('a')) dir -= 1;
  if (k.has('arrowright') || k.has('d')) dir += 1;
  if (api.pointer.down) dir = api.pointer.x < api.w / 2 ? -1 : 1;
  p.vx += (dir * 330 - p.vx) * Math.min(1, dt * 10);
  if (dir) p.face = dir;
  p.x += p.vx * dt;
  if (p.x < -12) p.x = api.w + 12; if (p.x > api.w + 12) p.x = -12;
  const prevY = p.y;
  p.vy += GRAV * dt; p.y += p.vy * dt;

  if (p.vy > 0) {
    for (const pl of S.plats) {
      if (pl.gone) continue;
      if (prevY + 14 <= pl.y && p.y + 14 >= pl.y && p.x > pl.x - 8 && p.x < pl.x + pl.w + 8) {
        if (pl.type === 'break') { pl.gone = true; p.vy = -JUMP; }
        else { p.vy = pl.type === 'spring' ? -SPRING : -JUMP; pl.bounce = 0.3; }
        break;
      }
    }
  }
  for (const pl of S.plats) {
    if (pl.type === 'move') { pl.x += pl.dir * 70 * dt; if (pl.x < 4 || pl.x + pl.w > api.w - 4) pl.dir *= -1; }
    pl.bounce = Math.max(0, pl.bounce - dt);
  }
  if (p.y < S.maxY) { S.maxY = p.y; }
  // 카메라: 플레이어가 화면 40% 위로 가면 따라감
  const target = p.y - api.h * 0.4;
  if (target < S.camY) S.camY = target;
  api.setScore(Math.max(api.score, Math.floor((api.h - 120 - S.maxY) / 10)));
  // 위쪽에 구름 생성, 아래쪽 정리
  let topY = Math.min(...S.plats.map((x) => x.y));
  while (topY > S.camY - 200) { topY -= rand(55, 55 + Math.min(60, 35 + Math.max(0, api.h - 120 - S.maxY) / 150)); S.plats.push(makePlatform(topY, api)); }
  S.plats = S.plats.filter((x) => x.y < S.camY + api.h + 80 && !x.gone);
  if (p.y > S.camY + api.h + 40) api.gameOver('아래로 떨어졌어요!');
}

function draw(ctx, api) {
  const h = clamp(api.score / 800, 0, 1);
  const g = ctx.createLinearGradient(0, 0, 0, api.h);
  g.addColorStop(0, `rgb(${Math.round(120 - 100 * h)},${Math.round(190 - 150 * h)},${Math.round(255 - 130 * h)})`);
  g.addColorStop(1, `rgb(${Math.round(210 - 150 * h)},${Math.round(235 - 190 * h)},255)`);
  ctx.fillStyle = g; ctx.fillRect(0, 0, api.w, api.h);
  if (h > 0.2) { ctx.fillStyle = `rgba(255,255,255,${(h - 0.2) * 0.9})`; for (const s of S.stars) ctx.fillRect(s.x, (s.y + S.camY * 0.05) % api.h, s.s, s.s); }
  const cy = -S.camY;
  for (const pl of S.plats) {
    const y = pl.y + cy;
    if (y < -30 || y > api.h + 30) continue;
    const sq = pl.bounce > 0 ? 1 - Math.sin((pl.bounce / 0.3) * Math.PI) * 0.35 : 1;
    ctx.fillStyle = pl.type === 'break' ? '#c9a27e' : pl.type === 'move' ? '#ffd0f0' : pl.type === 'spring' ? '#b8f5c0' : '#fff';
    ctx.beginPath(); ctx.roundRect(pl.x, y - 4, pl.w, 14 * sq, 8); ctx.fill();
    ctx.fillStyle = 'rgba(0,0,0,.08)'; ctx.fillRect(pl.x + 6, y + 6, pl.w - 12, 3);
    if (pl.type === 'spring') { ctx.fillStyle = '#ff5d73'; ctx.fillRect(pl.x + pl.w / 2 - 8, y - 12, 16, 8); }
    if (pl.type === 'break') { ctx.strokeStyle = '#8a6a4a'; ctx.beginPath(); ctx.moveTo(pl.x + pl.w * 0.4, y - 4); ctx.lineTo(pl.x + pl.w * 0.5, y + 9); ctx.stroke(); }
  }
  // 고양이
  const p = S.p, x = p.x, y = p.y + cy;
  ctx.save(); ctx.translate(x, y); ctx.scale(p.face, 1);
  const stretch = clamp(1 + p.vy / 3500, 0.85, 1.2);
  ctx.scale(1 / stretch, stretch);
  ctx.fillStyle = '#ffb347'; ctx.beginPath(); ctx.ellipse(0, -2, 15, 14, 0, 0, 7); ctx.fill();
  ctx.beginPath(); ctx.moveTo(-12, -12); ctx.lineTo(-8, -26); ctx.lineTo(-2, -15); ctx.moveTo(12, -12); ctx.lineTo(8, -26); ctx.lineTo(2, -15); ctx.fill();
  ctx.fillStyle = '#222'; ctx.beginPath(); ctx.arc(-5, -5, 2.4, 0, 7); ctx.arc(6, -5, 2.4, 0, 7); ctx.fill();
  ctx.fillStyle = '#ff7a8a'; ctx.beginPath(); ctx.arc(0, 0, 2, 0, 7); ctx.fill();
  ctx.strokeStyle = '#ffb347'; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(-13, 6); ctx.quadraticCurveTo(-26, 4, -22, -8); ctx.stroke();
  ctx.restore();
  if (api.state === 'play' && api.score < 3) {
    ctx.fillStyle = 'rgba(0,0,0,.55)'; ctx.font = '800 16px system-ui'; ctx.textAlign = 'center';
    ctx.fillText(document.documentElement.dataset.input === 'touch' ? '화면 왼쪽/오른쪽을 누른 채로 이동' : '← → / A D 로 좌우 이동', api.w / 2, api.h * 0.3);
  }
}

runArcade({
  slug: 'cloud-hop',
  title: '구름 점프',
  tag: '캐주얼',
  accent: '#ffb347',
  desc: '구름을 밟고 끝없이 하늘 위로! 움직이는 구름, 부서지는 구름, 스프링 구름을 조심하세요.',
  howKb: '← → / A D: 좌우 이동 · P: 일시정지',
  howTouch: '화면의 왼쪽 / 오른쪽을 누르고 있으면 그쪽으로 이동',
  reset, update, draw,
});
