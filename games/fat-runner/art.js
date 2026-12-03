/**
 * 먹자골목 런 — 캔버스로 그리는 텍스처 (간판 / 상점 / 창문 / 트럭 / 현수막 / 아이콘을 한 장의 아틀라스에 모음)
 * 한 장으로 묶으면 건물/소품을 합쳐 그릴 수 있어서 드로우콜이 크게 줄어듭니다 (저사양 대응).
 */
import * as THREE from 'three';

const FONT = '"Noto Sans KR","Malgun Gothic","Apple SD Gothic Neo","NanumGothic",system-ui,sans-serif';

export const AW = 2048;
export const AH = 2048;

/** 간판 이름 / 네온 색 (가로 15 + 세로 15) */
export const SIGNS = [
  ['치킨', '#ff5a3c'], ['떡볶이', '#ff4f8b'], ['순대국', '#ffb02e'], ['라멘', '#41d3ff'], ['피자', '#ff7a1a'],
  ['삼겹살', '#ff3b3b'], ['족발', '#c78bff'], ['호떡', '#ffd23a'], ['분식', '#3bff9c'], ['햄버거', '#ffb02e'],
  ['곱창', '#ff6a6a'], ['냉면', '#59b8ff'], ['막걸리', '#f5f5f5'], ['BBQ', '#ff4d4d'], ['24H', '#4dffd2'],
];

/** 트럭 옆면 디자인 (본체 색은 models.js 의 트럭 색과 같아야 함) */
export const TRUCK_ART = [
  { body: '#ffc83a', dark: '#d9a21c', text: '치킨', accent: '#e53935' },
  { body: '#ef5350', dark: '#c0392b', text: '햄버거', accent: '#ffe082' },
  { body: '#4aa3f0', dark: '#2f7dc4', text: '분식', accent: '#fff3a0' },
  { body: '#5fc46a', dark: '#3d9a49', text: '핫도그', accent: '#ff8a65' },
];

export const BANNERS = [
  { text: '세일!', a: '#e53935', b: '#ffd23a', fg: '#fff' },
  { text: '오늘의 특가', a: '#1e88e5', b: '#ffffff', fg: '#fff' },
  { text: '공사중', a: '#ffd23a', b: '#222', fg: '#111', hazard: true },
  { text: '맛집 OPEN', a: '#43a047', b: '#ffe082', fg: '#fff' },
];

const REG = {
  hsign: { x: 0, y: 0, w: 384, h: 128, cols: 5 },
  vsign: { x: 0, y: 384, w: 128, h: 384, cols: 15 },
  shop: { x: 0, y: 768, w: 256, h: 128, cols: 8 },
  awn: { x: 0, y: 896, w: 128, h: 64, cols: 16 },
  win: { x: 0, y: 960, w: 256, h: 320, cols: 8 },
  truck: { x: 0, y: 1280, w: 512, h: 256, cols: 4 },
  banner: { x: 0, y: 1536, w: 512, h: 128, cols: 4 },
  icon: { x: 0, y: 1664, w: 256, h: 256, cols: 8 },
  arch: { x: 0, y: 1920, w: 1024, h: 128, cols: 2 },
};

/** 아틀라스 안의 영역 → [u0, v0, u1, v1] (가장자리 번짐 방지로 살짝 안쪽) */
export function atlasRect(name, i = 0) {
  const r = REG[name];
  const cx = i % r.cols;
  const cy = Math.floor(i / r.cols);
  const px = r.x + cx * r.w;
  const py = r.y + cy * r.h;
  const e = 1.5;
  return [(px + e) / AW, 1 - (py + r.h - e) / AH, (px + r.w - e) / AW, 1 - (py + e) / AH];
}

export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function cv(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return [c, c.getContext('2d')];
}

function rr(g, x, y, w, h, r) {
  g.beginPath();
  if (g.roundRect) g.roundRect(x, y, w, h, r); else g.rect(x, y, w, h);
}

function neonText(g, text, cx, cy, size, col) {
  g.font = `900 ${size}px ${FONT}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineJoin = 'round';
  g.shadowColor = col;
  g.shadowBlur = 20;
  g.fillStyle = col;
  g.fillText(text, cx, cy);
  g.shadowBlur = 8;
  g.fillStyle = '#fff';
  g.fillText(text, cx, cy);
  g.shadowBlur = 0;
}

function drawHSign(g, x, y, w, h, text, col) {
  g.save(); g.translate(x, y);
  g.fillStyle = '#150c1d'; g.fillRect(0, 0, w, h);
  g.lineWidth = 7; g.strokeStyle = col; g.shadowColor = col; g.shadowBlur = 14;
  rr(g, 9, 9, w - 18, h - 18, 20); g.stroke();
  g.shadowBlur = 0;
  const fs = Math.min(h * 0.6, (w - 80) / text.length);
  neonText(g, text, w / 2, h / 2 + 3, fs, col);
  g.restore();
}

function drawVSign(g, x, y, w, h, text, col) {
  g.save(); g.translate(x, y);
  g.fillStyle = '#150c1d'; g.fillRect(0, 0, w, h);
  g.lineWidth = 7; g.strokeStyle = col; g.shadowColor = col; g.shadowBlur = 14;
  rr(g, 9, 9, w - 18, h - 18, 20); g.stroke();
  g.shadowBlur = 0;
  const chars = [...text];
  const fs = Math.min(w * 0.62, (h - 70) / chars.length);
  chars.forEach((ch, i) => neonText(g, ch, w / 2, 40 + fs * (i + 0.5) + (h - 70 - fs * chars.length) / 2, fs, col));
  g.restore();
}

function drawShop(g, x, y, w, h, r) {
  g.save(); g.translate(x, y);
  const grad = g.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, '#ffe3a8'); grad.addColorStop(1, '#ff9e4f');
  g.fillStyle = grad; g.fillRect(0, 0, w, h);
  // 선반 / 메뉴판 / 접시 / 걸린 음식 실루엣
  g.fillStyle = 'rgba(110,50,20,.55)';
  for (let i = 0; i < 4; i++) { rr(g, 10 + r() * (w - 60), 8 + r() * 30, 30 + r() * 30, 20 + r() * 20, 4); g.fill(); }
  g.fillStyle = 'rgba(255,248,214,.9)';
  for (let i = 0; i < 6; i++) { g.beginPath(); g.ellipse(20 + r() * (w - 40), 70 + r() * 36, 12 + r() * 8, 5 + r() * 3, 0, 0, Math.PI * 2); g.fill(); }
  g.fillStyle = 'rgba(80,30,10,.7)';
  for (let i = 0; i < 3; i++) { g.beginPath(); g.arc(30 + r() * (w - 60), 56 + r() * 20, 10 + r() * 8, Math.PI, 0); g.fill(); }
  g.strokeStyle = 'rgba(255,255,255,.55)'; g.lineWidth = 3;
  for (let i = 0; i < 3; i++) { const sx = 30 + r() * (w - 60); g.beginPath(); g.moveTo(sx, 52); g.bezierCurveTo(sx - 8, 40, sx + 8, 30, sx, 18); g.stroke(); }
  g.fillStyle = '#d32f2f'; rr(g, w - 58, h - 34, 48, 22, 6); g.fill();
  g.fillStyle = '#fff'; g.font = `900 14px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('OPEN', w - 34, h - 23);
  g.strokeStyle = '#2a1608'; g.lineWidth = 6; g.strokeRect(0, 0, w, h);
  g.restore();
}

const AWN_PAIRS = [
  ['#e53935', '#ffffff'], ['#1e88e5', '#ffffff'], ['#43a047', '#ffffff'], ['#fb8c00', '#fff3e0'],
  ['#8e24aa', '#f3e5f5'], ['#d81b60', '#fce4ec'], ['#00897b', '#e0f2f1'], ['#fdd835', '#5d4037'],
];
function drawAwn(g, x, y, w, h, i) {
  const [a, b] = AWN_PAIRS[i % AWN_PAIRS.length];
  g.save(); g.translate(x, y);
  const n = 8, sw = w / n;
  for (let k = 0; k < n; k++) { g.fillStyle = k % 2 ? b : a; g.fillRect(k * sw, 0, sw + 1, h); }
  g.fillStyle = 'rgba(0,0,0,.18)'; g.fillRect(0, h - 10, w, 10);
  g.restore();
}

function drawWin(g, x, y, w, h, r) {
  g.save(); g.translate(x, y);
  const cols = 4, rows = 5, cw = w / cols, ch = h / rows;
  const lights = ['#ffd27a', '#ffb35c', '#fff1b8', '#9fd6ff', '#ffc2a0'];
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const px = i * cw + 9, py = j * ch + 10, pw = cw - 18, ph = ch - 22;
      g.fillStyle = '#17121f'; g.fillRect(px - 3, py - 3, pw + 6, ph + 6);
      const lit = r() < 0.62;
      g.fillStyle = lit ? lights[Math.floor(r() * lights.length)] : '#252c48';
      g.fillRect(px, py, pw, ph);
      if (lit && r() < 0.5) { g.fillStyle = 'rgba(60,30,10,.55)'; g.fillRect(px, py + ph * 0.55, pw, ph * 0.45); }
      g.fillStyle = '#17121f'; g.fillRect(px + pw / 2 - 1.5, py, 3, ph); g.fillRect(px, py + ph / 2 - 1.5, pw, 3);
      g.fillStyle = '#3a3340'; g.fillRect(px - 5, py + ph + 3, pw + 10, 5); // 창턱
    }
  }
  g.restore();
}

function drawTruck(g, x, y, w, h, a) {
  g.save(); g.translate(x, y);
  g.fillStyle = a.body; g.fillRect(0, 0, w, h);
  g.fillStyle = a.dark; g.fillRect(0, h - 46, w, 46);
  g.fillStyle = 'rgba(255,255,255,.25)'; g.fillRect(0, 10, w, 6);
  // 서빙 창
  const wx = 262, wy = 62, ww = 220, wh = 100;
  g.fillStyle = '#2a1608'; g.fillRect(wx - 8, wy - 8, ww + 16, wh + 16);
  const gr = g.createLinearGradient(0, wy, 0, wy + wh);
  gr.addColorStop(0, '#fff0b8'); gr.addColorStop(1, '#ff9d4a');
  g.fillStyle = gr; g.fillRect(wx, wy, ww, wh);
  g.fillStyle = 'rgba(90,40,14,.7)';
  for (let i = 0; i < 4; i++) { rr(g, wx + 14 + i * 50, wy + 14, 36, 24, 4); g.fill(); }
  g.fillStyle = '#d7ccc8'; g.fillRect(wx - 10, wy + wh, ww + 20, 14); // 카운터
  // 메뉴판
  g.fillStyle = '#263238'; rr(g, 26, 66, 190, 120, 10); g.fill();
  g.fillStyle = a.accent; g.font = `900 52px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(a.text, 121, 112);
  g.fillStyle = '#fff'; g.font = `700 22px ${FONT}`; g.fillText('맛있는 한 끼', 121, 158);
  g.fillStyle = a.accent; g.fillRect(34, 24, 174, 10);
  g.restore();
}

function drawBanner(g, x, y, w, h, b) {
  g.save(); g.translate(x, y);
  g.fillStyle = b.a; g.fillRect(0, 0, w, h);
  if (b.hazard) {
    g.fillStyle = b.b;
    for (let i = -4; i < 14; i++) { g.beginPath(); g.moveTo(i * 50, 0); g.lineTo(i * 50 + 25, 0); g.lineTo(i * 50 + 25 - 40, h); g.lineTo(i * 50 - 40, h); g.fill(); }
  } else {
    g.fillStyle = b.b; g.fillRect(0, 0, w, 14); g.fillRect(0, h - 14, w, 14);
  }
  g.fillStyle = b.fg; g.strokeStyle = 'rgba(0,0,0,.55)'; g.lineWidth = 8; g.lineJoin = 'round';
  g.font = `900 76px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.strokeText(b.text, w / 2, h / 2 + 4); g.fillText(b.text, w / 2, h / 2 + 4);
  g.restore();
}

function drawIcon(g, x, y, s, kind) {
  g.save(); g.translate(x, y);
  const grad = g.createRadialGradient(s / 2, s / 2, 10, s / 2, s / 2, s / 2);
  grad.addColorStop(0, '#fffbe6'); grad.addColorStop(1, '#ffd23a');
  g.fillStyle = grad; g.beginPath(); g.arc(s / 2, s / 2, s / 2 - 6, 0, Math.PI * 2); g.fill();
  g.lineWidth = 10; g.strokeStyle = '#ff8a1f'; g.stroke();
  g.lineCap = 'round'; g.lineJoin = 'round';
  if (kind === 'magnet') {
    g.lineWidth = 34; g.strokeStyle = '#e53935';
    g.beginPath(); g.arc(s / 2, s / 2 + 8, 52, Math.PI, 0); g.lineTo(s / 2 + 52, s / 2 + 62); g.moveTo(s / 2 - 52, s / 2 + 8); g.lineTo(s / 2 - 52, s / 2 + 62); g.stroke();
    g.strokeStyle = '#eceff1'; g.lineWidth = 36;
    g.beginPath(); g.moveTo(s / 2 + 52, s / 2 + 50); g.lineTo(s / 2 + 52, s / 2 + 66); g.moveTo(s / 2 - 52, s / 2 + 50); g.lineTo(s / 2 - 52, s / 2 + 66); g.stroke();
  } else if (kind === 'shoe') {
    g.fillStyle = '#1e88e5';
    g.beginPath(); g.moveTo(60, 150); g.lineTo(66, 82); g.quadraticCurveTo(100, 70, 120, 100); g.lineTo(190, 124); g.quadraticCurveTo(206, 134, 200, 156); g.closePath(); g.fill();
    g.fillStyle = '#fff'; g.fillRect(56, 152, 150, 20);
    g.strokeStyle = '#fff'; g.lineWidth = 8;
    g.beginPath(); g.moveTo(84, 108); g.lineTo(126, 124); g.moveTo(80, 128); g.lineTo(130, 142); g.stroke();
    g.strokeStyle = '#ffd23a'; g.lineWidth = 6; g.beginPath(); g.moveTo(40, 190); g.lineTo(70, 176); g.moveTo(34, 172); g.lineTo(56, 164); g.stroke();
  } else {
    g.fillStyle = '#d32f2f'; g.strokeStyle = '#fff'; g.lineWidth = 12;
    g.font = `900 112px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.strokeText('x2', s / 2, s / 2 + 6); g.fillText('x2', s / 2, s / 2 + 6);
  }
  g.restore();
}

function drawArch(g, x, y, w, h, i) {
  g.save(); g.translate(x, y);
  g.fillStyle = '#1b0f26'; g.fillRect(0, 0, w, h);
  g.strokeStyle = '#ffcf3a'; g.lineWidth = 8; g.shadowColor = '#ffcf3a'; g.shadowBlur = 16;
  rr(g, 8, 8, w - 16, h - 16, 24); g.stroke(); g.shadowBlur = 0;
  neonText(g, i === 0 ? '먹자골목' : '맛있는 거리', w / 2, h / 2 + 4, 92, i === 0 ? '#ff5a3c' : '#4dffd2');
  g.restore();
}

let atlasTex = null;
export function getAtlas() {
  if (atlasTex) return atlasTex;
  const [c, g] = cv(AW, AH);
  const r = rng(20261203);
  const at = (name, i) => { const q = REG[name]; return [q.x + (i % q.cols) * q.w, q.y + Math.floor(i / q.cols) * q.h, q.w, q.h]; };
  SIGNS.forEach(([t, col], i) => drawHSign(g, ...at('hsign', i), t, col));
  SIGNS.forEach(([t, col], i) => drawVSign(g, ...at('vsign', i), t, col));
  for (let i = 0; i < 8; i++) drawShop(g, ...at('shop', i), r);
  for (let i = 0; i < 16; i++) drawAwn(g, ...at('awn', i), i);
  for (let i = 0; i < 8; i++) drawWin(g, ...at('win', i), r);
  TRUCK_ART.forEach((a, i) => drawTruck(g, ...at('truck', i), a));
  BANNERS.forEach((b, i) => drawBanner(g, ...at('banner', i), b));
  ['magnet', 'shoe', 'x2'].forEach((k, i) => { const [x, y, w] = at('icon', i); drawIcon(g, x, y, w, k); });
  drawArch(g, ...at('arch', 0), 0); drawArch(g, ...at('arch', 1), 1);
  atlasTex = new THREE.CanvasTexture(c);
  atlasTex.colorSpace = THREE.SRGBColorSpace;
  atlasTex.anisotropy = 4;
  return atlasTex;
}

export function roadTexture() {
  const [c, g] = cv(256, 1024);
  const r = rng(77);
  g.fillStyle = '#3b3745'; g.fillRect(0, 0, 256, 1024);
  for (let i = 0; i < 5200; i++) {
    const v = 40 + Math.floor(r() * 50);
    g.fillStyle = `rgba(${v + 10},${v + 8},${v + 20},${0.25 + r() * 0.4})`;
    g.fillRect(r() * 256, r() * 1024, 1 + r() * 2, 1 + r() * 2);
  }
  // 얼룩
  for (let i = 0; i < 10; i++) {
    g.fillStyle = `rgba(20,16,30,${0.12 + r() * 0.1})`;
    g.beginPath(); g.ellipse(r() * 256, r() * 1024, 12 + r() * 30, 8 + r() * 24, r() * 3, 0, Math.PI * 2); g.fill();
  }
  const xl = (3.9 - 1.1) / 7.8 * 256, xr = (3.9 + 1.1) / 7.8 * 256;
  g.fillStyle = '#e8e2d2';
  for (let k = 0; k < 5; k++) {
    const y0 = k * 204.8 + 51;
    g.fillRect(xl - 3, y0, 6, 102); g.fillRect(xr - 3, y0, 6, 102);
  }
  g.fillStyle = '#d9b43a';
  g.fillRect(256 * (0.35 / 7.8) - 2, 0, 5, 1024); g.fillRect(256 - 256 * (0.35 / 7.8) - 3, 0, 5, 1024);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

export function sidewalkTexture() {
  const [c, g] = cv(128, 128);
  const r = rng(5);
  g.fillStyle = '#6a5d66'; g.fillRect(0, 0, 128, 128);
  const cols = ['#8a7a7e', '#7a6c72', '#948486', '#6f6268'];
  for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) {
    g.fillStyle = cols[Math.floor(r() * cols.length)];
    g.fillRect(x * 32 + 1.5, y * 32 + 1.5, 29, 29);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4;
  return t;
}

export function shadowTexture() {
  const [c, g] = cv(64, 64);
  const gr = g.createRadialGradient(32, 32, 2, 32, 32, 30);
  gr.addColorStop(0, 'rgba(0,0,0,.55)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

export function skyTexture() {
  const [c, g] = cv(32, 512);
  const gr = g.createLinearGradient(0, 0, 0, 512);
  gr.addColorStop(0, '#0d0820'); gr.addColorStop(0.45, '#2b1646'); gr.addColorStop(0.75, '#6b2d5c'); gr.addColorStop(1, '#ff9a5a');
  g.fillStyle = gr; g.fillRect(0, 0, 32, 512);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
