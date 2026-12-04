/**
 * 블록 스타일 모델 (전부 코드로 생성): 플레이어, 동물, 먹이, 철봉
 * 동물은 앞쪽이 +X 방향.
 */
import * as THREE from 'three';
import { colorMat } from './world.js';

const BLACK = 0x111111;

function box(parent, w, h, d, mat, x, y, z) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  m.castShadow = true;
  parent.add(m);
  return m;
}
/** 회전 축이 위쪽 끝에 있는 부위 (다리/팔 흔들기용) */
function limb(parent, w, h, d, mat, x, y, z) {
  const pivot = new THREE.Group();
  pivot.position.set(x, y, z);
  const m = box(pivot, w, h, d, mat, 0, -h / 2, 0);
  parent.add(pivot);
  pivot.userData.mesh = m;
  return pivot;
}

/* ───────── 플레이어 ───────── */
export function createPlayer() {
  const g = new THREE.Group();
  const skin = colorMat(0xffd23f);
  const shirt = colorMat(0x2f8cff);
  const pants = colorMat(0x26303a);
  const legL = limb(g, 0.55, 1.2, 0.55, pants, 0, 1.2, -0.3);
  const legR = limb(g, 0.55, 1.2, 0.55, pants, 0, 1.2, 0.3);
  const body = new THREE.Group();
  body.position.y = 1.2;
  g.add(body);
  box(body, 0.65, 1.25, 1.2, shirt, 0, 0.62, 0);
  const armL = limb(body, 0.45, 1.15, 0.45, skin, 0, 1.2, -0.83);
  const armR = limb(body, 0.45, 1.15, 0.45, skin, 0, 1.2, 0.83);
  const head = new THREE.Group();
  head.position.y = 1.25;
  body.add(head);
  box(head, 0.85, 0.85, 0.85, skin, 0, 0.45, 0);
  box(head, 0.05, 0.16, 0.12, colorMat(BLACK), 0.43, 0.55, -0.18);
  box(head, 0.05, 0.16, 0.12, colorMat(BLACK), 0.43, 0.55, 0.18);
  box(head, 0.05, 0.08, 0.36, colorMat(BLACK), 0.43, 0.28, 0);
  g.userData = { legL, legR, armL, armR, body };
  return g;
}

/** 걷기/매달리기/던지기 자세 */
export function posePlayer(p, mode, t, speed = 0) {
  const { legL, legR, armL, armR, body } = p.userData;
  body.position.y = 1.2;
  if (mode === 'hang') {
    armL.rotation.set(Math.PI, 0, 0);
    armR.rotation.set(Math.PI, 0, 0);
    const lift = (Math.sin(t * Math.PI * 4) + 1) * 0.25;
    p.position.y = 1.1 + lift;
    legL.rotation.z = legR.rotation.z = 0.2;
    return;
  }
  p.position.y = 0;
  armL.rotation.x = armR.rotation.x = 0;
  if (mode === 'throw') {
    armR.rotation.z = -Math.PI * 0.9 + Math.min(1, t * 4) * Math.PI * 1.3;
    armL.rotation.z = 0.3;
    legL.rotation.z = legR.rotation.z = 0;
    return;
  }
  if (mode === 'aim') {
    armR.rotation.z = -Math.PI * 0.85;
    armL.rotation.z = 0.4;
    legL.rotation.z = legR.rotation.z = 0;
    return;
  }
  const s = speed > 0.1 ? Math.sin(t * 10) * 0.8 : 0;
  legL.rotation.z = s;
  legR.rotation.z = -s;
  armL.rotation.z = -s * 0.8;
  armR.rotation.z = s * 0.8;
}

/* ───────── 철봉 ───────── */
export function createBar(color) {
  const g = new THREE.Group();
  const mat = new THREE.MeshLambertMaterial({ color });
  box(g, 0.7, 5, 0.7, mat, 0, 2.5, -1.9);
  box(g, 0.7, 5, 0.7, mat, 0, 2.5, 1.9);
  box(g, 0.35, 0.35, 4.4, mat, 0, 4.7, 0);
  box(g, 1.6, 0.3, 1.6, mat, 0, 0.15, -1.9);
  box(g, 1.6, 0.3, 1.6, mat, 0, 0.15, 1.9);
  g.userData.mat = mat;
  return g;
}

/* ───────── 먹이 ───────── */
export function createFood(id) {
  const g = new THREE.Group();
  const M = (c, e = 0) => colorMat(c, e);
  switch (id) {
    case 'carrot':
      box(g, 0.5, 0.5, 0.5, M(0xff8a1f), 0, 0, 0);
      box(g, 0.35, 0.4, 0.35, M(0xff8a1f), -0.4, 0, 0);
      box(g, 0.2, 0.3, 0.2, M(0xff8a1f), -0.7, 0, 0);
      box(g, 0.3, 0.4, 0.15, M(0x3fbf3a), 0.4, 0.15, 0);
      break;
    case 'apple':
      box(g, 0.7, 0.65, 0.7, M(0xe53935), 0, 0, 0);
      box(g, 0.1, 0.3, 0.1, M(0x6b4423), 0, 0.45, 0);
      box(g, 0.3, 0.12, 0.18, M(0x3fbf3a), 0.15, 0.5, 0);
      break;
    case 'banana':
      box(g, 0.3, 0.3, 0.6, M(0xfdd835), 0, 0, 0);
      box(g, 0.3, 0.3, 0.5, M(0xfdd835), 0, 0.15, 0.45);
      box(g, 0.3, 0.3, 0.5, M(0xfdd835), 0, 0.15, -0.45);
      break;
    case 'cheese':
      box(g, 0.9, 0.55, 0.7, M(0xffd54a), 0, 0, 0);
      box(g, 0.2, 0.2, 0.05, M(0xe0a92a), 0.15, 0.05, 0.34);
      break;
    case 'melon':
      box(g, 0.9, 0.5, 0.25, M(0x2e9a3a), 0, 0, 0);
      box(g, 0.8, 0.4, 0.27, M(0xff4d5e), 0, 0.08, 0);
      break;
    case 'bread':
      box(g, 0.8, 0.7, 0.3, M(0xf1d29a), 0, 0, 0);
      box(g, 0.9, 0.2, 0.32, M(0xb8742f), 0, 0.4, 0);
      break;
    case 'cake':
      box(g, 0.8, 0.4, 0.8, M(0xffc2d6), 0, 0, 0);
      box(g, 0.82, 0.12, 0.82, M(0xffffff), 0, 0.25, 0);
      box(g, 0.2, 0.2, 0.2, M(0xe53935), 0, 0.42, 0);
      break;
    case 'sushi':
      box(g, 0.8, 0.3, 0.4, M(0xffffff), 0, 0, 0);
      box(g, 0.85, 0.15, 0.42, M(0xff7043), 0, 0.22, 0);
      break;
    case 'steak':
      box(g, 0.9, 0.25, 0.65, M(0x8a3b2a), 0, 0, 0);
      box(g, 0.15, 0.6, 0.15, M(0xf5f0e6), 0.5, 0.1, 0);
      break;
    case 'pizza':
      box(g, 0.9, 0.15, 0.9, M(0xf2c26b), 0, 0, 0);
      box(g, 0.78, 0.08, 0.78, M(0xe84a3a), 0, 0.1, 0);
      box(g, 0.2, 0.1, 0.2, M(0xffe9a8), 0.15, 0.17, 0.1);
      box(g, 0.16, 0.1, 0.16, M(0x7a1f1f), -0.2, 0.17, -0.15);
      break;
    case 'icecream':
      box(g, 0.4, 0.5, 0.4, M(0xe0b070), 0, -0.3, 0);
      box(g, 0.6, 0.4, 0.6, M(0xffb3d9), 0, 0.1, 0);
      box(g, 0.45, 0.3, 0.45, M(0xfff3b0), 0, 0.45, 0);
      break;
    case 'lobster':
      box(g, 0.9, 0.35, 0.5, M(0xe53935), 0, 0, 0);
      box(g, 0.35, 0.3, 0.3, M(0xff6a4a), 0.55, 0.05, 0.3);
      box(g, 0.35, 0.3, 0.3, M(0xff6a4a), 0.55, 0.05, -0.3);
      box(g, 0.4, 0.2, 0.4, M(0xc62828), -0.6, 0, 0);
      break;
    case 'goldapple':
      box(g, 0.7, 0.65, 0.7, M(0xffd23f, 0x6a4a00), 0, 0, 0);
      box(g, 0.1, 0.3, 0.1, M(0x8a5a1f), 0, 0.45, 0);
      box(g, 0.3, 0.12, 0.18, M(0xfff0a0, 0x4a4a00), 0.15, 0.5, 0);
      break;
    default: {
      const m = new THREE.Mesh(new THREE.OctahedronGeometry(0.5), M(0xb388ff, 0x4a2a8a));
      g.add(m);
    }
  }
  return g;
}

/* ───────── 동물 ───────── */
/**
 * @returns {THREE.Group} userData: { legs, wings, tail, height }
 */
export function createAnimal(def) {
  const g = new THREE.Group();
  const glow = def.extras?.includes('glow');
  const main = new THREE.MeshLambertMaterial({ color: def.color, emissive: glow ? new THREE.Color(def.color).multiplyScalar(0.25) : 0 });
  const sub = new THREE.MeshLambertMaterial({ color: def.color2, emissive: glow ? new THREE.Color(def.color2).multiplyScalar(0.25) : 0 });
  const eye = colorMat(BLACK);
  const ex = new Set(def.extras || []);
  const legs = [];
  const wings = [];
  let tail = null;
  let height = 1;

  const [bw, bh, bd] = def.body;
  const L = def.leg;
  const hs = def.head;

  if (def.kind === 'quad') {
    const by = L + bh / 2;
    box(g, bw, bh, bd, main, 0, by, 0);
    box(g, bw * 0.8, 0.08, bd * 0.85, sub, 0, L + 0.02, 0); // 배
    const lw = Math.min(0.32, bd * 0.35);
    for (const [x, z] of [[bw * 0.35, bd * 0.3], [bw * 0.35, -bd * 0.3], [-bw * 0.35, bd * 0.3], [-bw * 0.35, -bd * 0.3]]) {
      legs.push(limb(g, lw, L + 0.05, lw, main, x, L, z));
    }
    // 목 + 머리
    const neck = def.neck || 0;
    const hx = bw / 2 + hs * 0.3;
    const hy = by + bh * 0.25 + neck;
    if (neck > 0) box(g, hs * 0.55, neck + 0.3, hs * 0.55, main, bw / 2 - 0.05, by + bh * 0.2 + neck / 2, 0);
    const head = new THREE.Group();
    head.position.set(hx, hy, 0);
    g.add(head);
    box(head, hs, hs, hs, main, 0, 0, 0);
    box(head, hs * 0.45, hs * 0.4, hs * 0.6, sub, hs * 0.6, -hs * 0.15, 0); // 주둥이
    box(head, 0.06, hs * 0.2, hs * 0.16, eye, hs / 2 + 0.01, hs * 0.15, -hs * 0.25);
    box(head, 0.06, hs * 0.2, hs * 0.16, eye, hs / 2 + 0.01, hs * 0.15, hs * 0.25);
    addEars(head, def.ears, hs, main, sub);
    addHeadExtras(head, ex, hs, main, sub);
    height = hy + hs;

    // 꼬리
    tail = addTail(g, def.tail, -bw / 2, by + bh * 0.2, main, sub);

    // 몸 장식
    if (ex.has('stripes')) for (let i = -2; i <= 2; i++) box(g, 0.12, bh + 0.02, bd + 0.02, sub, i * bw * 0.16, by, 0);
    if (ex.has('spots')) for (let i = 0; i < 6; i++) box(g, 0.2, 0.2, bd + 0.02, sub, (i / 5 - 0.5) * bw * 0.8, by + ((i % 2) - 0.3) * bh * 0.4, 0);
    if (ex.has('mane')) box(g, bw * 0.15, 0.25, 0.2, sub, bw / 2 - 0.1, by + bh / 2 + neck * 0.7, 0);
    if (ex.has('hump')) box(g, bw * 0.4, bh * 0.5, bd * 0.7, sub, 0, by + bh * 0.6, 0);
    if (ex.has('shell')) {
      box(g, bw * 1.05, bh * 0.6, bd * 1.05, sub, 0, by + bh * 0.4, 0);
      box(g, bw * 0.6, bh * 0.3, bd * 0.6, main, 0, by + bh * 0.8, 0);
    }
    if (ex.has('crystalback')) for (let i = 0; i < 3; i++) box(g, 0.25, 0.7, 0.25, sub, (i - 1) * bw * 0.25, by + bh / 2 + 0.3, 0).rotation.x = (i - 1) * 0.3;
  } else if (def.kind === 'biped') {
    const by = L + bh / 2;
    box(g, bw, bh, bd, main, 0, by, 0);
    box(g, 0.05, bh * 0.7, bd * 0.7, sub, bw / 2 + 0.01, by - bh * 0.05, 0); // 배
    legs.push(limb(g, bw * 0.35, L + 0.05, bd * 0.3, main, 0, L, -bd * 0.22));
    legs.push(limb(g, bw * 0.35, L + 0.05, bd * 0.3, main, 0, L, bd * 0.22));
    const armLen = bh * 0.55;
    const armL = limb(g, 0.2, armLen, 0.2, main, 0, by + bh * 0.3, -bd / 2 - 0.1);
    const armR = limb(g, 0.2, armLen, 0.2, main, 0, by + bh * 0.3, bd / 2 + 0.1);
    wings.push(armL, armR);
    const head = new THREE.Group();
    head.position.set(0.05, L + bh + hs / 2 - 0.05, 0);
    g.add(head);
    box(head, hs, hs, hs, main, 0, 0, 0);
    box(head, 0.05, hs * 0.5, hs * 0.7, sub, hs / 2 + 0.01, -hs * 0.1, 0);
    box(head, 0.06, hs * 0.2, hs * 0.15, eye, hs / 2 + 0.03, hs * 0.18, -hs * 0.22);
    box(head, 0.06, hs * 0.2, hs * 0.15, eye, hs / 2 + 0.03, hs * 0.18, hs * 0.22);
    if (ex.has('beak')) box(head, 0.3, 0.12, 0.2, colorMat(0xff9a1f), hs / 2 + 0.15, 0, 0);
    addEars(head, def.ears, hs, main, sub);
    addHeadExtras(head, ex, hs, main, sub);
    tail = addTail(g, def.tail, -bw / 2, L + 0.2, main, sub);
    if (ex.has('crystalback')) for (let i = 0; i < 3; i++) box(g, 0.3, 0.8, 0.3, sub, -bw / 2, by + (i - 1) * 0.5, (i - 1) * 0.4);
    height = L + bh + hs;
  } else {
    // bird
    const by = L + bh / 2;
    box(g, bw, bh, bd, main, 0, by, 0);
    box(g, 0.05, bh * 0.6, bd * 0.7, sub, bw / 2 + 0.01, by - bh * 0.1, 0);
    legs.push(limb(g, 0.12, L + 0.05, 0.12, colorMat(0xff9a1f), 0, L, -bd * 0.2));
    legs.push(limb(g, 0.12, L + 0.05, 0.12, colorMat(0xff9a1f), 0, L, bd * 0.2));
    for (const s of [-1, 1]) {
      const w = new THREE.Group();
      w.position.set(0, by + bh * 0.3, s * bd / 2);
      box(w, bw * 0.8, 0.12, bw * 0.9, sub, 0, 0, s * bw * 0.45);
      g.add(w);
      w.userData.side = s;
      wings.push(w);
    }
    const head = new THREE.Group();
    head.position.set(bw * 0.25, L + bh + hs / 2 - 0.05, 0);
    g.add(head);
    box(head, hs, hs, hs, main, 0, 0, 0);
    box(head, 0.35, 0.18, 0.22, colorMat(0xffb31a), hs / 2 + 0.17, -0.05, 0);
    box(head, 0.06, hs * 0.22, hs * 0.18, eye, hs / 2 + 0.01, hs * 0.15, -hs * 0.25);
    box(head, 0.06, hs * 0.22, hs * 0.18, eye, hs / 2 + 0.01, hs * 0.15, hs * 0.25);
    addHeadExtras(head, ex, hs, main, sub);
    box(g, 0.5, 0.15, bd * 0.7, sub, -bw / 2 - 0.2, by + 0.1, 0); // 꼬리깃
    height = L + bh + hs;
  }

  if (ex.has('wings') && def.kind === 'quad') {
    for (const s of [-1, 1]) {
      const w = new THREE.Group();
      w.position.set(0, def.leg + bh, s * bd / 2);
      box(w, bw * 0.7, 0.1, bw * 0.9, sub, 0, 0.1, s * bw * 0.45);
      box(w, 0.15, 0.15, bw * 0.9, main, bw * 0.3, 0.15, s * bw * 0.45);
      g.add(w);
      w.userData.side = s;
      wings.push(w);
    }
  }
  if (ex.has('halo')) {
    const halo = new THREE.Mesh(new THREE.TorusGeometry(0.45, 0.07, 6, 16), colorMat(0xfff3a0, 0xaa9a30));
    halo.rotation.x = Math.PI / 2;
    halo.position.y = height + 0.35;
    g.add(halo);
    height += 0.4;
  }

  g.userData = { legs, wings, tail, height, def, materials: [main, sub] };
  return g;
}

function addEars(head, type, hs, main, sub) {
  switch (type) {
    case 'long':
      for (const s of [-1, 1]) { box(head, 0.18, hs * 1.1, 0.24, main, -hs * 0.1, hs * 0.95, s * hs * 0.25); box(head, 0.02, hs * 0.8, 0.12, sub, -hs * 0.01, hs * 0.95, s * hs * 0.25); }
      break;
    case 'up':
      for (const s of [-1, 1]) box(head, 0.15, hs * 0.45, 0.25, main, -hs * 0.1, hs * 0.65, s * hs * 0.3);
      break;
    case 'big':
      for (const s of [-1, 1]) { box(head, 0.12, hs * 0.9, hs * 0.5, main, -hs * 0.1, hs * 0.8, s * hs * 0.4); box(head, 0.02, hs * 0.6, hs * 0.3, sub, -hs * 0.03, hs * 0.75, s * hs * 0.4); }
      break;
    case 'round':
      for (const s of [-1, 1]) box(head, 0.15, hs * 0.3, hs * 0.3, main, -hs * 0.1, hs * 0.55, s * hs * 0.38);
      break;
    case 'elephant':
      for (const s of [-1, 1]) box(head, 0.12, hs * 1.0, hs * 0.8, main, -hs * 0.2, 0, s * (hs * 0.5 + hs * 0.35));
      break;
    case 'eyes':
      for (const s of [-1, 1]) { box(head, hs * 0.35, hs * 0.35, hs * 0.35, main, hs * 0.15, hs * 0.55, s * hs * 0.28); box(head, 0.06, hs * 0.15, hs * 0.15, colorMat(BLACK), hs * 0.33, hs * 0.58, s * hs * 0.28); }
      break;
    default:
  }
}

function addHeadExtras(head, ex, hs, main, sub) {
  if (ex.has('antlers')) for (const s of [-1, 1]) {
    box(head, 0.1, hs * 0.9, 0.1, sub, -hs * 0.1, hs * 0.9, s * hs * 0.25);
    box(head, 0.1, 0.1, hs * 0.5, sub, -hs * 0.1, hs * 1.2, s * hs * 0.4);
  }
  if (ex.has('crystalhorns')) for (const s of [-1, 1]) box(head, 0.16, hs * 1.1, 0.16, colorMat(0x8fe3ff, 0x2a5a7a), -hs * 0.1, hs * 1.0, s * hs * 0.25).rotation.x = s * 0.3;
  if (ex.has('ossicones')) for (const s of [-1, 1]) box(head, 0.1, hs * 0.4, 0.1, sub, -hs * 0.1, hs * 0.65, s * hs * 0.2);
  if (ex.has('horns')) for (const s of [-1, 1]) box(head, 0.14, hs * 0.6, 0.14, colorMat(0xf5f0e6), -hs * 0.2, hs * 0.75, s * hs * 0.28).rotation.z = 0.5;
  if (ex.has('bigmane')) box(head, hs * 0.5, hs * 1.6, hs * 1.6, sub, -hs * 0.35, -hs * 0.05, 0);
  if (ex.has('trunk')) {
    box(head, hs * 0.3, hs * 0.9, hs * 0.3, head.children[0].material, hs * 0.6, -hs * 0.5, 0);
  }
  if (ex.has('tusks')) for (const s of [-1, 1]) box(head, hs * 0.5, 0.1, 0.1, sub, hs * 0.6, -hs * 0.35, s * hs * 0.25);
  if (ex.has('rednose')) box(head, 0.18, 0.18, 0.18, colorMat(0xff2a2a, 0x661010), hs * 0.85, -hs * 0.1, 0);
  if (ex.has('crest')) box(head, hs * 0.6, hs * 0.35, 0.1, sub, -hs * 0.1, hs * 0.6, 0);
  if (ex.has('batears')) for (const s of [-1, 1]) box(head, 0.1, hs * 0.7, hs * 0.35, head.children[0].material, -hs * 0.05, hs * 0.75, s * hs * 0.32);
  if (ex.has('owlears')) for (const s of [-1, 1]) box(head, 0.15, hs * 0.35, 0.18, sub, -hs * 0.1, hs * 0.62, s * hs * 0.35);
}

function addTail(g, type, x, y, main, sub) {
  const t = new THREE.Group();
  t.position.set(x, y, 0);
  g.add(t);
  switch (type) {
    case 'puff': box(t, 0.3, 0.3, 0.3, sub, -0.1, 0.1, 0); break;
    case 'short': box(t, 0.15, 0.5, 0.15, main, -0.05, -0.2, 0).rotation.z = -0.4; break;
    case 'long': box(t, 1.1, 0.18, 0.18, main, -0.5, 0, 0).rotation.z = 0.3; break;
    case 'fluffy':
      box(t, 0.8, 0.4, 0.4, main, -0.4, 0.1, 0).rotation.z = 0.5;
      box(t, 0.3, 0.38, 0.38, sub, -0.8, 0.35, 0).rotation.z = 0.5;
      break;
    default: return null;
  }
  return t;
}

/** 걷기/날기 애니메이션 */
export function animateAnimal(a, t, moving) {
  const { legs, wings, tail, def } = a.userData;
  const s = moving ? Math.sin(t * 12) * 0.6 : 0;
  legs.forEach((l, i) => { l.rotation.z = (i % 2 ? s : -s) * (i < 2 ? 1 : -1); });
  if (def.kind === 'bird' || def.extras?.includes('wings')) {
    wings.forEach((w) => { w.rotation.x = Math.sin(t * (moving ? 14 : 3)) * 0.6 * w.userData.side; });
  } else if (wings.length) {
    wings.forEach((w, i) => { w.rotation.z = (i ? -s : s) * 0.7; });
  }
  if (tail) tail.rotation.y = Math.sin(t * 6) * 0.4;
}

/* ───────── 변이(색) 적용 ───────── */
export function applyMutation(a, mut) {
  if (!mut || !mut.id) return;
  const [main, sub] = a.userData.materials;
  if (mut.id === 'rainbow') {
    a.userData.rainbow = true;
    return;
  }
  const c = new THREE.Color(mut.color);
  main.color.lerp(c, 0.75);
  sub.color.lerp(c, 0.55);
  main.emissive = c.clone().multiplyScalar(0.25);
  sub.emissive = c.clone().multiplyScalar(0.15);
}

export function updateRainbow(a, t) {
  if (!a.userData.rainbow) return;
  const [main, sub] = a.userData.materials;
  main.color.setHSL((t * 0.25) % 1, 0.9, 0.6);
  sub.color.setHSL((t * 0.25 + 0.3) % 1, 0.9, 0.7);
  main.emissive.setHSL((t * 0.25) % 1, 0.9, 0.15);
}
