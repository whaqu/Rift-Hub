/**
 * 먹자골목 런 — 지오메트리 빌더
 *
 * 건물/소품을 "버킷"에 모아서 재질별로 하나의 메쉬로 합칩니다 (드로우콜 최소화).
 *   lit  : 조명을 받는 정점 색 재질 (벽, 지붕, 차체 …)
 *   glow : 조명 무관 발광 정점 색 재질 (등불, 헤드라이트 …)
 *   atl  : 텍스처 아틀라스 (간판, 창문, 트럭 옆면 …)
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { getAtlas } from './art.js';

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _v = new THREE.Vector3();
const _s = new THREE.Vector3();

/** 위치(x,y,z) / 회전(rx,ry,rz) / 크기(sx,sy,sz) 행렬 */
export function xf(x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) {
  _e.set(rx, ry, rz, 'XYZ');
  _q.setFromEuler(_e);
  _v.set(x, y, z);
  _s.set(sx, sy, sz);
  return new THREE.Matrix4().compose(_v, _q, _s);
}

const PRIM = {
  box: new THREE.BoxGeometry(1, 1, 1),
  sph: new THREE.SphereGeometry(1, 10, 6),
  ico: new THREE.SphereGeometry(1, 6, 4),
  sphHi: new THREE.SphereGeometry(1, 22, 14),
  dome: new THREE.SphereGeometry(1, 16, 6, 0, Math.PI * 2, 0, Math.PI / 2),
  cyl: new THREE.CylinderGeometry(1, 1, 1, 14),
  cylLo: new THREE.CylinderGeometry(1, 1, 1, 8),
  cone: new THREE.ConeGeometry(1, 1, 14),
};
const torusCache = new Map();
export function torusGeo(R, r, arc = Math.PI * 2) {
  const k = `${R}|${r}|${arc}`;
  if (!torusCache.has(k)) torusCache.set(k, new THREE.TorusGeometry(R, r, 8, 28, arc));
  return torusCache.get(k);
}
export { PRIM };

export function tint(geo, hex) {
  const c = new THREE.Color(hex);
  const n = geo.attributes.position.count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b; }
  geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return geo;
}

export const MATS = {
  lit: new THREE.MeshLambertMaterial({ vertexColors: true }),
  glow: new THREE.MeshBasicMaterial({ vertexColors: true }),
  atl: null,
};
export function initMats() {
  if (!MATS.atl) {
    MATS.atl = new THREE.MeshBasicMaterial({ map: getAtlas(), side: THREE.DoubleSide, alphaTest: 0.4 });
  }
}

/** 4점 사각형 (p0..p3 은 반시계) → 지오메트리. rect=[u0,v0,u1,v1] 이면 p0=좌하, p1=우하, p2=우상, p3=좌상 */
function quadGeo(p, rect, facing) {
  let [a, b, c, d] = p.map((q) => new THREE.Vector3(...q));
  let n = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(d, a)).normalize();
  let order = [0, 1, 2, 3];
  if (facing && n.dot(new THREE.Vector3(...facing)) < 0) { n.negate(); order = [1, 0, 3, 2]; [a, b, c, d] = [b, a, d, c]; }
  const pos = [a, b, c, d].flatMap((v) => [v.x, v.y, v.z]);
  const nor = [0, 1, 2, 3].flatMap(() => [n.x, n.y, n.z]);
  const [u0, v0, u1, v1] = rect || [0, 0, 1, 1];
  const uvBase = [[u0, v0], [u1, v0], [u1, v1], [u0, v1]];
  const uv = order.flatMap((i) => uvBase[i]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  return g;
}

export class Bucket {
  constructor() { this.lit = []; this.glow = []; this.atl = []; }

  _add(kind, prim, hex, m) {
    const g = prim.clone();
    g.applyMatrix4(m);
    if (kind !== 'atl') tint(g, hex);
    this[kind].push(g);
  }
  box(kind, hex, cx, cy, cz, w, h, d, rx = 0, ry = 0, rz = 0) { this._add(kind, PRIM.box, hex, xf(cx, cy, cz, rx, ry, rz, w, h, d)); }
  sph(kind, hex, cx, cy, cz, sx, sy = sx, sz = sx, rx = 0, ry = 0, rz = 0) { this._add(kind, PRIM.sph, hex, xf(cx, cy, cz, rx, ry, rz, sx, sy, sz)); }
  dome(kind, hex, cx, cy, cz, sx, sy = sx, sz = sx, rx = 0, ry = 0, rz = 0) { this._add(kind, PRIM.dome, hex, xf(cx, cy, cz, rx, ry, rz, sx, sy, sz)); }
  /** 원기둥: 반지름 r, 높이 h (기본 축 Y) */
  cyl(kind, hex, cx, cy, cz, r, h, rx = 0, ry = 0, rz = 0, rz2 = r) { this._add(kind, PRIM.cyl, hex, xf(cx, cy, cz, rx, ry, rz, r, h, rz2)); }
  cone(kind, hex, cx, cy, cz, r, h, rx = 0, ry = 0, rz = 0) { this._add(kind, PRIM.cone, hex, xf(cx, cy, cz, rx, ry, rz, r, h, r)); }
  torus(kind, hex, geo, m) { this._add(kind, geo, hex, m); }
  /** 임의 지오메트리를 행렬 적용해서 추가 (이미 색이 칠해진 것은 hex=undefined) */
  raw(kind, geo, m, hex) {
    const g = geo.clone(); g.applyMatrix4(m);
    if (hex !== undefined && kind !== 'atl') tint(g, hex);
    this[kind].push(g);
  }
  /** 두 점 사이의 가는 막대 (케이블 등). XY 평면 기준 */
  seg(kind, hex, a, b, t) {
    const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
    const len = Math.hypot(dx, dy, dz);
    const cx = (a[0] + b[0]) / 2, cy = (a[1] + b[1]) / 2, cz = (a[2] + b[2]) / 2;
    const m = new THREE.Matrix4().lookAt(new THREE.Vector3(0, 0, 0), new THREE.Vector3(dx, dy, dz), new THREE.Vector3(0, 1, 0));
    const q = new THREE.Quaternion().setFromRotationMatrix(m);
    const full = new THREE.Matrix4().compose(new THREE.Vector3(cx, cy, cz), q, new THREE.Vector3(t, t, len));
    this._add(kind, PRIM.box, hex, full);
  }
  /** 색 사각형 (lit / glow) */
  quadColor(kind, hex, pts, facing) { const g = quadGeo(pts, null, facing); tint(g, hex); this[kind].push(g); }
  /** 아틀라스 사각형 */
  quadAtlas(rect, pts) { this.atl.push(quadGeo(pts, rect, null)); }

  build() {
    const grp = new THREE.Group();
    const add = (list, mat) => {
      if (!list.length) return;
      const merged = mergeGeometries(list, false);
      if (!merged) { console.warn('merge failed'); return; }
      grp.add(new THREE.Mesh(merged, mat));
    };
    add(this.lit, MATS.lit);
    add(this.glow, MATS.glow);
    add(this.atl, MATS.atl);
    return grp;
  }
}

/* ───────── 햄버거 ─────────
 * 아래 빵 / 패티 / 치즈 / 토마토 / 양상추 / 위 빵(참깨). 코인, 트럭 지붕 장식, 캐릭터 손에 모두 같은 모델을 씁니다. */
export function burgerParts() {
  const parts = [];
  const put = (prim, hex, x, y, z, sx, sy, sz, rx = 0, ry = 0, rz = 0) => {
    const g = prim.clone(); g.applyMatrix4(xf(x, y, z, rx, ry, rz, sx, sy, sz)); tint(g, hex); parts.push(g);
  };
  put(PRIM.cyl, 0xdc9a3e, 0, -0.2, 0, 0.4, 0.14, 0.4);            // 아래 빵
  put(PRIM.sph, 0xdc9a3e, 0, -0.22, 0, 0.4, 0.07, 0.4);
  put(PRIM.cyl, 0x4a2616, 0, -0.1, 0, 0.43, 0.13, 0.43);          // 패티
  put(PRIM.box, 0xffd23a, 0, -0.025, 0, 0.78, 0.035, 0.78, 0, Math.PI / 4, 0); // 치즈 (모서리가 늘어짐)
  put(PRIM.cyl, 0xe5392b, 0, 0.0, 0, 0.37, 0.05, 0.37);           // 토마토
  put(PRIM.cyl, 0x5cc43c, 0, 0.045, 0, 0.45, 0.04, 0.45);         // 양상추
  put(PRIM.sph, 0x5cc43c, 0, 0.045, 0, 0.45, 0.05, 0.45);
  put(PRIM.dome, 0xe9a948, 0, 0.06, 0, 0.46, 0.4, 0.46);          // 위 빵
  const seeds = [[0.0, 0.43, 0.0], [0.17, 0.4, 0.14], [-0.17, 0.4, 0.12], [0.12, 0.38, -0.2], [-0.14, 0.38, -0.18], [0.26, 0.3, -0.04], [-0.27, 0.3, 0.03]];
  seeds.forEach(([x, y, z]) => put(PRIM.ico, 0xfff3d0, x, y, z, 0.05, 0.025, 0.035, 0, Math.random() * 3, 0));
  return parts;
}
let burgerGeo = null;
export function burgerGeometry() {
  if (!burgerGeo) burgerGeo = mergeGeometries(burgerParts(), false);
  return burgerGeo;
}
/** 버킷에 햄버거 한 개 추가 */
export function addBurger(bucket, m) {
  burgerParts().forEach((g) => { g.applyMatrix4(m); bucket.lit.push(g); });
}
