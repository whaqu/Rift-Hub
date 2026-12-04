/**
 * 저장 (이 브라우저 localStorage). 나중에 Supabase로 옮길 때 load/save 내부만 교체.
 * 주의: 클라이언트 저장이라 조작 가능 → 랭킹/거래는 서버 검증 필요.
 */
import { PLOT, animalById, baseIncome, SIZES, MUTATIONS } from './data.js';

const KEY = 'rift:feed-animals:save';
const VERSION = 1;

export function newSave() {
  return {
    v: VERSION,
    name: '',
    owner: null,        // 이 저장이 속한 계정 닉네임 (손님이면 null) — 다른 계정 진행이 섞이지 않게
    money: 0,
    earned: 0,
    level: 1,
    xp: 0,
    bar: 0,             // 보유한 가장 좋은 철봉 단계
    foods: ['carrot'],  // 구매한 먹이
    food: 'carrot',     // 장착한 먹이
    slots: PLOT.startSlots,
    animals: [],        // { uid, id, size, mut }
    bestDist: 0,
    discovered: {},     // 도감: id → true
    rewarded: [],       // 도감 보상 받은 구역
    nextUid: 1,
    lastSeen: Date.now(),
  };
}

export function loadSave() {
  try {
    const data = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (!data || data.v !== VERSION) return newSave();
    const base = newSave();
    const s = { ...base, ...data };
    s.animals = (s.animals || []).filter((a) => animalById[a.id]);
    return s;
  } catch {
    return newSave();
  }
}

/** 서버에서 받은 저장을 로컬에 반영 (로드 전에 호출) */
export function adoptSave(data) {
  try {
    if (data && data.v === VERSION) localStorage.setItem(KEY, JSON.stringify(data));
  } catch { /* 무시 */ }
}

/** 로컬 저장 삭제 (계정이 바뀌었을 때 이전 계정의 진행이 섞이지 않도록) */
export function clearSave() {
  try { localStorage.removeItem(KEY); } catch { /* 무시 */ }
}

export function writeSave(s) {
  s.lastSeen = Date.now();
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* 저장 공간 부족 등: 무시 */
  }
}

export function animalIncome(a) {
  return baseIncome(animalById[a.id]) * SIZES[a.size].mult * MUTATIONS[a.mut].mult;
}

/** 수익이 높은 순으로 칸 수만큼 기지에 배치 (원작처럼 "최고 N마리"가 자동 배치) */
export function plotAnimals(s) {
  return [...s.animals].sort((x, y) => animalIncome(y) - animalIncome(x)).slice(0, s.slots);
}

export function totalIncome(s) {
  return plotAnimals(s).reduce((sum, a) => sum + animalIncome(a), 0);
}
