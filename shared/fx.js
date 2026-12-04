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
  fanfare: () => { [0, 2, 4, 7, 9, 12].forEach((n, i) => tone({ f: note(n + 5), t: 0.16, type: 'square', vol: 0.08, delay: i * 0.08 })); },
};
export const sfx = { play(name, p = 0) { try { SFX[name]?.(p); } catch { /* 소리 실패는 무시 */ } } };

/** 연출 관리자 — 화면 좌표(css px) 기준 */
export function createFx() {
  const parts = [], texts = [], rings = [];
  const fx = {
    shakeAmt: 0,
    clear() { parts.length = 0; texts.length = 0; rings.length = 0; fx.shakeAmt = 0; },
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
      fx.shakeAmt *= Math.max(0, 1 - dt * 9); if (fx.shakeAmt < 0.2) fx.shakeAmt = 0;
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
