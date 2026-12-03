/**
 * 먹자골목 런 — 거리 만들기
 *
 * 24m짜리 구간(chunk)을 만들어 두고, 지나간 구간을 맨 앞으로 옮겨 재사용합니다.
 * 건물/간판/포장마차/등불은 변형(variant) 8종을 미리 합쳐서 만들어 두고 구간마다 복제해 씁니다.
 */
import * as THREE from 'three';
import { Bucket, MATS, initMats } from './geo.js';
import { atlasRect, rng, roadTexture, sidewalkTexture, skyTexture } from './art.js';

export const CHUNK_LEN = 24;
export const ROAD_W = 7.8;
const FX = 7.2; // 건물 정면의 x 위치
const WALLS = [0x8c5a4a, 0xb08968, 0x6d6a7c, 0x7a8b7a, 0xa9788c, 0x5d7691, 0xc0a070, 0x9a6b5b, 0x7e6a58];
const TENT = [0xe53935, 0x1e88e5, 0xfb8c00, 0x43a047];

function pick(r, arr) { return arr[Math.floor(r() * arr.length)]; }

/** 정면(거리 쪽) 사각형: 거리에서 건물을 바라보는 방향의 좌하→우하→우상→좌상 */
function facade(s, x, y0, y1, zc, w) {
  const a = zc + w / 2, c = zc - w / 2;
  return s < 0
    ? [[x, y0, a], [x, y0, c], [x, y1, c], [x, y1, a]]
    : [[x, y0, c], [x, y0, a], [x, y1, a], [x, y1, c]];
}

function building(b, s, zc, r) {
  const floors = 2 + Math.floor(r() * 5);           // 2~6층 (1층은 가게)
  const h = 3.6 + floors * 3;
  const depth = 6, wd = 7.8;
  const wall = pick(r, WALLS);
  b.box('lit', wall, s * (FX + depth / 2), h / 2, zc, depth, h, wd);
  b.box('lit', 0x2b2433, s * (FX + depth / 2), h + 0.25, zc, depth + 0.4, 0.5, wd + 0.3);        // 옥상 난간
  // 1층 가게
  b.quadColor('lit', 0x241a22, facade(s, s * (FX - 0.05), 0.2, 3.15, zc, 7.0), [-s, 0, 0]);       // 가게 틀
  b.quadAtlas(atlasRect('shop', Math.floor(r() * 8)), facade(s, s * (FX - 0.07), 0.45, 3.0, zc, 6.5));
  const awnX = s * (FX - 0.06), awnO = s * (FX - 1.15);
  const [a0, a1] = [zc + 3.3, zc - 3.3];
  b.quadAtlas(atlasRect('awn', Math.floor(r() * 16)), [[awnX, 3.1, a0], [awnX, 3.1, a1], [awnO, 2.55, a1], [awnO, 2.55, a0]]);
  b.box('lit', 0x2b2433, s * (FX - 1.15), 2.5, zc, 0.06, 0.12, 6.6);
  // 가로 간판
  b.quadAtlas(atlasRect('hsign', Math.floor(r() * 15)), facade(s, s * (FX - 0.1), 3.3, 4.7, zc + (r() - 0.5) * 1.2, 4.2));
  // 위층 창문
  let left = floors, y = 3.6;
  while (left > 0) {
    const n = Math.min(5, left);
    const cell = atlasRect('win', Math.floor(r() * 8));
    const rect = [cell[0], cell[3] - (cell[3] - cell[1]) * n / 5, cell[2], cell[3]];
    b.quadAtlas(rect, facade(s, s * (FX - 0.03), y, y + n * 3, zc, 7.4));
    y += n * 3; left -= n;
  }
  // 튀어나온 세로 네온 간판
  const vz = zc + (r() < 0.5 ? -3.55 : 3.55);
  const vy = 4.2 + r() * 1.5;
  const vx0 = s * (FX - 0.05), vx1 = s * (FX - 1.1);
  b.quadAtlas(atlasRect('vsign', Math.floor(r() * 15)), [[vx0, vy, vz], [vx1, vy, vz], [vx1, vy + 3.3, vz], [vx0, vy + 3.3, vz]]);
  b.box('lit', 0x2b2433, s * (FX - 0.55), vy + 3.4, vz, 1.1, 0.08, 0.08);
  // 에어컨 실외기 / 배관
  for (let i = 0; i < 2; i++) {
    if (r() < 0.7) b.box('lit', 0xbdbdc7, s * (FX - 0.3), 6.2 + r() * Math.max(1, h - 9), zc + (r() - 0.5) * 6, 0.6, 0.45, 0.85);
  }
  b.cyl('lit', 0x55505c, s * (FX - 0.12), h / 2, zc + 3.85, 0.08, h);
  // 옥상
  const roof = r();
  if (roof < 0.35) { b.cyl('lit', 0x9a6a46, s * (FX + 3), h + 1.1, zc, 0.9, 1.6); b.cone('lit', 0x6d4a30, s * (FX + 3), h + 2.2, zc, 1.0, 0.6); }
  else if (roof < 0.7) b.box('lit', 0x8d8f9a, s * (FX + 3), h + 0.9, zc + 1, 2.2, 1.0, 1.6);
  else { b.cyl('lit', 0x55505c, s * (FX + 4), h + 2.2, zc, 0.05, 3.4); b.sph('glow', 0xff4d4d, s * (FX + 4), h + 3.9, zc, 0.11); }
}

function lamp(b, s, z) {
  b.cyl('lit', 0x2b2833, s * 3.75, 2.3, z, 0.07, 4.6);
  b.box('lit', 0x2b2833, s * 3.45, 4.55, z, 0.7, 0.07, 0.07);
  b.sph('glow', 0xffe2a0, s * 3.15, 4.45, z, 0.13, 0.1, 0.13);
}

function stall(b, s, z, r) {
  const tent = pick(r, TENT);
  const x = s * 5.55;
  [-1.3, 1.3].forEach((dz) => [-0.85, 0.85].forEach((dx) => b.cyl('lit', 0x7a5a3a, x + dx, 1.1, z + dz, 0.05, 2.2)));
  b.quadAtlas(atlasRect('awn', Math.floor(r() * 16)), [[s * 6.45, 2.4, z + 1.55], [s * 6.45, 2.4, z - 1.55], [s * 4.65, 2.05, z - 1.55], [s * 4.65, 2.05, z + 1.55]]);
  b.box('lit', tent, x, 2.0, z + 1.55, 1.9, 0.12, 0.05);
  b.box('lit', tent, x, 2.0, z - 1.55, 1.9, 0.12, 0.05);
  b.box('lit', 0xa8794a, x, 0.62, z, 1.4, 0.1, 2.0);                // 탁자
  b.box('lit', 0x6d4a30, x, 0.38, z, 1.3, 0.38, 1.9);
  b.cyl('lit', 0xcfd3d8, x - 0.1, 0.9, z - 0.4, 0.3, 0.38);
  b.dome('lit', 0xb0b4bb, x - 0.1, 1.08, z - 0.4, 0.31, 0.15, 0.31);
  b.sph('glow', 0xffffff, x - 0.1, 1.45, z - 0.4, 0.09, 0.2, 0.09);
  b.cyl('lit', 0xe53935, x + 0.1, 0.8, z + 0.5, 0.2, 0.2);
  b.sph('glow', 0xff4a3a, x, 1.85, z + 0.9, 0.18, 0.24, 0.18);         // 등
  [-0.75, 0.0].forEach((dz) => b.cyl('lit', 0x3b82f6, s * 4.55, 0.22, z + dz, 0.2, 0.44));
}

function lanterns(b, z, r) {
  const n = 12, y0 = 6.9, sag = 0.9;
  const pts = [];
  for (let i = 0; i <= n; i++) { const x = -6.9 + (13.8 * i) / n; pts.push([x, y0 - sag * (1 - (x / 6.9) ** 2), z]); }
  for (let i = 0; i < n; i++) b.seg('lit', 0x2a2430, pts[i], pts[i + 1], 0.045);
  const cols = [0xff3b30, 0xff8a1f, 0xffd23a];
  for (let i = 1; i < n; i++) {
    const [x, y] = pts[i];
    const col = cols[Math.floor(r() * 3)];
    b.sph('glow', col, x, y - 0.4, z, 0.27, 0.34, 0.27);
    b.box('lit', 0x2a2430, x, y - 0.1, z, 0.12, 0.14, 0.12);
    b.box('lit', 0x2a2430, x, y - 0.73, z, 0.14, 0.05, 0.14);
  }
}

function archGate(b, z) {
  [-1, 1].forEach((s) => {
    b.cyl('lit', 0x3a2f42, s * 4.2, 4.2, z, 0.26, 8.4);
    b.box('lit', 0x241a22, s * 4.2, 0.2, z, 0.9, 0.4, 0.9);
  });
  b.box('lit', 0x241a22, 0, 8.55, z - 0.06, 14.2, 0.25, 0.1);
  b.quadAtlas(atlasRect('arch', 0), [[-6.9, 6.7, z], [6.9, 6.7, z], [6.9, 8.43, z], [-6.9, 8.43, z]]);
  b.quadAtlas(atlasRect('arch', 1), [[-3.6, 5.5, z], [3.6, 5.5, z], [3.6, 6.5, z], [-3.6, 6.5, z]]);
  for (let i = 0; i <= 28; i++) b.sph('glow', i % 2 ? 0xffd23a : 0xff5a3c, -6.9 + i * 0.49, 8.62, z + 0.02, 0.07);
}

function buildVariant(seed, arch) {
  const r = rng(seed);
  const b = new Bucket();
  [-1, 1].forEach((s) => {
    for (let i = 0; i < 3; i++) building(b, s, -8 + i * 8, r);
    lamp(b, s, -9); lamp(b, s, 3);
    if (r() < 0.7) stall(b, s, -10 + r() * 20, r);
  });
  lanterns(b, -5, r);
  if (r() < 0.6) lanterns(b, 7, r);
  if (arch) archGate(b, -1);
  return b.build();
}

export class World {
  constructor(scene, opts = {}) {
    initMats();
    this.scene = scene;
    this.group = new THREE.Group();
    scene.add(this.group);
    this.variants = [];
    for (let i = 0; i < 8; i++) this.variants.push(buildVariant(1000 + i * 77, false));
    this.arch = buildVariant(4242, true);

    const roadMat = new THREE.MeshLambertMaterial({ map: roadTexture() });
    const swTex = sidewalkTexture(); swTex.repeat.set(3, 22);
    const swMat = new THREE.MeshLambertMaterial({ map: swTex });
    const roadGeo = new THREE.PlaneGeometry(ROAD_W, CHUNK_LEN).rotateX(-Math.PI / 2);
    const swGeo = new THREE.PlaneGeometry(3.3, CHUNK_LEN).rotateX(-Math.PI / 2);
    const curbGeo = new THREE.BoxGeometry(0.18, 0.2, CHUNK_LEN);
    const curbMat = new THREE.MeshLambertMaterial({ color: 0x9a8f98 });

    this.chunks = [];
    this.count = 11;
    this.n = 0;
    for (let i = 0; i < this.count; i++) {
      const g = new THREE.Group();
      const road = new THREE.Mesh(roadGeo, roadMat); g.add(road);
      [-1, 1].forEach((s) => {
        const sw = new THREE.Mesh(swGeo, swMat); sw.position.set(s * 5.55, 0.2, 0); g.add(sw);
        const cb = new THREE.Mesh(curbGeo, curbMat); cb.position.set(s * 3.99, 0.1, 0); g.add(cb);
      });
      g.userData.decor = null;
      g.position.z = 24 - i * CHUNK_LEN;
      this._fill(g);
      this.group.add(g);
      this.chunks.push(g);
    }
    // 하늘 / 안개
    scene.background = skyTexture();
    const far = opts.fogFar || 170;
    scene.fog = new THREE.Fog(0x6b3a62, opts.fogNear || 45, far);
  }

  _fill(chunk) {
    if (chunk.userData.decor) chunk.remove(chunk.userData.decor);
    this.n++;
    const src = this.n % 9 === 0 ? this.arch : this.variants[Math.floor(Math.random() * this.variants.length)];
    const d = src.clone();
    chunk.add(d);
    chunk.userData.decor = d;
  }

  /** 월드를 d만큼 플레이어 쪽(+z)으로 이동. 뒤로 지나간 구간은 맨 앞으로 재배치 */
  scroll(d) {
    let minZ = Infinity;
    for (const c of this.chunks) { c.position.z += d; if (c.position.z < minZ) minZ = c.position.z; }
    for (const c of this.chunks) {
      if (c.position.z > 3 * CHUNK_LEN / 2 + 14) {
        minZ -= CHUNK_LEN;
        c.position.z = minZ;
        this._fill(c);
      }
    }
  }
}

export { MATS };
