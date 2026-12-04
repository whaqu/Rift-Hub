/**
 * Rift Hub 공용 연출 모듈: 효과음(WebAudio 합성, 파일 없음) + 파티클/떠오르는 글자/링 + 화면 흔들림
 * 2D 아케이드 게임(shared/arcade.js)이 api.fx / api.sfx 로 노출합니다.
 */
let ac = null;
let muted = false;
try { muted = localStorage.getItem('rift:mute') === '1'; } catch { /* 무시 */ }

export const isMuted = () => muted;
export function setMuted(m) { muted = !!m; try { localStorage.setItem('rift:mute', m ? '1' : '0'); } catch { /* 무시 */ } }

function audio() {
  if (!ac) { try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch { return null; } }
  if (ac.state === 'suspended') ac.resume().catch(() => {});
  return ac;
}
export function unlockAudio() { audio(); }

function tone({ f = 440, f2 = 0, t = 0.15, type = 'sine', vol = 0.14, delay = 0 }) {
  if (muted) return;
  const a = audio(); if (!a) return;
  const t0 = a.currentTime + delay;
  const o = a.createOscillator(), g = a.createGain();
  o.type = type; o.frequency.setValueAtTime(f, t0);
  if (f2) o.frequency.exponentialRampToValueAtTime(Math.max(20, f2), t0 + t);
  g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(vol, t0 + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t0 + t);
  o.connect(g); g.connect(a.destination); o.start(t0); o.stop(t0 + t + 0.03);
}
function noise({ t = 0.2, vol = 0.18, freq = 900, delay = 0 }) {
  if (muted) return;
  const a = audio(); if (!a) return;
  const t0 = a.currentTime + delay, len = Math.floor(a.sampleRate * t);
  const buf = a.createBuffer(1, len, a.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const s = a.createBufferSource(); s.buffer = buf;
  const flt = a.createBiquadFilter(); flt.type = 'lowpass'; flt.frequency.value = freq;
  const g = a.createGain(); g.gain.value = vol;
  s.connect(flt); flt.connect(g); g.connect(a.destination); s.start(t0);
}
// 펜타토닉 음계: n단계 위의 음 (듣기 좋은 올라가는 효과음용)
const PENTA = [0, 2, 4, 7, 9];
export const note = (n) => 261.63 * 2 ** ((PENTA[((n % 5) + 5) % 5] + 12 * Math.floor(n / 5)) / 12);

const SFX = {
  click: () => tone({ f: 600, f2: 900, t: 0.07, type: 'triangle', vol: 0.1 }),
  step: (p) => tone({ f: note(p), t: 0.09, type: 'triangle', vol: 0.12 }),
  coin: (p) => { tone({ f: note(p + 5), t: 0.1, type: 'square', vol: 0.07 }); tone({ f: note(p + 7), t: 0.14, type: 'square', vol: 0.07, delay: 0.06 }); },
  jump: () => tone({ f: 280, f2: 620, t: 0.16, type: 'sine', vol: 0.14 }),
  spring: () => { tone({ f: 200, f2: 900, t: 0.28, type: 'sine', vol: 0.16 }); tone({ f: 400, f2: 1400, t: 0.22, type: 'triangle', vol: 0.08, delay: 0.04 }); },
  hit: (p) => { tone({ f: note(p), f2: note(p) * 0.7, t: 0.08, type: 'square', vol: 0.07 }); },
  break: (p) => { tone({ f: note(p + 3), t: 0.1, type: 'triangle', vol: 0.12 }); noise({ t: 0.08, vol: 0.06, freq: 3000 }); },
  boom: () => { noise({ t: 0.45, vol: 0.3, freq: 700 }); tone({ f: 120, f2: 40, t: 0.4, type: 'sawtooth', vol: 0.2 }); },
  hurt: () => { tone({ f: 220, f2: 90, t: 0.25, type: 'sawtooth', vol: 0.16 }); noise({ t: 0.15, vol: 0.12, freq: 1200 }); },
  shoot: () => tone({ f: 900, f2: 300, t: 0.07, type: 'square', vol: 0.04 }),
  power: () => { [0, 2, 4, 7].forEach((n, i) => tone({ f: note(n + 5), t: 0.11, type: 'triangle', vol: 0.12, delay: i * 0.06 })); },
  levelup: () => { [0, 2, 4, 7, 9].forEach((n, i) => tone({ f: note(n + 5), t: 0.14, type: 'square', vol: 0.08, delay: i * 0.07 })); },
  merge: (p) => { tone({ f: note(p + 2), t: 0.14, type: 'sine', vol: 0.16 }); tone({ f: note(p + 4), t: 0.2, type: 'triangle', vol: 0.1, delay: 0.05 }); },
  perfect: (p) => { tone({ f: note(p + 4), t: 0.22, type: 'sine', vol: 0.16 }); tone({ f: note(p + 7), t: 0.3, type: 'triangle', vol: 0.1, delay: 0.05 }); },
  whoosh: () => noise({ t: 0.18, vol: 0.12, freq: 2000 }),
  over: () => { [7, 5, 2, 0].forEach((n, i) => tone({ f: note(n), t: 0.22, type: 'triangle', vol: 0.13, delay: i * 0.13 })); },
  beat: () => { tone({ f: 70, f2: 45, t: 0.14, type: 'sine', vol: 0.22 }); tone({ f: 70, f2: 45, t: 0.14, type: 'sine', vol: 0.16, delay: 0.16 }); },
  fanfare: () => { [0, 2, 4, 7, 9, 12].forEach((n, i) => tone({ f: note(n + 5), t: 0.16, type: 'square', vol: 0.08, delay: i * 0.08 })); },
};
export const sfx = { play(name, p = 0) { try { SFX[name]?.(p); } catch { /* 소리 실패는 무시 */ } } };


/* ───────── 배경 비트 (합성, 파일 없음) — 강도(0~1)에 따라 템포·악기가 늘어난다 ───────── */
const MUS = { on: false, timer: 0, next: 0, step: 0, inten: 0, root: 110, master: null };
const SCALE = [0, 3, 5, 7, 10]; // 마이너 펜타토닉
function musicNote(semi) { return MUS.root * 2 ** (semi / 12); }
function mTone(f, t0, t, type, vol, lp) {
  const a = ac; const o = a.createOscillator(), g = a.createGain();
  o.type = type; o.frequency.setValueAtTime(f, t0);
  g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(vol, t0 + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t0 + t);
  let n = o;
  if (lp) { const fl = a.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.value = lp; o.connect(fl); n = fl; }
  n.connect(g); g.connect(MUS.master); o.start(t0); o.stop(t0 + t + 0.05);
}
function mKick(t0) {
  const a = ac; const o = a.createOscillator(), g = a.createGain();
  o.frequency.setValueAtTime(150, t0); o.frequency.exponentialRampToValueAtTime(42, t0 + 0.14);
  g.gain.setValueAtTime(0.5, t0); g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.18);
  o.connect(g); g.connect(MUS.master); o.start(t0); o.stop(t0 + 0.2);
}
function mHat(t0, vol) {
  const a = ac, len = Math.floor(a.sampleRate * 0.04), buf = a.createBuffer(1, len, a.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const s = a.createBufferSource(); s.buffer = buf;
  const fl = a.createBiquadFilter(); fl.type = 'highpass'; fl.frequency.value = 7000;
  const g = a.createGain(); g.gain.value = vol;
  s.connect(fl); fl.connect(g); g.connect(MUS.master); s.start(t0);
}
function mSnare(t0) {
  const a = ac, len = Math.floor(a.sampleRate * 0.12), buf = a.createBuffer(1, len, a.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const s = a.createBufferSource(); s.buffer = buf;
  const fl = a.createBiquadFilter(); fl.type = 'bandpass'; fl.frequency.value = 1800;
  const g = a.createGain(); g.gain.value = 0.35;
  s.connect(fl); fl.connect(g); g.connect(MUS.master); s.start(t0);
}
const BASS = [0, 0, 3, 0, 5, 0, 3, 7];
function musicStep() {
  const a = ac; if (!a || muted) return;
  const inten = MUS.inten, bpm = 104 + 62 * inten, dur = 60 / bpm / 4;
  while (MUS.next < a.currentTime + 0.12) {
    const st = MUS.step, t0 = MUS.next, bar = Math.floor(st / 16) % 4, i = st % 16;
    if (i % 4 === 0) mKick(t0);                                  // 4분 킥
    if (inten > 0.25 && i % 8 === 4) mSnare(t0);                 // 스네어
    if (inten > 0.1 && i % 2 === 1) mHat(t0, 0.05 + 0.05 * inten); // 하이햇
    if (inten > 0.55 && i % 4 === 2) mHat(t0, 0.08);
    if (i % 2 === 0) { const b = BASS[(i / 2 + bar * 2) % 8]; mTone(musicNote(b - 12), t0, dur * 1.8, 'sawtooth', 0.11, 420 + 700 * inten); }
    if (inten > 0.45 && i % 2 === 0) { const sc = SCALE[(i / 2 + bar * 3) % 5] + 12; mTone(musicNote(sc), t0, dur * 1.2, 'square', 0.035 + 0.02 * inten, 2400); }
    if (inten > 0.75 && i % 4 === 3) mTone(musicNote(SCALE[(bar + i) % 5] + 24), t0, dur, 'triangle', 0.05, 5000);
    MUS.next += dur; MUS.step++;
  }
}
export const music = {
  start(root = 110) {
    const a = audio(); if (!a) return;
    if (!MUS.master) { MUS.master = a.createGain(); MUS.master.connect(a.destination); }
    MUS.master.gain.value = 0.2; MUS.root = root;
    MUS.on = true; MUS.step = 0; MUS.next = a.currentTime + 0.06; MUS.inten = 0.1;
    clearInterval(MUS.timer); MUS.timer = setInterval(musicStep, 30);
  },
  stop() { MUS.on = false; clearInterval(MUS.timer); if (MUS.master && ac) { MUS.master.gain.cancelScheduledValues(ac.currentTime); MUS.master.gain.setTargetAtTime(0.0001, ac.currentTime, 0.05); } },
  setIntensity(v) { MUS.inten += (Math.max(0, Math.min(1, v)) - MUS.inten) * 0.08; },
  duck() { if (MUS.master && ac) { MUS.master.gain.setTargetAtTime(0.06, ac.currentTime, 0.01); MUS.master.gain.setTargetAtTime(0.2, ac.currentTime + 0.12, 0.12); } },
};

/** 연출 관리자 — 화면 좌표(css px) 기준 */
export function createFx() {
  const parts = [], texts = [], rings = [], banners = [];
  const fx = {
    shakeAmt: 0, flashA: 0, flashCol: '#fff', punchAmt: 0,
    clear() { parts.length = 0; texts.length = 0; rings.length = 0; banners.length = 0; fx.shakeAmt = 0; fx.flashA = 0; fx.punchAmt = 0; },
    flash(col = '#fff', a = 0.35) { fx.flashCol = col; fx.flashA = Math.max(fx.flashA, a); },
    punch(a = 0.04) { fx.punchAmt = Math.max(fx.punchAmt, a); },
    banner(str, col = '#ffd84a', sub = '') { banners.push({ str, sub, col, t: 0, life: 1.3 }); if (banners.length > 3) banners.shift(); },
    shake(n) { fx.shakeAmt = Math.min(24, Math.max(fx.shakeAmt, n)); },
    burst(x, y, o = {}) {
      const n = o.n ?? 10, sp = o.speed ?? 140, cols = Array.isArray(o.color) ? o.color : [o.color ?? '#fff'];
      for (let i = 0; i < n; i++) {
        const a = (o.angle ?? 0) + (Math.random() - 0.5) * (o.spread ?? Math.PI * 2), s = sp * (0.35 + Math.random() * 0.8);
        const life = (o.life ?? 0.55) * (0.6 + Math.random() * 0.6);
        parts.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life, max: life, size: (o.size ?? 3.5) * (0.6 + Math.random() * 0.8), g: o.g ?? 0, col: cols[i % cols.length], circle: !!o.circle });
      }
      if (parts.length > 700) parts.splice(0, parts.length - 700);
    },
    text(x, y, str, o = {}) { texts.push({ x, y, str, col: o.color ?? '#fff', size: o.size ?? 20, life: o.life ?? 0.8, max: o.life ?? 0.8, rise: o.rise ?? 50 }); },
    ring(x, y, o = {}) { rings.push({ x, y, r: 4, max: o.r ?? 60, col: o.color ?? '#fff', life: o.life ?? 0.4, t: 0, w: o.width ?? 4 }); },
    update(dt) {
      for (const p of parts) { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += p.g * dt; p.vx *= 1 - dt * 1.2; p.life -= dt; }
      for (let i = parts.length - 1; i >= 0; i--) if (parts[i].life <= 0) parts.splice(i, 1);
      for (const t of texts) t.life -= dt;
      for (let i = texts.length - 1; i >= 0; i--) if (texts[i].life <= 0) texts.splice(i, 1);
      for (const r of rings) r.t += dt;
      for (let i = rings.length - 1; i >= 0; i--) if (rings[i].t >= rings[i].life) rings.splice(i, 1);
      for (const b of banners) b.t += dt;
      for (let i = banners.length - 1; i >= 0; i--) if (banners[i].t >= banners[i].life) banners.splice(i, 1);
      fx.flashA *= Math.max(0, 1 - dt * 5); if (fx.flashA < 0.01) fx.flashA = 0;
      fx.punchAmt *= Math.max(0, 1 - dt * 7); if (fx.punchAmt < 0.002) fx.punchAmt = 0;
      fx.shakeAmt *= Math.max(0, 1 - dt * 9); if (fx.shakeAmt < 0.2) fx.shakeAmt = 0;
    },
    drawOverlay(ctx, w, h) {
      if (fx.flashA > 0) { ctx.globalAlpha = Math.min(0.85, fx.flashA); ctx.fillStyle = fx.flashCol; ctx.fillRect(0, 0, w, h); ctx.globalAlpha = 1; }
      ctx.textAlign = 'center'; ctx.lineJoin = 'round';
      for (const b of banners) {
        const k = b.t / b.life, pop = k < 0.15 ? 0.6 + (k / 0.15) * 0.55 : k < 0.28 ? 1.15 - (k - 0.15) / 0.13 * 0.15 : 1;
        ctx.globalAlpha = k > 0.75 ? Math.max(0, (1 - k) / 0.25) : 1;
        ctx.save(); ctx.translate(w / 2, h * 0.27); ctx.scale(pop, pop);
        ctx.font = `900 ${Math.min(64, w * 0.11)}px system-ui, sans-serif`; ctx.lineWidth = 8; ctx.strokeStyle = 'rgba(10,10,30,.9)';
        ctx.strokeText(b.str, 0, 0); ctx.fillStyle = b.col; ctx.fillText(b.str, 0, 0);
        if (b.sub) { ctx.font = '800 20px system-ui, sans-serif'; ctx.lineWidth = 5; ctx.strokeText(b.sub, 0, 30); ctx.fillStyle = '#fff'; ctx.fillText(b.sub, 0, 30); }
        ctx.restore();
      }
      ctx.globalAlpha = 1;
    },
    draw(ctx) {
      for (const r of rings) {
        const k = r.t / r.life; ctx.globalAlpha = 1 - k; ctx.strokeStyle = r.col; ctx.lineWidth = r.w * (1 - k) + 1;
        ctx.beginPath(); ctx.arc(r.x, r.y, r.r + (r.max - r.r) * k, 0, 7); ctx.stroke();
      }
      for (const p of parts) {
        ctx.globalAlpha = Math.max(0, p.life / p.max); ctx.fillStyle = p.col;
        if (p.circle) { ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, 7); ctx.fill(); } else ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
      }
      ctx.textAlign = 'center'; ctx.lineJoin = 'round';
      for (const t of texts) {
        const k = 1 - t.life / t.max; ctx.globalAlpha = Math.min(1, t.life / (t.max * 0.5));
        ctx.font = `900 ${t.size}px system-ui, sans-serif`; ctx.lineWidth = 5; ctx.strokeStyle = 'rgba(10,10,30,.85)';
        const y = t.y - t.rise * k; ctx.strokeText(t.str, t.x, y); ctx.fillStyle = t.col; ctx.fillText(t.str, t.x, y);
      }
      ctx.globalAlpha = 1;
    },
  };
  return fx;
}
