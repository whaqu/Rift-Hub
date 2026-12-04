/**
 * 동물에게 먹이를 던지세요 — 게임 데이터
 * 수치는 자체 밸런스(초안). 원작 수치를 옮긴 것이 아님.
 */

/* ───────── 구역 (거리 m 기준) ───────── */
export const LANE_END = 3600;

export const ZONES = [
  { name: '숲',       icon: '🌲', from: 0,    floor: [0x7fdc4f, 0x6cc93f], top: 0x86e24c, dirt: 0x8a5a33, sky: 0x8fd6ff, prop: 'oak' },
  { name: '사바나',   icon: '☀️', from: 60,   floor: [0xf6cf55, 0xeaa93c], top: 0xbfe23d, dirt: 0x9a5a35, sky: 0x9fdcff, prop: 'acacia' },
  { name: '사막',     icon: '🌵', from: 140,  floor: [0xf6dfa8, 0xebcc8d], top: 0xf0d79c, dirt: 0xc98f58, sky: 0xbfe6ff, prop: 'cactus' },
  { name: '정글',     icon: '🌴', from: 250,  floor: [0x46b85e, 0x39a24f], top: 0x2fc552, dirt: 0x6b4a2b, sky: 0x86d0ff, prop: 'palm' },
  { name: '설원',     icon: '❄️', from: 400,  floor: [0xf4f9ff, 0xdce9f8], top: 0xffffff, dirt: 0x8796ad, sky: 0xcfe6ff, prop: 'snowpine' },
  { name: '화산',     icon: '🌋', from: 600,  floor: [0x5e3c34, 0x4b2f2a], top: 0x3d2b2a, dirt: 0x2f2222, sky: 0xff9a6b, prop: 'rock' },
  { name: '수정 동굴', icon: '💎', from: 850,  floor: [0x7356c4, 0x6045ad], top: 0xa688ff, dirt: 0x3b2c66, sky: 0x6a5acd, prop: 'crystal' },
  { name: '별빛 하늘', icon: '✨', from: 1150, floor: [0x24306a, 0x2f3f86], top: 0xbdc8ff, dirt: 0x1b2042, sky: 0x1a1f4a, prop: 'star' },
  // ↓ 추가 구역: 순서를 바꾸면 동물 수익(구역 번호 기준)이 바뀌므로 항상 뒤에 추가할 것
  { name: '늪지',     icon: '🐊', from: 1500, floor: [0x5a8f4a, 0x4c7d3f], top: 0x6aa84f, dirt: 0x3a2c1f, sky: 0x9fc6a0, prop: 'mushroom' },
  { name: '구름 산맥', icon: '⛰️', from: 1950, floor: [0xb9c6d6, 0xa5b4c7], top: 0xf2f7ff, dirt: 0x5f6b7d, sky: 0xa9d4ff, prop: 'peak' },
  { name: '고대 유적', icon: '🗿', from: 2450, floor: [0xd8b878, 0xc8a763], top: 0xe9d29a, dirt: 0x7a5a32, sky: 0xf2c88a, prop: 'pillar' },
  { name: '사탕 왕국', icon: '🍭', from: 3000, floor: [0xffb3d9, 0xff9ac9], top: 0xfff0f8, dirt: 0xc75a95, sky: 0xffcdea, prop: 'lollipop' },
];

export function zoneIndexAt(dist) {
  let idx = 0;
  for (let i = 0; i < ZONES.length; i++) if (dist >= ZONES[i].from) idx = i;
  return idx;
}
export function zoneEnd(i) {
  return ZONES[i + 1]?.from ?? LANE_END;
}
/** 구역 안에서 얼마나 깊이 들어갔는지 (0~1) */
export function depthInZone(dist) {
  const i = zoneIndexAt(dist);
  const a = ZONES[i].from;
  return Math.min(1, Math.max(0, (dist - a) / (zoneEnd(i) - a)));
}

/* ───────── 등급 ───────── */
export const RARITIES = [
  { name: '일반', color: '#c9d1d9' },
  { name: '희귀', color: '#4fb3ff' },
  { name: '에픽', color: '#b46bff' },
  { name: '전설', color: '#ffc531' },
];

/* ───────── 동물 (구역당 4종, rank 0~3) ─────────
 * kind: quad(네발) / bird(새) / biped(서있는 동물)
 * 모델 옵션: body [가로,높이,세로], leg 다리 길이, neck 목 길이, head 머리 크기,
 *            ears, tail, extras(추가 부위)
 */
const A = (zone, rank, id, name, model) => ({ zone, rank, id, name, ...model });

export const ANIMALS = [
  // 숲
  A(0, 0, 'bunny', '토끼', { kind: 'quad', color: 0xf3efe9, color2: 0xffc2cf, body: [1.0, 0.8, 0.8], leg: 0.3, head: 0.7, ears: 'long', tail: 'puff' }),
  A(0, 1, 'frog', '개구리', { kind: 'quad', color: 0x58c04a, color2: 0xd6f3a5, body: [1.0, 0.6, 1.0], leg: 0.2, head: 0.75, ears: 'eyes', tail: 'none' }),
  A(0, 2, 'fox', '여우', { kind: 'quad', color: 0xf08a2c, color2: 0xffffff, body: [1.4, 0.8, 0.7], leg: 0.6, head: 0.7, ears: 'up', tail: 'fluffy' }),
  A(0, 3, 'deer', '사슴', { kind: 'quad', color: 0xb27443, color2: 0xf4e1c4, body: [1.6, 0.9, 0.7], leg: 1.1, neck: 0.5, head: 0.65, ears: 'up', tail: 'short', extras: ['antlers', 'spots'] }),
  // 사바나
  A(1, 0, 'meerkat', '미어캣', { kind: 'biped', color: 0xd6aa6e, color2: 0xf3dcb4, body: [0.6, 1.1, 0.55], leg: 0.3, head: 0.55, ears: 'round', tail: 'long' }),
  A(1, 1, 'zebra', '얼룩말', { kind: 'quad', color: 0xf5f5f5, color2: 0x222222, body: [1.7, 1.0, 0.8], leg: 1.1, neck: 0.4, head: 0.7, ears: 'up', tail: 'short', extras: ['stripes', 'mane'] }),
  A(1, 2, 'giraffe', '기린', { kind: 'quad', color: 0xf2c04a, color2: 0x9b5a22, body: [1.6, 1.0, 0.8], leg: 1.6, neck: 2.2, head: 0.6, ears: 'up', tail: 'short', extras: ['spots', 'ossicones'] }),
  A(1, 3, 'lion', '사자', { kind: 'quad', color: 0xe3a64b, color2: 0x8a4e1c, body: [1.8, 1.0, 0.9], leg: 0.9, head: 0.85, ears: 'round', tail: 'long', extras: ['bigmane'] }),
  // 사막
  A(2, 0, 'lizard', '도마뱀', { kind: 'quad', color: 0xc9b25a, color2: 0x8a7a3a, body: [1.4, 0.4, 0.6], leg: 0.2, head: 0.5, ears: 'none', tail: 'long' }),
  A(2, 1, 'fennec', '사막여우', { kind: 'quad', color: 0xf3d7a6, color2: 0xffffff, body: [1.1, 0.7, 0.6], leg: 0.5, head: 0.65, ears: 'big', tail: 'fluffy' }),
  A(2, 2, 'camel', '낙타', { kind: 'quad', color: 0xc99a5b, color2: 0xa87a42, body: [1.8, 1.0, 0.9], leg: 1.4, neck: 0.9, head: 0.6, ears: 'round', tail: 'short', extras: ['hump'] }),
  A(2, 3, 'vulture', '독수리', { kind: 'bird', color: 0x5a3a28, color2: 0xf3efe0, body: [1.2, 1.0, 0.9], leg: 0.4, head: 0.55, extras: ['crest'] }),
  // 정글
  A(3, 0, 'parrot', '앵무새', { kind: 'bird', color: 0xe8312f, color2: 0x2f7be8, body: [0.9, 0.9, 0.7], leg: 0.3, head: 0.55 }),
  A(3, 1, 'monkey', '원숭이', { kind: 'biped', color: 0x7a4a2a, color2: 0xe8c39a, body: [0.8, 1.0, 0.6], leg: 0.5, head: 0.7, ears: 'round', tail: 'long' }),
  A(3, 2, 'leopard', '표범', { kind: 'quad', color: 0xf2b84a, color2: 0x3a2a1a, body: [1.8, 0.8, 0.7], leg: 0.8, head: 0.7, ears: 'round', tail: 'long', extras: ['spots'] }),
  A(3, 3, 'elephant', '코끼리', { kind: 'quad', color: 0x9aa3ad, color2: 0xf5f0e6, body: [2.2, 1.6, 1.4], leg: 1.0, head: 1.1, ears: 'elephant', tail: 'short', extras: ['trunk', 'tusks'] }),
  // 설원
  A(4, 0, 'penguin', '펭귄', { kind: 'biped', color: 0x26303a, color2: 0xffffff, body: [0.8, 1.1, 0.7], leg: 0.2, head: 0.6, ears: 'none', tail: 'none', extras: ['beak'] }),
  A(4, 1, 'arcticfox', '북극여우', { kind: 'quad', color: 0xffffff, color2: 0xdfe8f2, body: [1.3, 0.8, 0.7], leg: 0.55, head: 0.65, ears: 'up', tail: 'fluffy' }),
  A(4, 2, 'reindeer', '순록', { kind: 'quad', color: 0x8a5d3b, color2: 0xf1e6d6, body: [1.7, 1.0, 0.8], leg: 1.1, neck: 0.5, head: 0.65, ears: 'up', tail: 'short', extras: ['antlers', 'rednose'] }),
  A(4, 3, 'polarbear', '북극곰', { kind: 'quad', color: 0xf7f7f2, color2: 0x1d1d1d, body: [2.0, 1.4, 1.2], leg: 0.9, head: 0.9, ears: 'round', tail: 'short' }),
  // 화산
  A(5, 0, 'salamander', '불도마뱀', { kind: 'quad', color: 0xff5a1f, color2: 0xffd23f, body: [1.4, 0.45, 0.6], leg: 0.25, head: 0.55, ears: 'none', tail: 'long', extras: ['glow'] }),
  A(5, 1, 'lavaturtle', '용암 거북', { kind: 'quad', color: 0x5a6b3a, color2: 0xff6a1f, body: [1.4, 0.7, 1.2], leg: 0.3, head: 0.5, ears: 'none', tail: 'short', extras: ['shell', 'glow'] }),
  A(5, 2, 'firebird', '불새', { kind: 'bird', color: 0xff4a1a, color2: 0xffd23f, body: [1.1, 1.0, 0.8], leg: 0.4, head: 0.55, extras: ['crest', 'glow'] }),
  A(5, 3, 'babydragon', '새끼 용', { kind: 'quad', color: 0xc2185b, color2: 0xffb74d, body: [1.6, 1.0, 0.9], leg: 0.7, neck: 0.5, head: 0.8, ears: 'none', tail: 'long', extras: ['wings', 'horns', 'glow'] }),
  // 수정 동굴
  A(6, 0, 'crystalbat', '수정 박쥐', { kind: 'bird', color: 0x5b3f9e, color2: 0xc7b3ff, body: [0.8, 0.8, 0.7], leg: 0.2, head: 0.55, extras: ['batears', 'glow'] }),
  A(6, 1, 'crystaldeer', '수정 사슴', { kind: 'quad', color: 0xb9a7ff, color2: 0xffffff, body: [1.6, 0.9, 0.7], leg: 1.1, neck: 0.5, head: 0.65, ears: 'up', tail: 'short', extras: ['crystalhorns', 'glow'] }),
  A(6, 2, 'crystalwolf', '수정 늑대', { kind: 'quad', color: 0x6f7fd8, color2: 0xd9e1ff, body: [1.7, 0.9, 0.8], leg: 0.9, head: 0.75, ears: 'up', tail: 'fluffy', extras: ['crystalback', 'glow'] }),
  A(6, 3, 'golem', '수정 골렘', { kind: 'biped', color: 0x7e6bb8, color2: 0xe0d4ff, body: [1.8, 1.8, 1.2], leg: 0.8, head: 0.9, ears: 'none', tail: 'none', extras: ['crystalback', 'glow'] }),
  // 별빛 하늘
  A(7, 0, 'starbunny', '별 토끼', { kind: 'quad', color: 0xfff3b0, color2: 0xa9b8ff, body: [1.0, 0.8, 0.8], leg: 0.3, head: 0.7, ears: 'long', tail: 'puff', extras: ['glow', 'halo'] }),
  A(7, 1, 'moonowl', '달 부엉이', { kind: 'bird', color: 0x9aa6d6, color2: 0xfff6c8, body: [1.0, 1.1, 0.9], leg: 0.3, head: 0.75, extras: ['owlears', 'glow'] }),
  A(7, 2, 'galaxylion', '은하 사자', { kind: 'quad', color: 0x3a2f8a, color2: 0xff7af0, body: [1.8, 1.0, 0.9], leg: 0.9, head: 0.85, ears: 'round', tail: 'long', extras: ['bigmane', 'glow'] }),
  A(7, 3, 'cosmicdragon', '우주 용', { kind: 'quad', color: 0x1b1f5a, color2: 0x7af0ff, body: [2.0, 1.1, 1.0], leg: 0.8, neck: 0.7, head: 0.85, ears: 'none', tail: 'long', extras: ['wings', 'horns', 'glow', 'halo'] }),
  // 늪지
  A(8, 0, 'otter', '수달', { kind: 'quad', color: 0x8a6a4a, color2: 0xd9c3a0, body: [1.5, 0.6, 0.6], leg: 0.3, head: 0.6, ears: 'round', tail: 'long' }),
  A(8, 1, 'heron', '왜가리', { kind: 'bird', color: 0x9fb3c8, color2: 0xffffff, body: [0.9, 1.2, 0.7], leg: 0.9, head: 0.5, extras: ['crest'] }),
  A(8, 2, 'crocodile', '악어', { kind: 'quad', color: 0x4f8a3a, color2: 0xe8e2a0, body: [2.4, 0.5, 0.8], leg: 0.2, head: 0.8, ears: 'none', tail: 'long' }),
  A(8, 3, 'hippo', '하마', { kind: 'quad', color: 0x8a7fa0, color2: 0xffb5c5, body: [2.1, 1.3, 1.3], leg: 0.5, head: 1.0, ears: 'round', tail: 'short', extras: ['tusks'] }),
  // 구름 산맥
  A(9, 0, 'marmot', '마멋', { kind: 'quad', color: 0xb08a5a, color2: 0xf0dcb8, body: [1.2, 0.7, 0.7], leg: 0.25, head: 0.6, ears: 'round', tail: 'short' }),
  A(9, 1, 'goat', '산양', { kind: 'quad', color: 0xf0ede4, color2: 0x9a8a70, body: [1.4, 0.9, 0.7], leg: 0.9, head: 0.6, ears: 'up', tail: 'short', extras: ['horns'] }),
  A(9, 2, 'snowleopard', '눈표범', { kind: 'quad', color: 0xdfe3e8, color2: 0x4a4f58, body: [1.9, 0.8, 0.7], leg: 0.8, head: 0.7, ears: 'round', tail: 'long', extras: ['spots'] }),
  A(9, 3, 'yak', '야크', { kind: 'quad', color: 0x3b2f2a, color2: 0xf0e6d0, body: [2.0, 1.3, 1.1], leg: 0.7, head: 0.8, ears: 'round', tail: 'short', extras: ['horns', 'mane'] }),
  // 고대 유적
  A(10, 0, 'ruincat', '유적 고양이', { kind: 'quad', color: 0x2a2a35, color2: 0xffd23f, body: [1.1, 0.8, 0.7], leg: 0.5, head: 0.7, ears: 'up', tail: 'long' }),
  A(10, 1, 'cobra', '코브라', { kind: 'quad', color: 0x3f8a5a, color2: 0xffd23f, body: [2.2, 0.35, 0.4], leg: 0.05, head: 0.55, ears: 'none', tail: 'long' }),
  A(10, 2, 'mummy', '미라', { kind: 'biped', color: 0xe8dcc0, color2: 0xc9b88a, body: [0.9, 1.4, 0.7], leg: 0.8, head: 0.7, ears: 'none', tail: 'none', extras: ['stripes'] }),
  A(10, 3, 'sphinx', '스핑크스', { kind: 'quad', color: 0xe0c080, color2: 0x3a6fd8, body: [2.0, 1.0, 1.0], leg: 0.6, head: 1.0, ears: 'round', tail: 'long', extras: ['bigmane', 'wings'] }),
  // 사탕 왕국
  A(11, 0, 'gummybear', '젤리 곰', { kind: 'biped', color: 0xff5a8a, color2: 0xff9ab8, body: [0.9, 1.1, 0.8], leg: 0.3, head: 0.8, ears: 'round', tail: 'none', extras: ['glow'] }),
  A(11, 1, 'unicorn', '유니콘', { kind: 'quad', color: 0xffffff, color2: 0xff7af0, body: [1.6, 0.9, 0.7], leg: 1.1, neck: 0.5, head: 0.65, ears: 'up', tail: 'fluffy', extras: ['horns', 'mane'] }),
  A(11, 2, 'marshsheep', '마시멜로 양', { kind: 'quad', color: 0xfff0f5, color2: 0xffb3d1, body: [1.7, 1.2, 1.2], leg: 0.5, head: 0.7, ears: 'round', tail: 'puff', extras: ['spots'] }),
  A(11, 3, 'rainbowdragon', '무지개 용', { kind: 'quad', color: 0xff5af0, color2: 0x5affd8, body: [2.2, 1.2, 1.0], leg: 0.8, neck: 0.7, head: 0.9, ears: 'none', tail: 'long', extras: ['wings', 'horns', 'glow', 'halo'] }),
];

export const animalById = Object.fromEntries(ANIMALS.map((a) => [a.id, a]));

const RANK_MULT = [1, 2.5, 6, 15];
/** 기본 초당 수익 */
export function baseIncome(def) {
  return Math.max(1, Math.round(7 ** def.zone * RANK_MULT[def.rank]));
}

/* ───────── 먹이 (한 번 사면 계속 사용) ───────── */
export const FOODS = [
  { id: 'carrot', name: '당근', price: 0, tier: 0 },
  { id: 'apple', name: '사과', price: 50, tier: 1 },
  { id: 'banana', name: '바나나', price: 400, tier: 2 },
  { id: 'cheese', name: '치즈', price: 3000, tier: 3 },
  { id: 'melon', name: '수박', price: 25000, tier: 4 },
  { id: 'bread', name: '식빵', price: 200000, tier: 5 },
  { id: 'cake', name: '케이크', price: 1.6e6, tier: 6 },
  { id: 'sushi', name: '초밥', price: 1.3e7, tier: 7 },
  { id: 'steak', name: '스테이크', price: 1.1e8, tier: 8 },
  { id: 'starcandy', name: '별사탕', price: 1e9, tier: 9 },
  { id: 'pizza', name: '피자', price: 8e9, tier: 10 },
  { id: 'icecream', name: '아이스크림', price: 6.4e10, tier: 11 },
  { id: 'lobster', name: '랍스터', price: 5e11, tier: 12 },
  { id: 'goldapple', name: '황금 사과', price: 4e12, tier: 13 },
];

/* ───────── 철봉 (훈련 장비, 단계마다 반복당 경험치 2배) ───────── */
export const BARS = [
  { name: '나무 철봉', price: 0, xp: 1, color: 0x9b6a3c },
  { name: '돌 철봉', price: 200, xp: 2, color: 0x8d8d8d },
  { name: '구리 철봉', price: 1500, xp: 4, color: 0xd9844a },
  { name: '강철 철봉', price: 10000, xp: 8, color: 0xc9d3dc },
  { name: '황금 철봉', price: 80000, xp: 16, color: 0xffc531 },
  { name: '다이아 철봉', price: 600000, xp: 32, color: 0x7ef0ff },
  { name: '수정 철봉', price: 5e6, xp: 64, color: 0xa47bff },
  { name: '용암 철봉', price: 4e7, xp: 128, color: 0xff5a1f },
  { name: '은하 철봉', price: 3e8, xp: 256, color: 0x5b6bff },
  { name: '무한 철봉', price: 2.5e9, xp: 512, color: 0xff7af0 },
  { name: '오로라 철봉', price: 2e10, xp: 1024, color: 0x5affb0 },
  { name: '번개 철봉', price: 1.6e11, xp: 2048, color: 0xfff04a },
  { name: '무지개 철봉', price: 1.3e12, xp: 4096, color: 0xff6ad5 },
  { name: '신의 철봉', price: 1e13, xp: 8192, color: 0xfffdf0 },
];

export const TRAIN = {
  repInterval: 0.5,   // 0.5초마다 1회
  bonusEvery: [4, 6], // 보너스 팝업 간격(초)
  bonusReps: 10,      // 보너스 클릭 시 추가 반복 횟수
};

/** 레벨 업에 필요한 경험치 */
export function xpForNext(level) {
  return Math.ceil(5 * 1.022 ** level + 2 * level);
}

/* ───────── 던지기 ───────── */
export const THROW = {
  meterMax: 20,     // 게이지 최대 보너스 파워
  meterPeriod: 1.1, // 게이지가 끝까지 오르는 시간(초)
};
/** 던지는 힘 → 거리(m) */
export function throwDistance(power) {
  return Math.min(LANE_END - 5, 2 + power * 1.6);
}

/* ───────── 크기 / 변이 (확률은 행운 1배 기준) ───────── */
export const SIZES = [
  { name: '보통', mult: 1, scale: 1, chance: 0 },
  { name: '큰', mult: 1.5, scale: 1.25, chance: 0.12 },
  { name: '거대', mult: 2.5, scale: 1.55, chance: 0.045 },
  { name: '초거대', mult: 5, scale: 1.9, chance: 0.013 },
  { name: '무한', mult: 12, scale: 2.4, chance: 0.002 },
];

export const MUTATIONS = [
  { id: null, name: '', mult: 1, chance: 0 },
  { id: 'gold', name: '골드', mult: 1.5, chance: 0.13, color: 0xffd23f },
  { id: 'diamond', name: '다이아', mult: 2.5, chance: 0.05, color: 0x8ff3ff },
  { id: 'emerald', name: '에메랄드', mult: 4, chance: 0.025, color: 0x34e07a },
  { id: 'ruby', name: '루비', mult: 8, chance: 0.01, color: 0xff2e55 },
  { id: 'rainbow', name: '무지개', mult: 16, chance: 0.005, color: 0xffffff },
];

/* ───────── 기지 ───────── */
export const PLOT = { startSlots: 6, slotsPerUpgrade: 2, maxSlots: 30 };
export function plotUpgradeCost(slots) {
  const k = (slots - PLOT.startSlots) / PLOT.slotsPerUpgrade;
  return Math.round(500 * 6 ** k);
}
export const SELL_MULT = 20; // 판매가 = 초당 수익 × 20
export const OFFLINE_CAP_SEC = 12 * 3600;

/** 구역 도감 완성 보상 */
export function indexReward(zone) {
  return baseIncome(ANIMALS.find((a) => a.zone === zone && a.rank === 3)) * 300;
}

/* ───────── 숫자 표기 ───────── */
const UNITS = ['', 'K', 'M', 'B', 'T', 'Qa', 'Qi', 'Sx'];
export function fmt(n) {
  n = Math.floor(n);
  if (n < 1000) return String(n);
  let u = 0;
  let v = n;
  while (v >= 1000 && u < UNITS.length - 1) { v /= 1000; u++; }
  return (v >= 100 ? v.toFixed(0) : v >= 10 ? v.toFixed(1) : v.toFixed(2)).replace(/\.0+$/, '') + UNITS[u];
}
