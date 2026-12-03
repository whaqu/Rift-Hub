/**
 * Rift Hub 입력 모드 감지 (터치 / 키보드)
 *
 * - 터치가 감지되면 document.documentElement.dataset.input = 'touch'
 * - 키보드 입력이 감지되면 'keyboard'로 다시 바뀝니다.
 * - 마우스 이동은 키보드 모드로 간주하지 않습니다 (터치 기기의 가상 마우스 이벤트 대비).
 * - 모드가 바뀔 때마다 'rift:input-mode' 이벤트가 발생합니다. detail.mode 에 'touch' | 'keyboard'.
 *
 * 사용법 (모든 게임 공통):
 *   import { initInputMode, onInputModeChange, getInputMode } from '../shared/input.js';
 *   initInputMode();
 *   onInputModeChange((mode) => { ... mode === 'touch' ? 터치 UI : 키보드 UI });
 */

const ATTR = 'data-input';
const EVENT = 'rift:input-mode';
const MODIFIER_KEYS = new Set(['Shift', 'Control', 'Alt', 'Meta', 'CapsLock']);

let current = 'keyboard';
let started = false;

function setMode(mode) {
  if (mode === current) return;
  current = mode;
  document.documentElement.setAttribute(ATTR, mode);
  window.dispatchEvent(new CustomEvent(EVENT, { detail: { mode } }));
}

export function getInputMode() {
  return current;
}

export function onInputModeChange(handler) {
  const listener = (e) => handler(e.detail.mode);
  window.addEventListener(EVENT, listener);
  handler(current);
  return () => window.removeEventListener(EVENT, listener);
}

export function initInputMode() {
  if (started || typeof window === 'undefined') return;
  started = true;
  document.documentElement.setAttribute(ATTR, current);

  // 터치 기기(주 입력이 손가락)면 시작부터 터치 모드
  try { if (window.matchMedia('(pointer: coarse)').matches) setMode('touch'); } catch { /* matchMedia 없음 */ }

  // 터치: pointerType이 touch인 입력이 들어오면 터치 모드
  window.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'touch' || e.pointerType === 'pen') setMode('touch');
  }, { passive: true });
  window.addEventListener('touchstart', () => setMode('touch'), { passive: true });

  // 키보드: 실제 키 입력이 들어오면 키보드 모드 (수식키 단독 입력은 제외)
  window.addEventListener('keydown', (e) => {
    if (MODIFIER_KEYS.has(e.key)) return;
    setMode('keyboard');
  });
}
