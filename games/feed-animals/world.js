/**
 * 월드 생성: 블록 질감 텍스처, 협곡 레인, 기지(우리/철봉/상점/판매대/랭킹판), 소품
 * 모든 모델/텍스처는 코드로 생성 (외부 파일 없음).
 * 저사양 대응: 소품은 InstancedMesh, 지형은 구역별 큰 상자 + 반복 텍스처.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { ZONES, LANE_END, zoneEnd } from './data.js';

export const LANE_HALF = 10;     // 레인 반폭
export const LANE_DROP = 7;      // 던지는 방향 지형이 기지(절벽 위)보다 낮은 높이
export const BASE = { minX: -52, maxX: 0, minZ: -32, maxZ: 32 };
export const SPOTS = {
  spawn: new THREE.Vector3(-14, 0, 0),
  throwPad: new THREE.Vector3(-2.5, 0, 0),
  bar: new THREE.Vector3(-18, 0, 17),
  shop: new THREE.Vector3(-5, 0, -14),
  sell: new THREE.Vector3(-5, 0, 14),
  pen: { cx: -36, cz: 0, w: 22, d: 36 },
};

/* ───────── 텍스처 ───────── */
const texCache = new Map();
const hex = (c) => '#' + new THREE.Color(c).getHexString();
function shade(c, k) {
  const col = new THREE.Color(c);
  col.multiplyScalar(k);
  return hex(col);
}

/** 블록 체크무늬 + 안쪽 사각(스터드) 무늬 */
export function blockTexture(a, b = a, { inset = true } = {}) {
  const key = `${a}-${b}-${inset}`;
  if (texCache.has(key)) return texCache.get(key);
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const cols = [a, b, b, a];
  for (let i = 0; i < 4; i++) {
    const x = (i % 2) * 32;
    const y = Math.floor(i / 2) * 32;
    g.fillStyle = hex(cols[i]);
    g.fillRect(x, y, 32, 32);
    if (inset) {
      g.fillStyle = shade(cols[i], 0.86);
      g.fillRect(x + 9, y + 9, 14, 14);
      g.fillStyle = shade(cols[i], 1.08);
      g.fillRect(x + 9, y + 9, 14, 3);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestMipmapLinearFilter;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  texCache.set(key, tex);
  return tex;
}

const matCache = new Map();
function texMat(a, b, opts) {
  const key = `${a}-${b}-${opts?.inset}`;
  if (!matCache.has(key)) matCache.set(key, new THREE.MeshLambertMaterial({ map: blockTexture(a, b, opts) }));
  return matCache.get(key);
}
const colorMats = new Map();
export function colorMat(color, emissive = 0) {
  const key = `${color}-${emissive}`;
  if (!colorMats.has(key)) colorMats.set(key, new THREE.MeshLambertMaterial({ color, emissive }));
  return colorMats.get(key);
}

/** 크기에 맞게 UV를 늘린 상자 (텍스처가 늘어나지 않고 반복됨). tile = 텍스처 1장이 덮는 길이 */
function tiledBox(w, h, d, tile = 4) {
  const geo = new THREE.BoxGeometry(w, h, d);
  const uv = geo.attributes.uv;
  const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let f = 0; f < 6; f++) {
    for (let v = 0; v < 4; v++) {
      const i = f * 4 + v;
      uv.setXY(i, uv.getX(i) * dims[f][0] / tile, uv.getY(i) * dims[f][1] / tile);
    }
  }
  return geo;
}

function addBox(parent, w, h, d, mat, x, y, z, { cast = false, receive = true } = {}) {
  const m = new THREE.Mesh(tiledBox(w, h, d), mat);
  m.position.set(x, y, z);
  m.castShadow = cast;
  m.receiveShadow = receive;
  parent.add(m);
  return m;
}

/* ───────── 소품 지오메트리 (정점 색 + 병합 → InstancedMesh) ───────── */
function cbox(w, h, d, color, x, y, z, ry = 0) {
  const g = new THREE.BoxGeometry(w, h, d);
  if (ry) g.rotateY(ry);
  g.translate(x, y, z);
  const col = new THREE.Color(color);
  const arr = new Float32Array(g.attributes.position.count * 3);
  for (let i = 0; i < arr.length; i += 3) { arr[i] = col.r; arr[i + 1] = col.g; arr[i + 2] = col.b; }
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return g;
}

const PROP_BUILDERS = {
  oak: () => [
    cbox(0.8, 3, 0.8, 0x7a4a26, 0, 1.5, 0),
    cbox(3.6, 2.4, 3.6, 0x5fd23a, 0, 4, 0),
    cbox(2.4, 1.4, 2.4, 0x7be84f, 0, 5.8, 0),
  ],
  acacia: () => [
    cbox(0.6, 3.6, 0.6, 0x8a5a35, 0, 1.8, 0),
    cbox(0.5, 1.6, 0.5, 0x8a5a35, 0.6, 3.8, 0, 0.3),
    cbox(5.2, 0.8, 4.2, 0x58b833, 0, 4.6, 0),
    cbox(3.4, 0.6, 2.8, 0x6fd23f, 0.3, 5.2, 0),
  ],
  cactus: () => [
    cbox(0.9, 3.4, 0.9, 0x3c9a3a, 0, 1.7, 0),
    cbox(1.2, 0.6, 0.6, 0x3c9a3a, 0.9, 1.8, 0),
    cbox(0.6, 1.2, 0.6, 0x3c9a3a, 1.3, 2.4, 0),
    cbox(1.0, 0.6, 0.6, 0x3c9a3a, -0.8, 2.4, 0),
    cbox(0.6, 1.0, 0.6, 0x3c9a3a, -1.1, 3.0, 0),
  ],
  palm: () => [
    cbox(0.6, 5, 0.6, 0x9a6b3c, 0, 2.5, 0),
    cbox(4.4, 0.4, 1.0, 0x2fb34a, 0, 5.1, 0),
    cbox(1.0, 0.4, 4.4, 0x2fb34a, 0, 5.1, 0),
    cbox(3.0, 0.4, 0.9, 0x3fd25a, 0, 5.4, 0, Math.PI / 4),
    cbox(0.8, 0.8, 0.8, 0x6b4a2b, 0.4, 4.7, 0.3),
  ],
  snowpine: () => [
    cbox(0.7, 1.6, 0.7, 0x6b4a2b, 0, 0.8, 0),
    cbox(3.4, 1.2, 3.4, 0x2f6b4a, 0, 2.0, 0),
    cbox(2.6, 1.2, 2.6, 0x2f6b4a, 0, 3.1, 0),
    cbox(1.6, 1.2, 1.6, 0x2f6b4a, 0, 4.2, 0),
    cbox(3.5, 0.3, 3.5, 0xffffff, 0, 2.65, 0),
    cbox(2.7, 0.3, 2.7, 0xffffff, 0, 3.75, 0),
    cbox(1.7, 0.4, 1.7, 0xffffff, 0, 4.9, 0),
  ],
  rock: () => [
    cbox(2.4, 1.6, 2.0, 0x3d3333, 0, 0.8, 0),
    cbox(1.4, 1.2, 1.4, 0x4a3d3d, 0.6, 2.0, 0.2),
    cbox(0.8, 0.3, 0.8, 0xff6a1f, -0.5, 1.7, 0.4),
  ],
  crystal: () => [
    cbox(0.8, 3.6, 0.8, 0xb48cff, 0, 1.8, 0, 0.4),
    cbox(0.6, 2.4, 0.6, 0x8fe3ff, 0.8, 1.2, 0.3, 0.9),
    cbox(0.6, 2.0, 0.6, 0xff8ff0, -0.7, 1.0, -0.2, 0.2),
  ],
  star: () => [
    cbox(1.2, 1.2, 1.2, 0xfff3a0, 0, 4, 0, 0.6),
    cbox(0.4, 0.4, 2.2, 0xfff3a0, 0, 4, 0),
    cbox(2.2, 0.4, 0.4, 0xfff3a0, 0, 4, 0),
  ],
  mushroom: () => [
    cbox(0.8, 2.2, 0.8, 0xf1e6cf, 0, 1.1, 0),
    cbox(3.4, 0.9, 3.4, 0xd8453a, 0, 2.5, 0),
    cbox(2.2, 0.6, 2.2, 0xe86a5a, 0, 3.2, 0),
    cbox(0.5, 0.2, 0.5, 0xffffff, 0.9, 2.98, 0.6),
    cbox(0.5, 0.2, 0.5, 0xffffff, -0.8, 2.98, -0.5),
  ],
  peak: () => [
    cbox(3.6, 2.4, 3.6, 0x7a8699, 0, 1.2, 0),
    cbox(2.6, 2.4, 2.6, 0x8d99ad, 0, 3.6, 0),
    cbox(1.6, 2.0, 1.6, 0xf4f8ff, 0, 5.8, 0),
    cbox(0.8, 1.2, 0.8, 0xffffff, 0, 7.4, 0),
  ],
  pillar: () => [
    cbox(1.8, 0.6, 1.8, 0xc9a96a, 0, 0.3, 0),
    cbox(1.1, 3.4, 1.1, 0xe6cf9a, 0, 2.3, 0),
    cbox(1.8, 0.6, 1.8, 0xc9a96a, 0, 4.3, 0),
    cbox(0.5, 0.5, 0.5, 0x3fb7a8, 0, 4.85, 0, 0.6),
  ],
  lollipop: () => [
    cbox(0.35, 3.4, 0.35, 0xffffff, 0, 1.7, 0),
    cbox(2.6, 2.6, 0.5, 0xff5a9a, 0, 4.2, 0),
    cbox(1.8, 1.8, 0.56, 0xffffff, 0, 4.2, 0),
    cbox(1.0, 1.0, 0.6, 0x5ad2ff, 0, 4.2, 0),
  ],
  cloud: () => [
    cbox(8, 2.4, 4.4, 0xffffff, 0, 0, 0),
    cbox(4.6, 1.8, 3.2, 0xffffff, 1.6, 1.6, 0),
    cbox(3.2, 1.6, 2.8, 0xffffff, -2.8, 0.8, 0.4),
  ],
};

const propGeoCache = {};
function propGeometry(kind) {
  if (!propGeoCache[kind]) propGeoCache[kind] = mergeGeometries(PROP_BUILDERS[kind]());
  return propGeoCache[kind];
}

/* ───────── 월드 생성 ───────── */
export function buildWorld(scene, rng = Math.random) {
  const world = new THREE.Group();
  scene.add(world);

  // 소품 배치 모음 (종류별로 InstancedMesh 한 개)
  const props = {};
  const addProp = (kind, x, y, z, s = 1) => {
    (props[kind] ||= []).push({ x, y, z, s, r: rng() * Math.PI * 2 });
  };

  const lane = new THREE.Group();
  lane.position.y = -LANE_DROP;
  world.add(lane);

  /* 레인 (구역별) */
  ZONES.forEach((zn, i) => {
    const a = zn.from;
    const b = zoneEnd(i);
    const L = b - a;
    const cx = (a + b) / 2;

    // 바닥 (체크무늬)
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(L, LANE_HALF * 2),
      new THREE.MeshLambertMaterial({ map: blockTexture(zn.floor[0], zn.floor[1], { inset: false }).clone() }),
    );
    floor.material.map.repeat.set(L / 4, (LANE_HALF * 2) / 4);
    floor.material.map.needsUpdate = true;
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(cx, 0, 0);
    floor.receiveShadow = true;
    lane.add(floor);

    // 가운데 흰 줄 + 구역 경계선
    const line = new THREE.Mesh(new THREE.PlaneGeometry(L, 0.35), colorMat(0xffffff));
    line.rotation.x = -Math.PI / 2;
    line.position.set(cx, 0.02, 0);
    lane.add(line);
    if (i > 0) {
      const edge = new THREE.Mesh(new THREE.PlaneGeometry(0.6, LANE_HALF * 2), colorMat(0xffffff));
      edge.rotation.x = -Math.PI / 2;
      edge.position.set(a, 0.03, 0);
      lane.add(edge);
    }

    // 계단식 협곡 벽 (양쪽 3단)
    const dirt = texMat(zn.dirt, shadeHex(zn.dirt, 0.88));
    const top = texMat(zn.top, shadeHex(zn.top, 0.9));
    const tiers = [
      { off: 0, depth: 4, h: 2.2 },
      { off: 4, depth: 6, h: 6 },
      { off: 10, depth: 14, h: 13 },
    ];
    for (const side of [-1, 1]) {
      for (const t of tiers) {
        const z = side * (LANE_HALF + t.off + t.depth / 2);
        addBox(lane, L, t.h, t.depth, dirt, cx, t.h / 2, z);
        addBox(lane, L, 0.7, t.depth + 0.3, top, cx, t.h + 0.25, z - side * 0.15);
        // 소품: 단 위에 나무/돌
        const n = Math.max(2, Math.floor(L / (t.off === 10 ? 9 : 14)));
        for (let k = 0; k < n; k++) {
          const px = a + rng() * L;
          const pz = side * (LANE_HALF + t.off + 1.2 + rng() * (t.depth - 2.4));
          addProp(zn.prop, px, t.h + 0.55 - LANE_DROP, pz, 0.8 + rng() * 0.6);
        }
      }
      // 벽에서 흘러내린 잔디 블록 (InstancedMesh용)
      const drips = Math.floor(L / 3);
      for (let k = 0; k < drips; k++) {
        (props[`drip-${i}`] ||= []).push({
          x: a + rng() * L,
          y: 2.2 - 0.3 - rng() * 0.9 - LANE_DROP,
          z: side * (LANE_HALF + 0.15),
          s: 1, r: 0, sx: 1 + rng() * 2.2, sy: 0.6 + rng() * 1.2, color: zn.top,
        });
      }
    }
    // 레인 바닥 가장자리 소품 (가운데는 비움)
    const m = Math.floor(L / 18);
    for (let k = 0; k < m; k++) {
      addProp(zn.prop, a + rng() * L, -LANE_DROP, (rng() < 0.5 ? -1 : 1) * (LANE_HALF - 1.6 - rng() * 1.5), 0.7 + rng() * 0.4);
    }
  });

  /* 레인 끝 벽 */
  addBox(lane, 4, 30, 80, texMat(0x7a2a66, 0x8a3475), LANE_END + 2, 15, 0);

  /* 기지 */
  buildBase(world, addProp, rng);

  /* 구름 */
  for (let k = 0; k < 70; k++) {
    addProp('cloud', -60 + rng() * (LANE_END + 80), 26 + rng() * 14, (rng() - 0.5) * 140, 0.8 + rng());
  }

  /* 소품 → InstancedMesh */
  const dummy = new THREE.Object3D();
  const propMat = new THREE.MeshLambertMaterial({ vertexColors: true });
  const starMat = new THREE.MeshLambertMaterial({ vertexColors: true, emissive: 0x8a7a20 });
  const crystalMat = new THREE.MeshLambertMaterial({ vertexColors: true, emissive: 0x3a1f6a });
  for (const [kind, list] of Object.entries(props)) {
    let mesh;
    if (kind.startsWith('drip-')) {
      mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 0.5), colorMat(list[0].color), list.length);
      list.forEach((p, i) => {
        dummy.position.set(p.x, p.y, p.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(p.sx, p.sy, 1);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
      });
    } else {
      const mat = kind === 'star' ? starMat : kind === 'crystal' ? crystalMat : propMat;
      mesh = new THREE.InstancedMesh(propGeometry(kind), mat, list.length);
      list.forEach((p, i) => {
        dummy.position.set(p.x, p.y, p.z);
        dummy.rotation.set(0, kind === 'cloud' ? 0 : p.r, 0);
        dummy.scale.setScalar(p.s);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
      });
      mesh.castShadow = kind !== 'cloud';
    }
    mesh.computeBoundingSphere();
    world.add(mesh);
  }

  return world;
}

function shadeHex(c, k) {
  return new THREE.Color(c).multiplyScalar(k).getHex();
}

/* ───────── 기지 ───────── */
function buildBase(world, addProp, rng) {
  const { minX, maxX, minZ, maxZ } = BASE;
  const W = maxX - minX;
  const D = maxZ - minZ;
  const grass = texMat(0x7fe04a, 0x6fd23c, { inset: false });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, D), grass.clone());
  floor.material.map = grass.map.clone();
  floor.material.map.repeat.set(W / 4, D / 4);
  floor.material.map.needsUpdate = true;
  floor.rotation.x = -Math.PI / 2;
  floor.position.set((minX + maxX) / 2, 0, 0);
  floor.receiveShadow = true;
  world.add(floor);

  // 기지를 두른 벽 (뒤 + 양옆)
  const dirt = texMat(0x8a5a33, shadeHex(0x8a5a33, 0.88));
  const top = texMat(0x86e24c, shadeHex(0x86e24c, 0.9));
  const wallH = 14;
  addBox(world, 10, wallH, D + 20, dirt, minX - 5, wallH / 2, 0);
  addBox(world, 10.4, 0.7, D + 20.4, top, minX - 5, wallH + 0.25, 0);
  for (const side of [-1, 1]) {
    const z = side * (maxZ + 5);
    addBox(world, W + 10, wallH, 10, dirt, (minX + maxX) / 2 - 5, wallH / 2, z);
    addBox(world, W + 10.4, 0.7, 10.4, top, (minX + maxX) / 2 - 5, wallH + 0.25, z);
    // 레인 입구 양옆 벽 (기지 → 레인)
    addBox(world, 6, wallH + LANE_DROP, maxZ - LANE_HALF, dirt, maxX + 3, (wallH - LANE_DROP) / 2, side * (LANE_HALF + (maxZ - LANE_HALF) / 2 + 0.01));
    addBox(world, 6.4, 0.7, maxZ - LANE_HALF + 0.4, top, maxX + 3, wallH + 0.25, side * (LANE_HALF + (maxZ - LANE_HALF) / 2));
    for (let k = 0; k < 6; k++) addProp('oak', minX + rng() * W, wallH + 0.55, z + (rng() - 0.5) * 6, 0.9 + rng() * 0.5);
  }
  for (let k = 0; k < 5; k++) addProp('oak', minX - 5 + (rng() - 0.5) * 6, wallH + 0.55, minZ + rng() * D, 1 + rng() * 0.5);


  // 던지는 절벽: 기지 바닥 끝에서 레인 바닥(-LANE_DROP)까지 수직 벽
  const cdirt = texMat(0x8a5a33, shadeHex(0x8a5a33, 0.88));
  const ctop = texMat(0x86e24c, shadeHex(0x86e24c, 0.9));
  addBox(world, 4, LANE_DROP, LANE_HALF * 2, cdirt, -2, -LANE_DROP / 2 - 0.02, 0);
  addBox(world, 4.4, 0.5, LANE_HALF * 2 + 0.4, ctop, -2, -0.27, 0);
  // 절벽 가장자리 양옆: 레인 양쪽 벽 바깥으로 이어지는 흙벽
  for (const side of [-1, 1]) {
    addBox(world, 4, LANE_DROP, maxZ - LANE_HALF, cdirt, -2, -LANE_DROP / 2 - 0.02, side * (LANE_HALF + (maxZ - LANE_HALF) / 2));
  }

  // 던지는 발판
  const pad = new THREE.Group();
  const p = SPOTS.throwPad;
  addBox(pad, 5, 0.3, 5, colorMat(0xffffff), 0, 0.15, 0);
  addBox(pad, 4.2, 0.34, 4.2, colorMat(0xff8a3d), 0, 0.17, 0);
  addBox(pad, 2.4, 0.38, 0.7, colorMat(0xffffff), 0.2, 0.19, 0);
  const arrow = new THREE.Mesh(new THREE.ConeGeometry(0.8, 1.2, 4), colorMat(0xffffff));
  arrow.rotation.set(0, Math.PI / 4, -Math.PI / 2);
  arrow.scale.set(1, 1, 0.3);
  arrow.position.set(1.6, 0.25, 0);
  pad.add(arrow);
  pad.position.copy(p);
  world.add(pad);

  // 우리 (울타리)
  buildPen(world);

  // 상점 (빨강/흰 줄무늬 차양), 판매대 (파랑/흰 줄무늬)
  world.add(buildStall(0xe53935, '먹이 상점').translateX(SPOTS.shop.x).translateZ(SPOTS.shop.z));
  world.add(buildStall(0x2f8cff, '판매').translateX(SPOTS.sell.x).translateZ(SPOTS.sell.z));
}

function buildPen(world) {
  const { cx, cz, w, d } = SPOTS.pen;
  const wood = colorMat(0xb07a45);
  const posts = new THREE.Group();
  const x0 = cx - w / 2;
  const x1 = cx + w / 2;
  const z0 = cz - d / 2;
  const z1 = cz + d / 2;
  const sides = [
    [x0, z0, x1, z0], [x1, z0, x1, z1 - 4], [x1, z1, x0, z1], [x0, z1, x0, z0],
  ];
  // 입구: 오른쪽 아래 4칸 비움
  for (const [ax, az, bx, bz] of sides) {
    const len = Math.hypot(bx - ax, bz - az);
    const n = Math.round(len / 2.2);
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      addBox(posts, 0.35, 1.6, 0.35, wood, ax + (bx - ax) * t, 0.8, az + (bz - az) * t, { cast: true });
    }
    const mx = (ax + bx) / 2;
    const mz = (az + bz) / 2;
    const horiz = Math.abs(bx - ax) > Math.abs(bz - az);
    for (const y of [0.6, 1.25]) {
      addBox(posts, horiz ? len : 0.2, 0.22, horiz ? 0.2 : len, wood, mx, y, mz, { cast: true });
    }
  }
  world.add(posts);
}

function stripeTexture(color) {
  const c = document.createElement('canvas');
  c.width = 64; c.height = 8;
  const g = c.getContext('2d');
  for (let i = 0; i < 8; i++) {
    g.fillStyle = i % 2 ? '#ffffff' : hex(color);
    g.fillRect(i * 8, 0, 8, 8);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.magFilter = THREE.NearestFilter;
  return t;
}

function buildStall(color, label) {
  const g = new THREE.Group();
  const wood = colorMat(0xc08a52);
  addBox(g, 3.6, 1.3, 2, wood, 0, 0.65, 0, { cast: true });
  addBox(g, 3.9, 0.2, 2.3, colorMat(0xe8c08a), 0, 1.35, 0);
  for (const [x, z] of [[-1.7, -0.9], [1.7, -0.9], [-1.7, 0.9], [1.7, 0.9]]) addBox(g, 0.25, 3.4, 0.25, wood, x, 1.7, z, { cast: true });
  const roof = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.35, 3), new THREE.MeshLambertMaterial({ map: stripeTexture(color) }));
  roof.position.set(0, 3.5, 0);
  roof.rotation.x = 0.12;
  roof.castShadow = true;
  g.add(roof);
  const sign = makeLabelSprite(label, { size: 44, color: '#ffffff', stroke: '#1b1f2a' });
  sign.position.set(0, 4.6, 0);
  sign.scale.multiplyScalar(1.3);
  g.add(sign);
  return g;
}

/* ───────── 글자 스프라이트 (머리 위 라벨) ───────── */
export function makeLabelSprite(text, { size = 36, color = '#ffffff', stroke = '#000000', sub = '', subColor = '#7dff7a' } = {}) {
  const c = document.createElement('canvas');
  const g = c.getContext('2d');
  const font = `900 ${size}px system-ui, 'Malgun Gothic', sans-serif`;
  const subFont = `900 ${Math.round(size * 0.8)}px system-ui, 'Malgun Gothic', sans-serif`;
  g.font = font;
  let w = g.measureText(text).width;
  if (sub) { g.font = subFont; w = Math.max(w, g.measureText(sub).width); }
  c.width = Math.ceil(w + 24);
  c.height = Math.ceil(size * (sub ? 2.2 : 1.35));
  g.textAlign = 'center';
  g.textBaseline = 'top';
  g.lineJoin = 'round';
  const draw = (t, f, col, y) => {
    g.font = f;
    g.lineWidth = size * 0.18;
    g.strokeStyle = stroke;
    g.strokeText(t, c.width / 2, y);
    g.fillStyle = col;
    g.fillText(t, c.width / 2, y);
  };
  draw(text, font, color, 4);
  if (sub) draw(sub, subFont, subColor, size * 1.2);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthWrite: false }));
  const k = 0.012;
  sp.scale.set(c.width * k, c.height * k, 1);
  sp.renderOrder = 10;
  return sp;
}

/* ───────── 랭킹판 (월드에 세우는 게시판) ───────── */
export function buildLeaderboards(world) {
  const boards = [];
  const titles = [
    { key: 'earned', title: '💰 총 수익', color: '#ffb31a' },
    { key: 'level', title: '💪 힘', color: '#4fd84a' },
    { key: 'bestDist', title: '🎯 최고 거리', color: '#b46bff' },
  ];
  titles.forEach((t, i) => {
    const canvas = document.createElement('canvas');
    canvas.width = 256; canvas.height = 384;
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    const g = new THREE.Group();
    addBox(g, 3.4, 5.4, 0.3, colorMat(0x8a5a33), 0, 3.2, 0, { cast: true });
    const face = new THREE.Mesh(new THREE.PlaneGeometry(3.1, 4.65), new THREE.MeshBasicMaterial({ map: tex }));
    face.position.set(0, 3.2, 0.16);
    g.add(face);
    addBox(g, 0.3, 1, 0.3, colorMat(0x6b4423), -1.2, 0.5, 0);
    addBox(g, 0.3, 1, 0.3, colorMat(0x6b4423), 1.2, 0.5, 0);
    g.position.set(SPOTS.bar.x - 4 + i * 4, 0, SPOTS.bar.z + 9);
    g.rotation.y = Math.PI; // 철봉 쪽을 바라봄
    world.add(g);
    boards.push({ ...t, canvas, tex });
  });
  return boards;
}

export function drawLeaderboard(board, rows, fmtValue) {
  const g = board.canvas.getContext('2d');
  const W = board.canvas.width;
  const H = board.canvas.height;
  g.fillStyle = '#16213a';
  g.fillRect(0, 0, W, H);
  g.fillStyle = board.color;
  g.fillRect(0, 0, W, 48);
  g.fillStyle = '#ffffff';
  g.font = "900 26px system-ui, 'Malgun Gothic', sans-serif";
  g.textAlign = 'center';
  g.fillText(board.title, W / 2, 33);
  g.textAlign = 'left';
  g.font = "700 18px system-ui, 'Malgun Gothic', sans-serif";
  rows.slice(0, 10).forEach((r, i) => {
    const y = 78 + i * 31;
    g.fillStyle = i % 2 ? '#1d2a48' : '#223154';
    g.fillRect(6, y - 21, W - 12, 28);
    g.fillStyle = i === 0 ? '#ffd23f' : i === 1 ? '#d9e1ea' : i === 2 ? '#e0975a' : '#ffffff';
    g.fillText(`${i + 1}. ${r.name}`, 12, y);
    g.textAlign = 'right';
    g.fillStyle = '#8ff38a';
    g.fillText(fmtValue(r[board.key]), W - 12, y);
    g.textAlign = 'left';
  });
  if (!rows.length) {
    g.fillStyle = '#9fb0d0';
    g.fillText('아직 기록이 없어요', 12, 80);
  }
  board.tex.needsUpdate = true;
}
