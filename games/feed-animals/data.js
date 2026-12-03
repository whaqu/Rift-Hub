/**
 * 동물에게 먹이를 던지세요 — 게임 데이터 (밸런스 값은 초안이며 테스트하며 조정)
 */

export const ROUND_SECONDS = 300; // 한 라운드 길이 (랭킹 판정 단위)
export const GRAVITY = 9.8;

export const THROW = {
  angle: Math.PI / 4,   // 발사 각도 (45도)
  baseSpeed: 12,        // 던지는 힘 레벨 0일 때 초기 속도
  speedPerLevel: 2,     // 힘 레벨 1당 속도 증가
  minFactor: 0.25,      // 충전이 가장 짧아도 던지는 힘의 최소 비율
  chargeTime: 1.2,      // 최대 충전까지 걸리는 시간(초)
};

/** 구역: 던진 거리(from 미터 이상)에 따라 바뀌는 지형과 등장 동물 */
export const ZONES = [
  { name: '숲',   from: 0,   color: 0x6fbf5a, prop: 'tree' },
  { name: '초원', from: 30,  color: 0xb6e06b, prop: 'tree' },
  { name: '사막', from: 60,  color: 0xe6c27a, prop: 'rock' },
  { name: '설원', from: 95,  color: 0xeef6ff, prop: 'rock' },
  { name: '화산', from: 135, color: 0x7a4a3a, prop: 'rock' },
];

/** 먹이: tier가 높을수록 더 희귀한 동물을 부른다 */
export const FOODS = [
  { id: 'carrot', name: '당근',   price: 0,      tier: 0, color: 0xff8a3d },
  { id: 'apple',  name: '사과',   price: 50,     tier: 1, color: 0xe53935 },
  { id: 'banana', name: '바나나', price: 300,    tier: 2, color: 0xfdd835 },
  { id: 'bread',  name: '빵',     price: 2000,   tier: 3, color: 0xc68642 },
  { id: 'cake',   name: '케이크', price: 15000,  tier: 4, color: 0xf8bbd0 },
  { id: 'candy',  name: '별사탕', price: 120000, tier: 5, color: 0xb388ff },
];

/** 동물: tier 근접도와 구역 조건으로 등장 확률이 정해진다. income은 초당 수익 */
export const ANIMALS = [
  { id: 'rabbit',  name: '토끼',     tier: 0, minZone: 0, income: 1,   color: 0xf5f5f5 },
  { id: 'frog',    name: '개구리',   tier: 1, minZone: 0, income: 3,   color: 0x43a047 },
  { id: 'fox',     name: '여우',     tier: 2, minZone: 1, income: 12,  color: 0xef6c00 },
  { id: 'bear',    name: '곰',       tier: 3, minZone: 2, income: 50,  color: 0x6d4c41 },
  { id: 'penguin', name: '펭귄',     tier: 3, minZone: 3, income: 150, color: 0x263238 },
  { id: 'dragon',  name: '새끼 용',  tier: 5, minZone: 4, income: 800, color: 0x8e24aa },
];

/** 던지는 힘 강화 비용 */
export function upgradeCost(level) {
  return Math.round(100 * 1.7 ** level);
}

/** 던진 거리(m)가 속한 구역 인덱스 */
export function zoneIndexAt(x) {
  let idx = 0;
  ZONES.forEach((z, i) => {
    if (x >= z.from) idx = i;
  });
  return idx;
}
