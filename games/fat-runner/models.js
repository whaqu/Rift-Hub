/**
 * 먹자골목 런 — 캐릭터 / 소품 모델 (전부 코드로 만든 절차적 모델)
 *
 *  - buildRunner : 뚱뚱한 주인공 / 뒤쫓는 주방장 (같은 뼈대, 설정만 다름)
 *  - poseRunner  : 달리기 / 점프 / 구르기 / 비틀 / 쓰러짐 / 대기(손 흔들기) 자세
 *  - 소품        : 푸드 트럭, 포장마차 카트, 박스 더미, 배달 스쿠터, 현수막, 파워업
 *
 * 캐릭터는 로컬 +z 방향을 보도록 만들고, 게임에서는 root.rotation.y = π 로 앞(-z)을 보게 합니다.
 */
import * as THREE from 'three';
import { Bucket, PRIM, MATS, xf, addBurger, burgerGeometry, torusGeo } from './geo.js';
import { atlasRect } from './art.js';

/* ───────── 재질 ───────── */
const matCache = new Map();
function M(hex) {
  if (!matCache.has(hex)) matCache.set(hex, new THREE.MeshLambertMaterial({ color: hex }));
  return matCache.get(hex);
}
function part(prim, hex, pos, scale, parent, rot) {
  // 작은 부품은 폴리곤을 줄인 구로 (저사양 대응)
  if (prim === PRIM.sphHi && Math.max(scale[0], scale[1], scale[2]) < 0.32) prim = PRIM.sph;
  const m = new THREE.Mesh(prim, M(hex));
  m.position.set(...pos);
  m.scale.set(...scale);
  if (rot) m.rotation.set(...rot);
  parent.add(m);
  return m;
}

let burgerMat = null;
export function burgerMesh() {
  if (!burgerMat) burgerMat = new THREE.MeshLambertMaterial({ vertexColors: true });
  return new THREE.Mesh(burgerGeometry(), burgerMat);
}

function backDecal() {
  const c = document.createElement('canvas');
  c.width = 160; c.height = 120;
  const g = c.getContext('2d');
  g.font = '900 64px "Noto Sans KR","Malgun Gothic","Apple SD Gothic Neo",system-ui,sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
  g.strokeStyle = '#7a1710'; g.lineWidth = 12; g.strokeText('먹방', 80, 62);
  g.fillStyle = '#fff3c4'; g.fillText('먹방', 80, 62);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshLambertMaterial({ map: t, transparent: true, alphaTest: 0.2 });
}

/* ───────── 캐릭터 ───────── */
export function buildRunner(cfg = {}) {
  const c = {
    fat: 1, shirt: 0xe8423a, shorts: 0x2f5fb8, skin: 0xf2b98a, hat: 'cap', hatColor: 0xff8a1f,
    shoes: 0xffffff, accent: 0xff4b3a, mustache: false, burger: true, decal: false, ...cfg,
  };
  const f = c.fat;
  const w = 0.42 + 0.3 * f; // 몸통 가로 반지름
  const root = new THREE.Group();
  const pivot = new THREE.Group(); pivot.position.y = 1.15; root.add(pivot);
  const rig = new THREE.Group(); rig.position.y = -1.15; pivot.add(rig);
  const S = PRIM.sphHi;

  // 엉덩이(반바지) + 양쪽 볼기
  part(S, c.shorts, [0, 0.72, 0], [w * 0.98, 0.4, w * 0.88], rig);
  part(S, c.shorts, [-0.27, 0.66, -w * 0.5], [0.34, 0.34, 0.34], rig);
  part(S, c.shorts, [0.27, 0.66, -w * 0.5], [0.34, 0.34, 0.34], rig);

  // 몸통 + 배 (흔들림은 body 그룹)
  const body = new THREE.Group(); body.position.y = 1.0; rig.add(body);
  part(S, c.shirt, [0, 0.28, 0], [w, 0.62, w * 0.92], body);
  const belly = part(S, c.shirt, [0, -0.08, w * 0.34], [w * 0.93, 0.52, w * 0.9], body);
  let skinPatch = null;
  if (f >= 0.9) {
    skinPatch = part(S, c.skin, [0, -0.31, w * 1.0], [0.4, 0.2, 0.2], body);   // 옷이 짧아 드러난 배
    part(S, 0x7a3b2a, [0, -0.31, w * 1.0 + 0.19], [0.035, 0.035, 0.02], body);  // 배꼽
  }
  // 옷 목둘레
  part(PRIM.sph, c.accent, [0, 0.82, 0.05], [0.3, 0.1, 0.3], body);
  if (c.decal) {
    const d = new THREE.Mesh(new THREE.PlaneGeometry(0.66, 0.5), backDecal());
    d.position.set(0, 0.36, -w * 0.92 - 0.012); d.rotation.y = Math.PI; body.add(d);
  }

  // 머리
  const head = new THREE.Group(); head.position.set(0, 1.85, 0.03); rig.add(head);
  part(S, c.skin, [0, 0.25, 0], [0.5, 0.47, 0.48], head);                // 얼굴
  part(S, c.skin, [0, 0.0, 0.1], [0.42, 0.28, 0.4], head);               // 이중턱
  part(PRIM.sph, 0xff9a8a, [-0.33, 0.14, 0.34], [0.14, 0.11, 0.08], head); // 볼터치
  part(PRIM.sph, 0xff9a8a, [0.33, 0.14, 0.34], [0.14, 0.11, 0.08], head);
  [-1, 1].forEach((s) => {
    part(PRIM.sph, 0xffffff, [s * 0.17, 0.32, 0.43], [0.1, 0.12, 0.05], head);
    part(PRIM.sph, 0x1a1420, [s * 0.17, 0.32, 0.47], [0.055, 0.075, 0.03], head);
    part(PRIM.sph, 0xffffff, [s * 0.17 + 0.02, 0.35, 0.495], [0.02, 0.02, 0.01], head);
    part(PRIM.box, 0x3a2418, [s * 0.17, 0.47, 0.44], [0.15, 0.035, 0.03], head, [0, 0, -s * 0.22]);
    part(PRIM.sph, c.skin, [s * 0.5, 0.24, 0], [0.08, 0.12, 0.06], head);   // 귀
    part(PRIM.sph, 0x3a2418, [s * 0.42, 0.4, -0.12], [0.1, 0.14, 0.2], head); // 구레나룻
  });
  part(PRIM.sph, 0xf0a285, [0, 0.19, 0.5], [0.09, 0.08, 0.08], head);       // 코
  part(PRIM.sph, 0x5a1414, [0, 0.03, 0.47], [0.17, 0.09, 0.05], head);      // 벌린 입
  part(PRIM.sph, 0xff7b8a, [0, 0.0, 0.49], [0.09, 0.04, 0.03], head);       // 혀
  part(PRIM.box, 0xffffff, [0, 0.075, 0.5], [0.13, 0.025, 0.02], head);     // 치아
  if (c.mustache) {
    part(PRIM.sph, 0x3a2418, [-0.1, 0.12, 0.5], [0.13, 0.05, 0.05], head, [0, 0, 0.35]);
    part(PRIM.sph, 0x3a2418, [0.1, 0.12, 0.5], [0.13, 0.05, 0.05], head, [0, 0, -0.35]);
  }
  if (c.hat === 'cap') {
    part(PRIM.dome, c.hatColor, [0, 0.44, 0], [0.53, 0.42, 0.51], head);     // 뒤로 쓴 모자
    part(PRIM.sph, c.hatColor, [0, 0.855, 0], [0.06, 0.05, 0.06], head);
    part(PRIM.sph, c.hatColor, [0, 0.4, -0.52], [0.31, 0.035, 0.3], head, [0.12, 0, 0]); // 챙(뒤쪽)
    part(PRIM.cyl, 0xffffff, [0, 0.46, 0], [0.535, 0.05, 0.515], head);         // 흰 띠
  } else if (c.hat === 'chef') {
    part(PRIM.cyl, 0xffffff, [0, 0.62, 0], [0.36, 0.22, 0.36], head);
    part(PRIM.cyl, 0xe9e9ee, [0, 0.52, 0], [0.37, 0.05, 0.37], head);
    part(PRIM.sph, 0xffffff, [0, 0.95, 0], [0.47, 0.34, 0.47], head);
    part(PRIM.sph, 0xffffff, [-0.28, 0.82, 0], [0.22, 0.2, 0.22], head);
    part(PRIM.sph, 0xffffff, [0.28, 0.82, 0], [0.22, 0.2, 0.22], head);
  }

  // 팔
  const arms = [-1, 1].map((s) => {
    const a = new THREE.Group(); a.position.set(s * (w + 0.04), 1.4, 0); rig.add(a);
    part(PRIM.sph, c.shirt, [0, -0.04, 0], [0.28, 0.27, 0.28], a);
    part(PRIM.cyl, c.skin, [0, -0.3, 0], [0.15, 0.34, 0.15], a);
    part(PRIM.cyl, c.skin, [0, -0.56, 0], [0.14, 0.3, 0.14], a);
    part(PRIM.sph, c.skin, [0, -0.77, 0], [0.17, 0.17, 0.17], a);
    return a;
  });
  let heldBurger = null;
  if (c.burger) {
    heldBurger = burgerMesh();
    heldBurger.scale.setScalar(0.5);
    heldBurger.position.set(0, -0.93, 0.1);
    heldBurger.rotation.set(0.5, 0, 0);
    arms[1].add(heldBurger);
  }

  // 다리
  const legs = [-1, 1].map((s) => {
    const l = new THREE.Group(); l.position.set(s * 0.3, 0.9, 0); rig.add(l);
    part(PRIM.cyl, c.shorts, [0, -0.2, 0], [0.28, 0.36, 0.28], l);
    part(PRIM.cyl, c.skin, [0, -0.52, 0], [0.17, 0.3, 0.17], l);
    part(PRIM.cyl, 0xffffff, [0, -0.66, 0], [0.19, 0.1, 0.19], l);                 // 양말
    part(S, c.shoes, [0, -0.75, 0.1], [0.25, 0.16, 0.38], l);                      // 신발
    part(PRIM.sph, c.accent, [0, -0.78, 0.36], [0.17, 0.1, 0.1], l);               // 앞코
    part(S, 0xd9cfc0, [0, -0.88, 0.09], [0.255, 0.05, 0.4], l);                    // 밑창
    return l;
  });

  return {
    root, pivot, rig,
    parts: { body, belly, head, skinPatch, armL: arms[0], armR: arms[1], legL: legs[0], legR: legs[1], heldBurger },
    base: { bellyY: belly.position.y },
  };
}

/**
 * 자세 갱신
 * mode: 'run' | 'jump' | 'roll' | 'stumble' | 'dead' | 'idle'
 * a: { phase, t, vy, roll, sink }
 */
export function poseRunner(R, mode, a) {
  const { body, belly, head, armL, armR, legL, legR } = R.parts;
  const { pivot, rig } = R;
  pivot.position.y = 1.15; pivot.rotation.set(0, 0, 0);
  rig.position.y = -1.15;
  body.scale.set(1, 1, 1); body.rotation.set(0, 0, 0);
  head.rotation.set(0, 0, 0);
  legL.rotation.set(0, 0, 0); legR.rotation.set(0, 0, 0);
  armL.rotation.set(0, 0, -0.3); armR.rotation.set(0, 0, 0.3);
  belly.position.y = R.base.bellyY;

  const p = a.phase || 0;
  if (mode === 'run') {
    const s = Math.sin(p);
    legL.rotation.x = s * 0.95; legR.rotation.x = -s * 0.95;
    armL.rotation.x = -s * 0.85; armR.rotation.x = s * 0.85 - 0.25;
    rig.position.y = -1.15 + Math.abs(Math.cos(p)) * 0.1;
    body.scale.y = 1 + Math.sin(p * 2) * 0.035;
    body.scale.x = 1 - Math.sin(p * 2) * 0.02;
    body.rotation.z = Math.sin(p) * 0.06;                       // 뒤뚱뒤뚱
    belly.position.y = R.base.bellyY + Math.sin(p * 2 - 0.9) * 0.05; // 출렁
    head.rotation.z = -Math.sin(p) * 0.05;
    head.rotation.x = Math.sin(p * 2) * 0.03;
    pivot.rotation.x = 0.08;
  } else if (mode === 'jump') {
    const up = (a.vy || 0) > 0;
    legL.rotation.x = up ? -0.7 : 0.35; legR.rotation.x = up ? 0.4 : -0.5;
    armL.rotation.set(up ? -2.5 : -1.6, 0, -0.7); armR.rotation.set(up ? -2.5 : -1.6, 0, 0.7);
    body.scale.y = up ? 1.06 : 0.97;
    belly.position.y = R.base.bellyY + (up ? -0.05 : 0.07);
    pivot.rotation.x = up ? 0.05 : 0.15;
  } else if (mode === 'roll') {
    pivot.rotation.x = a.roll || 0;
    legL.rotation.x = -1.7; legR.rotation.x = -1.7;
    armL.rotation.set(-1.5, 0, -0.1); armR.rotation.set(-1.5, 0, 0.1);
    body.scale.set(1.05, 0.86, 1.05);
    head.rotation.x = 0.5;
  } else if (mode === 'stumble') {
    const w = Math.sin((a.t || 0) * 26);
    pivot.rotation.x = 0.42 + w * 0.08;
    armL.rotation.set(-2.2 + w * 0.5, 0, -0.9); armR.rotation.set(-2.2 - w * 0.5, 0, 0.9);
    legL.rotation.x = 0.6 + w * 0.4; legR.rotation.x = -0.2 - w * 0.4;
    head.rotation.x = -0.25;
    belly.position.y = R.base.bellyY + w * 0.06;
  } else if (mode === 'dead') {
    const k = Math.min(1, (a.t || 0) * 3.2);
    pivot.rotation.x = k * 1.5;
    pivot.position.y = 1.15 - k * 0.78;
    armL.rotation.set(-2.9 * k, 0, -0.5); armR.rotation.set(-2.9 * k, 0, 0.5);
    legL.rotation.x = 0.4 * k; legR.rotation.x = -0.3 * k;
  } else { // idle: 오른손으로 햄버거를 흔들며 인사
    const t = a.t || 0;
    body.scale.y = 1 + Math.sin(t * 3) * 0.02;
    belly.position.y = R.base.bellyY + Math.sin(t * 3 - 0.6) * 0.035;
    armR.rotation.set(0, 0, 0);
    armR.rotation.x = -2.55 + Math.sin(t * 7) * 0.12;
    armR.rotation.z = 0.7 + Math.sin(t * 7) * 0.18;
    armL.rotation.x = Math.sin(t * 3) * 0.05;
    head.rotation.z = Math.sin(t * 2.2) * 0.07;
    legL.rotation.x = Math.sin(t * 3) * 0.04; legR.rotation.x = -Math.sin(t * 3) * 0.04;
  }
}

/* ───────── 소품 ───────── */
// [본체, 어두운 본체, 포인트]
const TRUCK_COL = [[0xffc83a, 0xd9a21c, 0xe53935], [0xef5350, 0xc0392b, 0xffe082], [0x4aa3f0, 0x2f7dc4, 0xfff3a0], [0x5fc46a, 0x3d9a49, 0xff8a65]];

function roofDecor(b, v) {
  const y0 = 3.08;
  if (v === 0) { // 치킨 다리
    [-0.45, 0.45].forEach((x, i) => {
      b.sph('lit', 0xc8742c, x, y0 + 0.85, -1.05, 0.55, 0.62, 0.5, 0, 0, i ? -0.5 : 0.5);
      b.cyl('lit', 0xf2ead8, x + (i ? 0.45 : -0.45) * 0.55, y0 + 0.35, -1.05, 0.1, 0.55, 0, 0, i ? -0.5 : 0.5);
      b.sph('lit', 0xf2ead8, x + (i ? 0.62 : -0.62) * 0.55, y0 + 0.08, -1.05, 0.15);
    });
  } else if (v === 1) { // 햄버거
    addBurger(b, xf(0, y0 + 0.7, -1.05, 0, 0.3, 0, 2.2));
  } else if (v === 2) { // 라면/떡볶이 그릇
    b.cyl('lit', 0xf4f0e6, 0, y0 + 0.35, -1.05, 0.95, 0.7);
    b.cyl('lit', 0xe53935, 0, y0 + 0.62, -1.05, 0.98, 0.14);
    b.sph('lit', 0xd9402b, 0, y0 + 0.78, -1.05, 0.85, 0.28, 0.85);
    [[-0.3, 0.1], [0.28, -0.15], [0.05, 0.3]].forEach(([x, z]) => b.sph('lit', 0xffe9b0, x, y0 + 1.0, -1.05 + z, 0.2, 0.14, 0.2));
  } else { // 핫도그
    b.cyl('lit', 0xe9a948, 0, y0 + 0.5, -1.05, 0.38, 2.0, Math.PI / 2, 0, 0);
    b.cyl('lit', 0xb23a2a, 0, y0 + 0.7, -1.05, 0.2, 2.25, Math.PI / 2, 0, 0);
    b.sph('lit', 0xb23a2a, 0, y0 + 0.7, -2.18, 0.2); b.sph('lit', 0xb23a2a, 0, y0 + 0.7, 0.08, 0.2);
    b.cyl('lit', 0xffd23a, 0, y0 + 0.92, -1.05, 0.05, 2.1, Math.PI / 2, 0, 0);
  }
}

export function buildTruck(v) {
  const b = new Bucket();
  const [body, dark, accent] = TRUCK_COL[v % 4];
  b.box('lit', 0x25232b, 0, 0.62, 0, 2.0, 0.5, 6.0);                       // 섀시
  b.box('lit', body, 0, 1.95, -1.05, 2.0, 2.1, 3.7);                         // 화물칸
  b.box('lit', dark, 0, 3.03, -1.05, 2.08, 0.1, 3.78);                       // 지붕 테두리
  b.box('lit', body, 0, 1.6, 1.75, 2.0, 1.4, 1.8);                           // 운전석
  b.box('lit', dark, 0, 1.05, 2.7, 1.98, 0.7, 0.8);                          // 보닛
  b.box('lit', dark, 0, 2.38, 1.75, 2.04, 0.08, 1.84);                       // 운전석 지붕
  b.quadColor('glow', 0x9fe0ff, [[-0.85, 1.65, 2.66], [0.85, 1.65, 2.66], [0.85, 2.27, 2.66], [-0.85, 2.27, 2.66]], [0, 0, 1]); // 앞유리
  [-1, 1].forEach((s) => {
    b.sph('glow', 0xfff2a0, s * 0.64, 1.15, 3.08, 0.2, 0.2, 0.1);          // 헤드라이트
    b.sph('lit', accent, s * 0.98, 1.95, 3.0, 0.12, 0.1, 0.08);
    b.box('lit', 0x1b1b20, s * 1.03, 2.0, 2.0, 0.08, 0.5, 0.35);           // 사이드미러
  });
  b.box('lit', 0x1b1b20, 0, 1.0, 3.12, 1.1, 0.35, 0.06);                    // 그릴
  b.box('lit', 0xb0b4bb, 0, 0.72, 3.1, 2.1, 0.22, 0.28);                    // 범퍼
  [[2.1], [-1.9]].forEach(([z]) => [-1, 1].forEach((s) => {
    b.cyl('lit', 0x15151a, s * 1.02, 0.5, z, 0.5, 0.34, 0, 0, Math.PI / 2);
    b.cyl('lit', 0xb0b4bb, s * 1.2, 0.5, z, 0.26, 0.04, 0, 0, Math.PI / 2);
  }));
  // 옆면 그림 (서빙 창, 메뉴판, 가게 이름)
  const rect = atlasRect('truck', v % 4);
  b.quadAtlas(rect, [[1.012, 0.95, 0.8], [1.012, 0.95, -2.9], [1.012, 2.95, -2.9], [1.012, 2.95, 0.8]]);
  b.quadAtlas(rect, [[-1.012, 0.95, -2.9], [-1.012, 0.95, 0.8], [-1.012, 2.95, 0.8], [-1.012, 2.95, -2.9]]);
  const aw = atlasRect('awn', (v % 4) * 2);
  b.quadAtlas(aw, [[1.012, 2.5, -1.0], [1.012, 2.5, -2.7], [1.6, 2.1, -2.7], [1.6, 2.1, -1.0]]);
  b.quadAtlas(aw, [[-1.012, 2.5, -1.0], [-1.012, 2.5, 0.58], [-1.6, 2.1, 0.58], [-1.6, 2.1, -1.0]]);
  // 지붕 장식 + 전구
  roofDecor(b, v % 4);
  for (let i = 0; i < 5; i++) [-1, 1].forEach((s) => b.sph('glow', 0xfff0b0, s * 0.95, 3.17, -2.6 + i * 0.85, 0.07));
  const g = b.build();
  g.userData = { type: 'truck', halfLen: 3.0, halfW: 1.05, h: 3.05 };
  return g;
}

export function buildCart(v = 0) {
  const b = new Bucket();
  if (v === 0) { // 포장마차 카트
    b.box('lit', 0xd94a3a, 0, 0.55, 0, 2.0, 0.7, 0.9);
    b.box('lit', 0xffd23a, 0, 0.62, 0, 2.03, 0.12, 0.93);
    b.box('lit', 0xf5f1e6, 0, 0.94, 0, 2.14, 0.08, 1.04);
    [-1, 1].forEach((s) => { b.cyl('lit', 0x1b1b20, s * 0.95, 0.24, 0.0, 0.24, 0.14, 0, 0, Math.PI / 2); b.cyl('lit', 0xb0b4bb, s * 1.03, 0.24, 0.0, 0.1, 0.03, 0, 0, Math.PI / 2); });
    [-0.5, 0.5].forEach((x) => {
      b.cyl('lit', 0xcfd3d8, x, 1.14, 0, 0.3, 0.34);
      b.dome('lit', 0xb0b4bb, x, 1.31, 0, 0.31, 0.16, 0.31);
      b.sph('lit', 0x333333, x, 1.5, 0, 0.05);
      b.sph('glow', 0xffffff, x + 0.1, 1.7, 0, 0.1, 0.18, 0.1);                       // 김
    });
    b.box('lit', 0xffd23a, 0.0, 1.0, 0.0, 0.6, 0.05, 0.6);
  } else { // 박스 더미
    b.box('lit', 0x2f7bd6, -0.5, 0.36, 0, 0.94, 0.72, 0.92);
    b.box('lit', 0xd9472f, 0.5, 0.36, 0, 0.94, 0.72, 0.92);
    b.box('lit', 0x4cae4f, 0, 1.08, 0, 0.94, 0.72, 0.92);
    [[-0.5, 0.36], [0.5, 0.36], [0, 1.08]].forEach(([x, y]) => {
      b.box('lit', 0x222222, x, y, 0.47, 0.5, 0.1, 0.02);            // 손잡이 구멍
      for (let i = 0; i < 3; i++) b.cyl('lit', 0xfff3c0, x - 0.2 + i * 0.2, y + 0.4, 0.0, 0.08, 0.22);
    });
  }
  const g = b.build();
  g.userData = { type: 'low', halfLen: v === 0 ? 0.6 : 0.55, halfW: 1.0, h: v === 0 ? 1.0 : 1.4 };
  return g;
}

export function buildScooter() {
  const b = new Bucket();
  [-0.85, 0.85].forEach((z) => { b.cyl('lit', 0x15151a, 0, 0.3, z, 0.3, 0.18, 0, 0, Math.PI / 2); b.cyl('lit', 0xb0b4bb, 0, 0.3, z, 0.12, 0.2, 0, 0, Math.PI / 2); });
  b.box('lit', 0x2b2f3a, 0, 0.55, 0.05, 0.42, 0.28, 1.5);
  b.box('lit', 0xe53935, 0, 0.85, 0.5, 0.5, 0.4, 0.55);
  b.box('lit', 0x1b1b20, 0, 0.78, -0.2, 0.45, 0.12, 0.7);                // 안장
  b.box('lit', 0x1b1b20, 0, 1.15, 0.78, 0.9, 0.08, 0.08);                // 핸들
  b.cyl('lit', 0xb0b4bb, 0, 0.95, 0.75, 0.04, 0.5);
  b.sph('glow', 0xfff2a0, 0, 1.05, 0.95, 0.12, 0.12, 0.08);
  b.box('lit', 0xff8a1f, 0, 1.2, -0.62, 0.78, 0.7, 0.78);                // 배달통
  b.box('lit', 0xffffff, 0, 1.2, -0.62, 0.8, 0.14, 0.8);
  b.box('lit', 0xff8a1f, 0, 1.58, -0.62, 0.82, 0.07, 0.82);
  const g = b.build();
  g.userData = { type: 'low', halfLen: 1.0, halfW: 0.55, h: 1.5 };
  return g;
}

export function buildBanner(v = 0) {
  const b = new Bucket();
  [-1, 1].forEach((s) => {
    b.cyl('lit', 0x666a74, s * 1.12, 1.25, 0, 0.07, 2.5);
    b.cyl('lit', 0x3a3d46, s * 1.12, 0.05, 0, 0.2, 0.1);
    b.sph('lit', 0xffd23a, s * 1.12, 2.55, 0, 0.1);
  });
  b.box('lit', 0x666a74, 0, 2.35, 0, 2.3, 0.07, 0.07);                      // 윗가로대
  const rect = atlasRect('banner', v % 4);
  b.quadAtlas(rect, [[-1.08, 1.5, 0], [1.08, 1.5, 0], [1.08, 2.32, 0], [-1.08, 2.32, 0]]);
  // 아래 늘어진 끈
  [-1.0, 1.0].forEach((x) => b.box('lit', 0xd0d0d0, x, 1.45, 0, 0.03, 0.12, 0.03));
  const g = b.build();
  g.userData = { type: 'banner', halfLen: 0.3, halfW: 1.15, h: 2.5, low: 1.5 };
  return g;
}

/** 파워업: 금빛 코인 + 아이콘 (0 자석, 1 점프 신발, 2 점수 x2) */
export function buildPowerup(kind) {
  const b = new Bucket();
  b.cyl('glow', 0xffb02e, 0, 0, 0, 0.62, 0.1, Math.PI / 2, 0, 0);
  const r = atlasRect('icon', kind);
  b.quadAtlas(r, [[-0.58, -0.58, 0.07], [0.58, -0.58, 0.07], [0.58, 0.58, 0.07], [-0.58, 0.58, 0.07]]);
  b.quadAtlas([r[2], r[1], r[0], r[3]], [[-0.58, -0.58, -0.07], [0.58, -0.58, -0.07], [0.58, 0.58, -0.07], [-0.58, 0.58, -0.07]]);
  const g = b.build();
  g.userData = { type: 'powerup', kind };
  return g;
}

export { MATS, torusGeo };
