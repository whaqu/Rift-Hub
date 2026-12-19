/**
 * 리프트 토큰 퀘스트 정의 (클라이언트용 데이터 — 수치는 여기 한 곳)
 *
 * 서버의 진짜 기준은 hub_quests 테이블(supabase/migrations/20261207_single_session_rift_tokens.sql)이고,
 * 여기 값(id/게임/목표)이 그것과 같은지는 tests/quests.test.mjs 가 검사합니다.
 * 새 퀘스트: ① 이 파일 ② 서버 마이그레이션(insert) ③ 게임에 훅 — 순서로 추가.
 *
 *   kind 'run'        : 게임이 판 시작(begin)과 점수 보고(report)를 서버에 알림 → 서버가 시간·점수 검증
 *   kind 'feed_level' : 서버에 저장된 먹이 게임 플레이어 기록(힘 레벨)으로 서버가 직접 판정
 */
export const QUESTS = [
  { id: 'stairs-500',     game: 'infinite-stairs', gameName: '무한의 계단',            kind: 'run',        goal: 500,  path: 'games/infinite-stairs/index.html', text: '500층에 도달하세요', en: { game: 'Infinite Stairs', title: 'Reach floor 500', text: 'Reach floor 500' } },
  { id: 'feed-level-300', game: 'feed-animals',    gameName: '동물에게 먹이를 던지세요', kind: 'feed_level', goal: 300,  path: 'games/feed-animals/index.html',    text: '💪 힘 300레벨을 달성하세요', en: { game: 'Throw Food for Animals', title: 'Reach strength level 300', text: 'Reach strength level 300' } },
  { id: 'stack-50',       game: 'stack-tower',     gameName: '스택 타워',              kind: 'run',        goal: 50,   path: 'games/stack-tower/index.html',     text: '50층을 쌓으세요', en: { game: 'Stack Tower', title: 'Stack 50 floors', text: 'Stack 50 floors' } },
  { id: 'runner-5000',    game: 'fat-runner',      gameName: '먹자골목 런',            kind: 'run',        goal: 5000, path: 'games/fat-runner/index.html',      text: '5,000점을 넘기세요', en: { game: 'Snack Street Run', title: 'Score 5,000', text: 'Score above 5,000' } },
];

export const questById = (id) => QUESTS.find((q) => q.id === id) ?? null;
