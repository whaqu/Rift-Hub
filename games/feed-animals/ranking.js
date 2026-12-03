/**
 * 랭킹 (초안: 이 브라우저 localStorage에 닉네임별 기록)
 * 전체 랭킹은 Supabase 테이블 + Edge Function 검증으로 교체 예정.
 * 교체 시 loadRanking / submitRanking 내부만 바꾸면 됨.
 */
const KEY = 'rift:feed-animals:ranking';

export function loadRanking() {
  try {
    const list = JSON.parse(localStorage.getItem(KEY) || '[]');
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

/** 같은 닉네임 기록은 더 좋은 값으로 갱신 */
export function submitRanking({ name, earned, level, bestDist }) {
  if (!name) return loadRanking();
  const list = loadRanking();
  let row = list.find((r) => r.name === name);
  if (!row) {
    row = { name, earned: 0, level: 0, bestDist: 0 };
    list.push(row);
  }
  row.earned = Math.max(row.earned, Math.floor(earned));
  row.level = Math.max(row.level, Math.floor(level));
  row.bestDist = Math.max(row.bestDist, Math.floor(bestDist));
  localStorage.setItem(KEY, JSON.stringify(list.slice(-50)));
  return list;
}

export function topBy(list, key) {
  return [...list].sort((a, b) => b[key] - a[key]).slice(0, 10);
}

/** 닉네임 변경 시 이전 닉네임의 기록 삭제 */
export function removeRanking(name) {
  const list = loadRanking().filter((r) => r.name !== name);
  localStorage.setItem(KEY, JSON.stringify(list));
  return list;
}

export function hasRankingName(name) {
  return loadRanking().some((r) => r.name === name);
}
