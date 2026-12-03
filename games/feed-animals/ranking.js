/**
 * 랭킹 저장소 (초안: 이 브라우저 localStorage)
 *
 * 실시간 멀티플레이는 없지만 전체 랭킹은 Supabase에 저장해야 합니다.
 * 나중에 Supabase로 바꿀 때 이 두 함수의 내부만 교체합니다.
 *  - 점수는 클라이언트가 보낸 값을 그대로 믿지 않고, 서버(Edge Function)에서 검증해야 합니다.
 */

const KEY = 'rift:feed-animals:ranking';
const TOP_N = 10;

export function loadRanking() {
  try {
    const list = JSON.parse(localStorage.getItem(KEY) || '[]');
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

/**
 * @param {{ name: string, score: number, dist: number }} entry
 * @returns {{ name: string, score: number, dist: number, at: number }[]} 갱신된 상위 목록
 */
export function submitRanking({ name, score, dist }) {
  const clean = String(name || '익명').trim().slice(0, 12) || '익명';
  const list = loadRanking();
  list.push({ name: clean, score: Math.floor(score), dist: Math.floor(dist), at: Date.now() });
  list.sort((a, b) => b.score - a.score);
  const top = list.slice(0, TOP_N);
  localStorage.setItem(KEY, JSON.stringify(top));
  return top;
}
