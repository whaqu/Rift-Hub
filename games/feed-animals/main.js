/**
 * 동물에게 먹이를 던지세요 — 게임 루프
 *
 * 흐름: 철봉 훈련(힘 레벨↑) → 던지기 게이지 → 먹이 비행 → 착지 거리로 구역 결정
 *       → 동물 포획(크기/변이 굴림) → 기지 우리에서 초당 수익 → 상점/판매/도감
 *
 * 저장·랭킹: localStorage + Rift-Hub Supabase(feed_animals_*) 동기화. 서버가 안 되면 로컬만 사용.
 */
import * as THREE from 'three';
import { requireHubLaunch } from '../../shared/gate.js';
import { initInputMode, onInputModeChange } from '../../shared/input.js';
import { createRenderer } from '../../shared/render.js';
import {
  getQualityPreset, setQualityPreset, QUALITY_PRESETS, applyQualityToRenderer, applyQualityToScene,
} from '../../shared/quality.js';
import {
  ZONES, FOODS, BARS, TRAIN, THROW, SIZES, MUTATIONS, RARITIES, ANIMALS, animalById, PLOT, SELL_MULT,
  OFFLINE_CAP_SEC, zoneIndexAt, depthInZone, throwDistance, xpForNext, plotUpgradeCost, indexReward, fmt,
} from './data.js';
import { buildWorld, buildLeaderboards, drawLeaderboard, makeLabelSprite, SPOTS, BASE, LANE_DROP } from './world.js';
import {
  createPlayer, posePlayer, createBar, createFood, createAnimal, animateAnimal, applyMutation, updateRainbow,
} from './models.js';
import { loadSave, writeSave, adoptSave, clearSave, animalIncome, plotAnimals, totalIncome } from './save.js';
import { getNickname } from '../../shared/auth.js';
import { claimServerQuest } from '../../shared/rift-token.js';
import { questById } from '../../shared/quests.js';
import { cloud } from './cloud.js';
import { loadRanking, submitRanking, removeRanking, hasRankingName, topBy } from './ranking.js';

const SLUG = 'feed-animals';
const FOOD_EMOJI = {
  carrot: '🥕', apple: '🍎', banana: '🍌', cheese: '🧀', melon: '🍉', bread: '🍞', cake: '🍰', sushi: '🍣', steak: '🥩', starcandy: '⭐', pizza: '🍕', icecream: '🍦', lobster: '🦞', goldapple: '🍏',
};
const $ = (s) => document.querySelector(s);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const rand = (a, b) => a + Math.random() * (b - a);
const money$ = (n) => '$' + fmt(n);
const hexStr = (c) => '#' + new THREE.Color(c).getHexString();

function h(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}
function lerpAngle(a, b, k) {
  const d = ((((b - a + Math.PI) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)) - Math.PI;
  return a + d * k;
}
function disposeObj(obj) {
  obj.traverse((o) => {
    if (o.geometry) o.geometry.dispose();
    if (o.isSprite) { o.material.map?.dispose(); o.material.dispose(); }
  });
  obj.userData.materials?.forEach((m) => m.dispose());
}

if (requireHubLaunch(SLUG)) boot();

/** 서버에 더 진행된 저장이 있으면 로컬에 반영한 뒤 시작 (서버가 안 되면 바로 시작) */
async function boot() {
  try {
    const srv = await cloud.load();
    const acct = getNickname();          // 로그인한 계정 닉네임 (손님이면 null)
    const local = loadSave();
    if (acct) {
      // 계정은 서버 저장이 기준. 서버에 아직 없으면 이 기기의 손님 진행을 계정으로 올린다.
      if (srv) adoptSave({ ...srv.save, name: srv.name, owner: acct });
      else if (local.owner && local.owner !== acct) clearSave(); // 다른 계정의 로컬 진행은 쓰지 않음
    } else if (local.owner) {
      clearSave();                       // 로그아웃 상태에서 이전 계정의 진행을 이어받지 않음
    } else if (srv) {
      const fresh = !local.animals.length && !local.earned;
      if (fresh || (srv.save.earned || 0) > (local.earned || 0)) adoptSave({ ...srv.save, name: srv.name });
    }
  } catch { /* 로컬로 진행 */ }
  init();
}

function init() {
  /* ───────── 렌더러 / 씬 / 조명 ───────── */
  const stage = $('#stage');
  const renderer = createRenderer(stage);
  renderer.toneMapping = THREE.NoToneMapping; // 블록 스타일은 채도를 살린다
  const qKey = getQualityPreset();
  const Q = QUALITY_PRESETS[qKey];
  applyQualityToRenderer(renderer, qKey);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(ZONES[0].sky);
  const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 1000);

  const hemi = new THREE.HemisphereLight(0xffffff, 0xb8c8ff, 1.9);
  const sun = new THREE.DirectionalLight(0xfff4dd, 2.3);
  sun.castShadow = Q.shadows;
  sun.shadow.camera.left = -45; sun.shadow.camera.right = 45;
  sun.shadow.camera.top = 45; sun.shadow.camera.bottom = -45;
  sun.shadow.camera.near = 1; sun.shadow.camera.far = 140;
  sun.shadow.bias = -0.0006;
  scene.add(hemi, sun, sun.target);
  applyQualityToScene(scene, camera, qKey);
  camera.far = Math.max(camera.far, 260);
  camera.updateProjectionMatrix();

  const world = buildWorld(scene);
  const boards = buildLeaderboards(world);

  /* ───────── 상태 ───────── */
  const save = loadSave();
  const account = getNickname();         // 로그인했으면 닉네임은 계정 닉네임으로 고정
  if (account) {
    if (save.name && save.name !== account) removeRanking(save.name);
    save.name = account;
  }
  save.owner = account;
  if (!save.name) save.name = '손님' + Math.floor(1000 + Math.random() * 9000);

  const S = {
    mode: 'walk', t: 0, ui: false, shiftLock: false, ff: false,
    meterT: 0, meterV: 0, bonus: 0, dist: 0,
    food: null, landX: 0, fT: 0, fDur: 1, apex: 10,
    catch: null, lastZone: 0, bannerT: 0,
    rep: 0, repT: 0, nextBonus: 5, bonusLife: 0,
    luck: 1,
  };
  let incomeCache = null;
  const invalidate = () => { incomeCache = null; };

  const player = createPlayer();
  player.position.copy(SPOTS.spawn);
  scene.add(player);
  const bar = createBar(BARS[save.bar].color);
  bar.position.copy(SPOTS.bar);
  scene.add(bar);

  const keys = new Set();
  const joy = { x: 0, y: 0 }; // 가상 조이스틱 값 (-1~1)
  let touchUI = false;
  const cam = { yaw: Math.PI, pitch: 0.4, dist: 15 };
  const camPos = new THREE.Vector3();
  const camLook = new THREE.Vector3();
  let camInit = false;

  /* ───────── HUD / 알림 ───────── */
  function toast(msg) {
    const d = h('div', 'toast', msg);
    $('#toasts').appendChild(d);
    setTimeout(() => d.remove(), 3000);
  }
  const _v = new THREE.Vector3();
  function floater(text, worldPos, color = '#6fd8ff') {
    _v.copy(worldPos).project(camera);
    const d = h('div', 'floater outline', text);
    d.style.left = `${(_v.x * 0.5 + 0.5) * innerWidth}px`;
    d.style.top = `${(-_v.y * 0.5 + 0.5) * innerHeight}px`;
    d.style.color = color;
    $('#floaters').appendChild(d);
    setTimeout(() => d.remove(), 1100);
  }
  function setMode(m) {
    S.mode = m;
    S.t = 0;
    $('#meter').hidden = m !== 'aim';
    if (m !== 'flight') S.ff = false;
    $('#luck').hidden = !['aim', 'throw', 'flight'].includes(m);
    if (!['flight', 'land'].includes(m)) $('#zoneBanner').hidden = true;
  }
  const luckOf = () => 1 + Math.max(0, FOODS.findIndex((f) => f.id === save.food)) * 0.5;

  /* ───────── 저장 / 랭킹 ───────── */
  const fmtFor = { earned: (v) => money$(v), level: (v) => fmt(v), bestDist: (v) => fmt(v) + 'm' };
  const boardRows = () => cloud.board?.rows ?? loadRanking();
  function refreshBoards() {
    const list = boardRows();
    boards.forEach((b) => drawLeaderboard(b, topBy(list, b.key), fmtFor[b.key]));
  }
  function persist() {
    writeSave(save);
    submitRanking({ name: save.name, earned: save.earned, level: save.level, bestDist: save.bestDist });
    refreshBoards();
    cloud.sync(save.name, save).then(onSynced);
  }
  function onSynced(r) {
    // 리프트 토큰: 힘 레벨 목표를 넘으면 서버에 신청 (서버가 저장된 기록으로 판정)
    if (r && r.ok && save.level >= questById('feed-level-300').goal) claimServerQuest('feed-level-300');
    if (r && r.error === 'name_taken' && account) {
      toast('계정 닉네임이 다른 기록과 겹쳐요. 허브에서 문의해 주세요.');
    } else if (r && r.error === 'name_taken') { // 서버에 같은 닉네임이 이미 있음 → 새 손님 이름으로
      save.name = '손님' + Math.floor(1000 + Math.random() * 9000);
      toast(`닉네임이 겹쳐서 ${save.name}(으)로 바꿨어요`);
      persist();
    }
  }
  const pullBoard = () => cloud.fetchBoard(true).then((b) => { if (b) refreshBoards(); });
  // 랭킹판 반영 주기: 5초 (내 기록 올리기 + 전체 랭킹 받기). 탭이 숨겨져 있으면 받기는 건너뜀.
  const BOARD_REFRESH_MS = 5000;
  setInterval(() => { if (!document.hidden) pullBoard(); }, BOARD_REFRESH_MS);
  setInterval(persist, BOARD_REFRESH_MS);
  addEventListener('beforeunload', () => writeSave(save));
  pullBoard();

  // 오프라인 수익
  {
    const inc = totalIncome(save);
    const sec = Math.min(OFFLINE_CAP_SEC, (Date.now() - save.lastSeen) / 1000);
    if (sec > 30 && inc > 0) {
      const g = inc * sec;
      save.money += g;
      save.earned += g;
      setTimeout(() => toast(`💤 오프라인 수익 +${money$(g)}`), 800);
    }
  }

  /* ───────── 우리(기지)의 동물 ───────── */
  const pen = new Map();
  const P = SPOTS.pen;
  function penBounds(scale) {
    const m = 2 + scale * 0.9;
    return {
      x0: P.cx - P.w / 2 + m, x1: P.cx + P.w / 2 - m,
      z0: P.cz - P.d / 2 + m, z1: P.cz + P.d / 2 - m,
    };
  }
  function animalTitle(a) {
    const def = animalById[a.id];
    return [MUTATIONS[a.mut].name, a.size ? SIZES[a.size].name : '', def.name].filter(Boolean).join(' ');
  }
  function makeAnimalMesh(a) {
    const def = animalById[a.id];
    const obj = createAnimal(def);
    applyMutation(obj, MUTATIONS[a.mut]);
    obj.scale.setScalar(SIZES[a.size].scale);
    return obj;
  }
  function spawnPenAnimal(a) {
    const obj = makeAnimalMesh(a);
    const s = SIZES[a.size].scale;
    const b = penBounds(s);
    obj.position.set(rand(b.x0, b.x1), 0, rand(b.z0, b.z1));
    const label = makeLabelSprite(animalTitle(a), {
      size: 30, color: '#ffffff', stroke: '#1b1f2a', sub: `${money$(animalIncome(a))}/s`, subColor: '#7dff7a',
    });
    label.position.y = obj.userData.height + 0.9;
    label.scale.multiplyScalar(1 / s);
    obj.add(label);
    scene.add(obj);
    pen.set(a.uid, { obj, s, target: null, wait: rand(0, 2), ry: rand(0, 6.28), phase: rand(0, 6) });
  }
  function syncPen() {
    const placed = plotAnimals(save);
    const ids = new Set(placed.map((a) => a.uid));
    for (const [uid, p] of pen) {
      if (!ids.has(uid)) { scene.remove(p.obj); disposeObj(p.obj); pen.delete(uid); }
    }
    for (const a of placed) if (!pen.has(a.uid)) spawnPenAnimal(a);
  }
  function updatePen(dt, time) {
    for (const p of pen.values()) {
      let moving = false;
      if (p.wait > 0) {
        p.wait -= dt;
      } else {
        if (!p.target) {
          const b = penBounds(p.s);
          p.target = new THREE.Vector3(rand(b.x0, b.x1), 0, rand(b.z0, b.z1));
        }
        const dx = p.target.x - p.obj.position.x;
        const dz = p.target.z - p.obj.position.z;
        const d = Math.hypot(dx, dz);
        if (d < 0.3) { p.target = null; p.wait = rand(1, 4); } else {
          const sp = 2.2 * dt;
          p.obj.position.x += (dx / d) * sp;
          p.obj.position.z += (dz / d) * sp;
          p.ry = lerpAngle(p.ry, Math.atan2(-dz, dx), 0.15);
          moving = true;
        }
      }
      p.obj.rotation.y = p.ry;
      animateAnimal(p.obj, time + p.phase, moving);
      updateRainbow(p.obj, time);
    }
  }

  /* ───────── 상호작용 지점 ───────── */
  const SPOT_LIST = [
    { id: 'throw', pos: SPOTS.throwPad, r: 4, label: '먹이 던지기', act: () => enterAim() },
    { id: 'bar', pos: SPOTS.bar, r: 4.5, label: '철봉 훈련', act: () => enterTrain() },
    { id: 'shop', pos: SPOTS.shop, r: 5, label: '먹이 상점', act: () => openShop() },
    { id: 'sell', pos: SPOTS.sell, r: 5, label: '동물 판매', act: () => openAnimals() },
  ];
  let nearSpot = null;
  function findNearSpot() {
    let best = null;
    let bd = 1e9;
    for (const s of SPOT_LIST) {
      const d = Math.hypot(player.position.x - s.pos.x, player.position.z - s.pos.z);
      if (d < s.r && d < bd) { best = s; bd = d; }
    }
    return best;
  }

  /* ───────── 걷기 ───────── */
  function updateWalk(dt, time) {
    let fwd = 0;
    let right = 0;
    if (!S.ui) {
      if (keys.has('KeyW') || keys.has('ArrowUp')) fwd += 1;
      if (keys.has('KeyS') || keys.has('ArrowDown')) fwd -= 1;
      if (keys.has('KeyD') || keys.has('ArrowRight')) right += 1;
      if (keys.has('KeyA') || keys.has('ArrowLeft')) right -= 1;
      fwd -= joy.y;   // 가상 조이스틱 (위로 밀면 앞으로)
      right += joy.x;
    }
    const fx = -Math.cos(cam.yaw), fz = -Math.sin(cam.yaw);
    const rx = Math.sin(cam.yaw), rz = -Math.cos(cam.yaw);
    let dx = fx * fwd + rx * right;
    let dz = fz * fwd + rz * right;
    const len = Math.hypot(dx, dz);
    let speed = 0;
    if (len > 0) {
      dx /= len; dz /= len;
      speed = 9 * Math.min(1, len); // 조이스틱은 민 만큼 천천히
      player.position.x = clamp(player.position.x + dx * speed * dt, BASE.minX + 1.5, BASE.maxX - 1.5);
      player.position.z = clamp(player.position.z + dz * speed * dt, BASE.minZ + 2, BASE.maxZ - 2);
      player.rotation.y = lerpAngle(player.rotation.y, Math.atan2(-dz, dx), 0.25);
    }
    if (S.shiftLock) {
      // 쉬프트 락: 캐릭터가 항상 카메라가 보는 방향을 향함 (A/D는 옆걸음)
      player.rotation.y = lerpAngle(player.rotation.y, Math.atan2(Math.sin(cam.yaw), -Math.cos(cam.yaw)), 0.3);
    }
    posePlayer(player, 'walk', time, speed);
  }

  /* ───────── 훈련 ───────── */
  function addXp(n) {
    save.xp += n;
    let up = 0;
    for (let need = xpForNext(save.level); save.xp >= need; need = xpForNext(save.level)) {
      save.xp -= need;
      save.level += 1;
      up += 1;
    }
    if (up) floater(`💪 레벨 ${save.level}!`, player.position.clone().add(new THREE.Vector3(0, 5.5, 0)), '#7dff7a');
  }
  function enterTrain() {
    if (S.mode !== 'walk') return;
    setMode('train');
    player.position.set(SPOTS.bar.x, 0, SPOTS.bar.z);
    player.rotation.y = 0;
    S.repT = 0; S.rep = 0; S.nextBonus = rand(...TRAIN.bonusEvery); S.bonusLife = 0;
    $('#trainBar').hidden = false;
    $('#prompt').hidden = true;
  }
  function exitTrain() {
    if (S.mode !== 'train') return;
    player.position.set(SPOTS.bar.x + 3.5, 0, SPOTS.bar.z - 4.5);
    setMode('walk');
    $('#trainBar').hidden = true;
    $('#bonusBtn').hidden = true;
    persist();
  }
  function updateTrain(dt) {
    const xp = BARS[save.bar].xp;
    S.repT += dt;
    while (S.repT >= TRAIN.repInterval) {
      S.repT -= TRAIN.repInterval;
      S.rep += 1;
      addXp(xp);
      floater(`+${fmt(xp)}`, player.position.clone().add(new THREE.Vector3(0, 4.2, 0)));
    }
    posePlayer(player, 'hang', S.t);
    const btn = $('#bonusBtn');
    if (btn.hidden) {
      S.nextBonus -= dt;
      if (S.nextBonus <= 0) {
        btn.style.left = `${rand(0.28, 0.66) * innerWidth}px`;
        btn.style.top = `${rand(0.28, 0.58) * innerHeight}px`;
        btn.hidden = false;
        S.bonusLife = 2.6;
      }
    } else {
      S.bonusLife -= dt;
      if (S.bonusLife <= 0) { btn.hidden = true; S.nextBonus = rand(...TRAIN.bonusEvery); }
    }
    $('#trainInfo').textContent = `🏋️ 훈련 중 · 반복당 +${fmt(xp)} 경험치`;
  }
  $('#bonusBtn').addEventListener('click', () => {
    if (S.mode !== 'train') return;
    const xp = BARS[save.bar].xp * TRAIN.bonusReps;
    addXp(xp);
    floater(`⚡ +${fmt(xp)}`, player.position.clone().add(new THREE.Vector3(0, 5, 0)), '#ffe34a');
    $('#bonusBtn').hidden = true;
    S.nextBonus = rand(...TRAIN.bonusEvery);
  });
  $('#stopTrain').addEventListener('click', exitTrain);
  $('#cancelAim').addEventListener('click', () => cancelAim());

  /* ───────── 던지기 ───────── */
  function enterAim() {
    if (S.mode !== 'walk') return;
    setMode('aim');
    player.position.set(SPOTS.throwPad.x, 0, 0);
    player.rotation.y = 0;
    S.meterT = 0; S.meterV = 0;
    S.luck = luckOf();
    $('#luckVal').textContent = `${S.luck.toFixed(2)}X`;
    $('#meterVal').textContent = '+0';
    $('#prompt').hidden = true;
  }
  function cancelAim() {
    if (S.mode !== 'aim') return;
    player.position.set(SPOTS.throwPad.x - 4, 0, 0);
    setMode('walk');
  }
  function updateAim(dt) {
    if (S.t > 0.35) S.meterT += dt;
    const p = (S.meterT / THROW.meterPeriod) % 2;
    S.meterV = p < 1 ? p : 2 - p;
    $('#meterFill').style.height = `${S.meterV * 100}%`;
    $('#meterVal').textContent = `+${Math.round(S.meterV * THROW.meterMax)}`;
    posePlayer(player, 'aim', S.t);
  }
  function stopMeter() {
    if (S.mode !== 'aim' || S.t < 0.35) return;
    S.bonus = Math.round(S.meterV * THROW.meterMax);
    S.dist = throwDistance(save.level + S.bonus);
    const pop = $('#powerPop');
    pop.textContent = `+${S.bonus} 파워`;
    pop.hidden = true; void pop.offsetWidth; pop.hidden = false;
    setMode('throw');
    $('#luck').hidden = false;
  }
  function launch() {
    const mesh = createFood(save.food);
    mesh.scale.setScalar(2.2);
    const x0 = SPOTS.throwPad.x + 1;
    mesh.position.set(x0, 2.6, 0);
    scene.add(mesh);
    S.food = { mesh, x0 };
    S.landX = Math.max(S.dist, 3);
    S.landY = -LANE_DROP + 0.4;
    S.fDur = clamp(1.6 + Math.sqrt(S.landX) * 0.12, 1.8, 6.5);
    S.apex = clamp(S.landX * 0.25, 5, 60);
    S.fT = 0;
    S.lastZone = 0;
    S.bannerT = 2.4;
    showBanner(0);
    setMode('flight');
  }
  function showBanner(zi) {
    $('#zoneName').textContent = `${ZONES[zi].name} ${ZONES[zi].icon}`;
    $('#zoneBanner').hidden = false;
    S.bannerT = 2.4;
  }
  function updateFlight(dt) {
    S.fT += dt * (keys.has('Space') || S.ff ? 2.5 : 1);
    const u = Math.min(1, S.fT / S.fDur);
    const e = 1 - (1 - u) ** 1.6;
    const m = S.food.mesh;
    m.position.x = S.food.x0 + (S.landX - S.food.x0) * e;
    m.position.y = 2.6 * (1 - u) + S.landY * u + S.apex * 4 * u * (1 - u);
    m.rotation.z -= dt * 10;
    m.rotation.y += dt * 4;
    const zi = zoneIndexAt(m.position.x);
    if (zi !== S.lastZone) { S.lastZone = zi; showBanner(zi); }
    if (u >= 1) land();
  }
  function land() {
    S.food.mesh.position.set(S.landX, S.landY, 0);
    S.food.mesh.rotation.set(0, 0, 0);
    save.bestDist = Math.max(save.bestDist, Math.floor(S.landX));
    setMode('land');
    $('#luck').hidden = true;
  }

  /* ───────── 포획 ───────── */
  function rollCatch(dist, foodIdx, luck) {
    const zi = zoneIndexAt(dist);
    const depth = depthInZone(dist);
    const target = clamp((foodIdx - zi * 0.8) * 0.8, 0, 3);
    const w = [0, 1, 2, 3].map((r) => (depth < r * 0.22 ? 0 : Math.exp(-((r - target) ** 2) / 0.9)));
    w[0] = Math.max(w[0], 1e-4);
    let x = Math.random() * w.reduce((s, v) => s + v, 0);
    let rank = 0;
    for (let i = 0; i < 4; i++) { x -= w[i]; if (x <= 0) { rank = i; break; } }
    const def = ANIMALS.find((a) => a.zone === zi && a.rank === rank);
    let size = 0;
    for (let i = SIZES.length - 1; i >= 1; i--) if (Math.random() < SIZES[i].chance * luck) { size = i; break; }
    let mut = 0;
    for (let i = MUTATIONS.length - 1; i >= 1; i--) if (Math.random() < MUTATIONS[i].chance * luck) { mut = i; break; }
    return { def, size, mut, zi, rank };
  }
  function startCatch() {
    const r = rollCatch(S.landX, FOODS.findIndex((f) => f.id === save.food), S.luck);
    const a = { id: r.def.id, size: r.size, mut: r.mut };
    const obj = makeAnimalMesh(a);
    const startX = S.landX + 26;
    obj.position.set(startX, -LANE_DROP, rand(-3, 3));
    obj.rotation.y = Math.PI;
    scene.add(obj);
    S.catch = { ...r, a, obj, startX, scale: SIZES[r.size].scale, h: obj.userData.height * SIZES[r.size].scale, shown: false };
    setMode('catch');
  }
  function updateCatch(dt, time) {
    const c = S.catch;
    const t = S.t;
    const foodS = 2.2;
    if (t < 1.5) {
      const k = 1 - (1 - t / 1.5) ** 2;
      c.obj.position.x = c.startX + (S.landX + 1.8 * c.scale - c.startX) * k;
      c.obj.rotation.y = Math.PI;
      animateAnimal(c.obj, time, true);
    } else if (t < 2.5) {
      c.obj.position.y = -LANE_DROP + Math.abs(Math.sin((t - 1.5) * 14)) * 0.15 * c.scale;
      S.food.mesh.scale.setScalar(Math.max(0.01, foodS * (1 - (t - 1.5))));
      animateAnimal(c.obj, time, false);
    } else if (!c.shown) {
      c.shown = true;
      c.obj.position.y = -LANE_DROP;
      showCard();
      setMode('card');
      S.catch = c;
    }
    updateRainbow(c.obj, time);
  }
  function showCard() {
    const c = S.catch;
    const def = c.def;
    const isNew = !save.discovered[def.id];
    const inc = animalIncome(c.a);
    $('#catchRarity').textContent = RARITIES[def.rank].name;
    $('#catchRarity').style.color = RARITIES[def.rank].color;
    $('#catchName').textContent = def.name;
    const tags = $('#catchTags');
    tags.replaceChildren();
    const addTag = (txt, bg) => { const t = h('span', 'tag', txt); t.style.background = bg; tags.appendChild(t); };
    if (isNew) addTag('✨ 새로운 동물!', '#7dff7a');
    if (c.size) addTag(SIZES[c.size].name, '#ffd23f');
    if (c.mut) addTag(MUTATIONS[c.mut].name, c.mut === 5 ? 'linear-gradient(90deg,#ff5a5a,#ffd23f,#4fd84a,#4fb3ff,#b46bff)' : hexStr(MUTATIONS[c.mut].color));
    $('#catchIncome').textContent = `${money$(inc)}/s`;
    const odds = [];
    if (c.size) odds.push(`크기 1/${fmt(Math.round(1 / (SIZES[c.size].chance * S.luck)))}`);
    if (c.mut) odds.push(`변이 1/${fmt(Math.round(1 / (MUTATIONS[c.mut].chance * S.luck)))}`);
    $('#catchOdds').textContent = `${ZONES[c.zi].name} · 행운 ${S.luck.toFixed(2)}X${odds.length ? ' · ' + odds.join(' · ') : ''}`;
    $('#catchCard').hidden = false;
  }
  function confirmCatch() {
    if (S.mode !== 'card') return;
    const c = S.catch;
    save.animals.push({ uid: save.nextUid++, id: c.a.id, size: c.a.size, mut: c.a.mut });
    save.discovered[c.a.id] = true;
    scene.remove(c.obj); disposeObj(c.obj);
    scene.remove(S.food.mesh); disposeObj(S.food.mesh);
    S.catch = null; S.food = null;
    $('#catchCard').hidden = true;
    player.position.set(SPOTS.throwPad.x - 4, 0, 0);
    player.rotation.y = 0;
    setMode('walk');
    invalidate(); syncPen(); persist();
  }
  $('#catchOk').addEventListener('click', confirmCatch);

  /* ───────── 창(패널) ───────── */
  const modal = $('#modal');
  let panel = null;
  function openPanel(def) {
    if (!['walk', 'train'].includes(S.mode)) return;
    panel = { ...def, tab: def.tabs?.[0]?.id };
    modal.hidden = false;
    S.ui = true;
    renderPanel();
  }
  function closePanel() {
    panel = null;
    modal.hidden = true;
    S.ui = false;
    persist();
  }
  function renderPanel() {
    if (!panel) return;
    $('#panelTitle').textContent = typeof panel.title === 'function' ? panel.title() : panel.title;
    const tabsEl = $('#panelTabs');
    tabsEl.replaceChildren();
    (panel.tabs || []).forEach((t) => {
      const b = h('button', t.id === panel.tab ? 'on' : '', t.label);
      b.onclick = () => { panel.tab = t.id; renderPanel(); };
      tabsEl.appendChild(b);
    });
    $('#panelBody').replaceChildren(...panel.render(panel.tab));
  }
  $('#panelClose').addEventListener('click', closePanel);
  modal.addEventListener('pointerdown', (e) => { if (e.target === modal) closePanel(); });

  function mkRow({ emo, color, title, sub, tag, btn }) {
    const r = h('div', 'row');
    if (color != null) {
      const sw = h('div', 'swatch');
      sw.style.background = hexStr(color);
      r.append(sw);
    } else r.append(h('div', 'emo', emo || ''));
    const info = h('div', 'info');
    const t = h('div', 't', title);
    if (tag) t.append(h('span', 'badge' + (tag.gray ? ' gray' : ''), tag.text));
    info.append(t, h('div', 's', sub || ''));
    r.append(info);
    if (btn) {
      const b = h('button', 'chunky ' + (btn.cls || ''), btn.text);
      b.disabled = !!btn.disabled;
      b.onclick = btn.onClick;
      r.append(b);
    }
    return r;
  }

  function buyFood(i) {
    const f = FOODS[i];
    if (save.foods.includes(f.id)) { save.food = f.id; renderPanel(); return; }
    if (save.money < f.price) return toast('💸 돈이 부족해요');
    save.money -= f.price;
    save.foods.push(f.id);
    save.food = f.id;
    toast(`${FOOD_EMOJI[f.id]} ${f.name} 구매!`);
    renderPanel(); persist();
  }
  function buyBar(i) {
    const b = BARS[i];
    if (i !== save.bar + 1) return;
    if (save.money < b.price) return toast('💸 돈이 부족해요');
    save.money -= b.price;
    save.bar = i;
    bar.userData.mat.color.set(b.color);
    toast(`🏋️ ${b.name} 구매! 반복당 경험치 +${fmt(b.xp)}`);
    renderPanel(); persist();
  }
  function buyPlot() {
    const cost = plotUpgradeCost(save.slots);
    if (save.slots >= PLOT.maxSlots) return;
    if (save.money < cost) return toast('💸 돈이 부족해요');
    save.money -= cost;
    save.slots += PLOT.slotsPerUpgrade;
    invalidate(); syncPen();
    toast(`🏡 기지 확장! 동물 칸 ${save.slots}개`);
    renderPanel(); persist();
  }
  function openShop() {
    openPanel({
      title: () => `🧺 상점  ${money$(save.money)}`,
      tabs: [{ id: 'food', label: '먹이' }, { id: 'bar', label: '철봉' }, { id: 'plot', label: '기지' }],
      render(tab) {
        if (tab === 'food') {
          return FOODS.map((f, i) => {
            const owned = save.foods.includes(f.id);
            const eq = save.food === f.id;
            return mkRow({
              emo: FOOD_EMOJI[f.id],
              title: f.name,
              sub: `행운 ${(1 + i * 0.5).toFixed(1)}X · 높은 등급일수록 희귀한 동물이 다가와요`,
              tag: eq ? { text: '장착중' } : null,
              btn: eq ? { text: '장착중', cls: 'gray', disabled: true }
                : owned ? { text: '장착', cls: 'green', onClick: () => buyFood(i) }
                  : { text: money$(f.price), onClick: () => buyFood(i), disabled: save.money < f.price },
            });
          });
        }
        if (tab === 'bar') {
          return BARS.map((b, i) => {
            const owned = i <= save.bar;
            return mkRow({
              color: b.color,
              title: b.name,
              sub: `반복당 경험치 +${fmt(b.xp)}`,
              tag: i === save.bar ? { text: '사용중' } : null,
              btn: owned ? { text: '보유', cls: 'gray', disabled: true }
                : i === save.bar + 1 ? { text: money$(b.price), onClick: () => buyBar(i), disabled: save.money < b.price }
                  : { text: '🔒', cls: 'gray', disabled: true },
            });
          });
        }
        const full = save.slots >= PLOT.maxSlots;
        return [
          mkRow({
            emo: '🏡',
            title: `기지 확장 (${save.slots}칸 → ${full ? save.slots : save.slots + PLOT.slotsPerUpgrade}칸)`,
            sub: '수익이 가장 높은 동물부터 자동으로 기지에 배치돼요.',
            btn: full ? { text: '최대', cls: 'gray', disabled: true }
              : { text: money$(plotUpgradeCost(save.slots)), onClick: buyPlot, disabled: save.money < plotUpgradeCost(save.slots) },
          }),
        ];
      },
    });
  }

  function sellAnimal(uid) {
    const i = save.animals.findIndex((a) => a.uid === uid);
    if (i < 0) return;
    const a = save.animals[i];
    const price = animalIncome(a) * SELL_MULT;
    if ((a.mut > 0 || a.size >= 2) && !confirm(`${animalTitle(a)}을(를) ${money$(price)}에 판매할까요?`)) return;
    save.money += price;
    save.animals.splice(i, 1);
    invalidate(); syncPen();
    toast(`💰 ${animalTitle(a)} 판매 +${money$(price)}`);
    renderPanel(); persist();
  }
  function sellUnplaced() {
    const placed = new Set(plotAnimals(save).map((a) => a.uid));
    const rest = save.animals.filter((a) => !placed.has(a.uid));
    if (!rest.length) return;
    const total = rest.reduce((s, a) => s + animalIncome(a) * SELL_MULT, 0);
    if (!confirm(`기지 밖 동물 ${rest.length}마리를 ${money$(total)}에 판매할까요?`)) return;
    save.money += total;
    save.animals = save.animals.filter((a) => placed.has(a.uid));
    invalidate(); syncPen();
    toast(`💰 ${rest.length}마리 판매 +${money$(total)}`);
    renderPanel(); persist();
  }
  function openAnimals() {
    openPanel({
      title: () => `🐾 동물 (${save.animals.length}마리)`,
      render() {
        const placed = plotAnimals(save);
        const placedSet = new Set(placed.map((a) => a.uid));
        const out = [];
        out.push(mkRow({
          emo: '🏡',
          title: `기지 ${placed.length}/${save.slots}칸 · ${money$(totalIncome(save))}/s`,
          sub: '수익이 높은 동물이 자동으로 기지에 배치됩니다. 판매가는 초당 수익의 20배.',
          btn: { text: '기지 밖 모두 판매', cls: 'red', onClick: sellUnplaced, disabled: save.animals.length <= placed.length },
        }));
        const sorted = [...save.animals].sort((a, b) => animalIncome(b) - animalIncome(a)).slice(0, 150);
        if (!sorted.length) out.push(h('div', 'note', '아직 동물이 없어요. 먹이를 던져서 동물을 불러 보세요!'));
        sorted.forEach((a) => {
          const def = animalById[a.id];
          const inc = animalIncome(a);
          out.push(mkRow({
            color: def.color,
            title: animalTitle(a),
            sub: `${RARITIES[def.rank].name} · ${money$(inc)}/s · 판매 ${money$(inc * SELL_MULT)}`,
            tag: placedSet.has(a.uid) ? { text: '기지' } : { text: '보관', gray: true },
            btn: { text: '판매', cls: 'red', onClick: () => sellAnimal(a.uid) },
          }));
        });
        return out;
      },
    });
  }
  function openIndex() {
    openPanel({
      title: '📘 동물 인덱스',
      render() {
        const out = [];
        ZONES.forEach((z, zi) => {
          const list = ANIMALS.filter((a) => a.zone === zi);
          const got = list.filter((a) => save.discovered[a.id]).length;
          const head = h('div', 'zoneHead');
          head.append(h('span', '', `${z.icon} ${z.name}  ${got}/${list.length}`));
          if (got === list.length) {
            const done = save.rewarded.includes(zi);
            const reward = indexReward(zi);
            const b = h('button', 'chunky ' + (done ? 'gray' : 'green'), done ? '보상 받음' : `보상 ${money$(reward)}`);
            b.disabled = done;
            b.onclick = () => {
              save.rewarded.push(zi);
              save.money += reward;
              toast(`📘 ${z.name} 완성! +${money$(reward)}`);
              renderPanel(); persist();
            };
            head.append(b);
          }
          const grid = h('div', 'grid4');
          list.forEach((a) => {
            const ok = save.discovered[a.id];
            const c = h('div', 'idx' + (ok ? '' : ' unk'));
            const sw = h('div', 'swatch');
            sw.style.background = ok ? hexStr(a.color) : '#1b2438';
            c.append(sw, h('div', '', ok ? a.name : '???'));
            c.append(h('div', 'note', ok ? RARITIES[a.rank].name : ''));
            grid.append(c);
          });
          out.push(head, grid);
        });
        return out;
      },
    });
  }
  let panelFetched = false;
  function openRanking() {
    panelFetched = false;
    const defs = [
      { id: 'earned', label: '💰 총 수익', fmt: money$ },
      { id: 'level', label: '💪 힘', fmt: (v) => fmt(v) },
      { id: 'bestDist', label: '🎯 최고 거리', fmt: (v) => fmt(v) + 'm' },
    ];
    openPanel({
      title: '🏆 랭킹',
      tabs: defs.map((d) => ({ id: d.id, label: d.label })),
      render(tab) {
        const d = defs.find((x) => x.id === tab);
        if (!panelFetched) {
          panelFetched = true;
          persist();
          cloud.fetchBoard(true).then((b) => { if (b) { refreshBoards(); if (panel?.title === '🏆 랭킹') renderPanel(); } });
        }
        const all = [...boardRows()].sort((a, b) => b[d.id] - a[d.id]);
        const out = [];
        const srv = cloud.board;
        const rk = srv?.me ? { earned: srv.me.rankEarned, level: srv.me.rankLevel, bestDist: srv.me.rankDist }[d.id] : 0;
        const me = all.findIndex((r) => r.name === save.name);
        out.push(h('div', 'note', rk
          ? `내 순위: ${rk}위 / ${srv.total}명 · ${d.fmt(srv.me[d.id])}`
          : me >= 0
            ? `내 순위: ${me + 1}위 / ${all.length}명 · ${d.fmt(all[me][d.id])}`
            : '아직 기록이 없어요.'));
        all.slice(0, 20).forEach((r, i) => {
          const row = mkRow({
            emo: i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : `${i + 1}`,
            title: r.name,
            sub: d.fmt(r[d.id]),
            tag: r.name === save.name ? { text: '나' } : null,
          });
          out.push(row);
        });
        out.push(h('div', 'note', cloud.online
          ? '※ 전체 플레이어 랭킹 (서버). 상위 20명만 표시돼요.'
          : '※ 서버에 연결되지 않아 이 브라우저의 기록만 표시 중이에요.'));
        return out;
      },
    });
  }
  function openSettings() {
    openPanel({
      title: '⚙️ 설정',
      render() {
        const out = [];
        const nameRow = h('div', 'field');
        if (account) {
          // 로그인 상태: 닉네임은 허브 계정 닉네임으로 고정
          out.push(h('div', 'zoneHead', '닉네임 (랭킹에 표시)'), h('div', 'note', `👤 ${account} — 허브 계정 닉네임이에요. 어느 기기에서든 이 계정으로 로그인하면 진행을 이어서 할 수 있어요.`));
        }
        const input = h('input');
        input.value = save.name;
        input.maxLength = 12;
        input.placeholder = '닉네임 (12자 이내)';
        const ok = h('button', 'chunky green', '저장');
        ok.onclick = async () => {
          const n = input.value.trim().slice(0, 12);
          if (!n || n === save.name) return;
          const r = cloud.enabled ? await cloud.sync(n, save, true) : null;
          if (r && r.error === 'name_taken') return toast('이미 랭킹에 있는 닉네임이에요');
          if (!r && hasRankingName(n)) return toast('이미 랭킹에 있는 닉네임이에요');
          removeRanking(save.name); // 이전 닉네임의 랭킹 기록은 삭제 (서버는 같은 행의 이름이 바뀌므로 자동)
          save.name = n;
          toast(`닉네임: ${n} (이전 닉네임 기록은 삭제됨)`);
          persist();
        };
        nameRow.append(input, ok);
        if (!account) {
          out.push(h('div', 'zoneHead', '닉네임 (랭킹에 표시)'), nameRow);
          out.push(h('div', 'note', '💡 허브에서 회원가입/로그인하면 어느 기기에서든 이 진행을 이어서 할 수 있어요. 같은 닉네임으로 가입하면 지금 진행을 그대로 이어받아요.'));
        }
        out.push(h('div', 'zoneHead', '그래픽 품질'));
        Object.entries(QUALITY_PRESETS).forEach(([key, q]) => {
          out.push(mkRow({
            emo: key === 'high' ? '✨' : '⚡',
            title: q.name,
            sub: key === 'high' ? '그림자·넓은 시야. 해상도는 그대로.' : '저사양용. 그림자 끄고 시야 거리를 줄여요. 해상도는 그대로.',
            tag: key === qKey ? { text: '사용중' } : null,
            btn: key === qKey ? { text: '사용중', cls: 'gray', disabled: true } : { text: '적용 (새로고침)', onClick: () => { setQualityPreset(key); writeSave(save); location.reload(); } },
          }));
        });
        const reset = h('button', 'chunky red', '진행 초기화');
        reset.onclick = async () => {
          if (!confirm('모든 진행 상황을 삭제할까요? 되돌릴 수 없습니다. (서버 랭킹 기록도 삭제됩니다)')) return;
          if (cloud.enabled && !(await cloud.reset())) {
            if (!confirm('서버에 연결하지 못해 서버 기록은 지우지 못했어요. 이 기기의 진행만 삭제할까요?')) return;
          }
          localStorage.removeItem('rift:feed-animals:save');
          location.reload();
        };
        out.push(h('div', 'zoneHead', '데이터'), reset);
        out.push(h('div', 'note', cloud.online
          ? (account ? '진행 상황과 랭킹이 계정에 저장됩니다. 다른 기기에서 같은 계정으로 로그인하면 이어서 할 수 있어요.' : '진행 상황과 랭킹이 서버에 저장됩니다. (손님 기록은 이 기기 기준 · 허브에서 로그인하면 다른 기기에서도 이어서 할 수 있어요)')
          : '서버에 연결되지 않아 이 브라우저에만 저장 중이에요. 연결되면 자동으로 올라갑니다.'));
        return out;
      },
    });
  }
  $('#btnShop').addEventListener('click', openShop);
  $('#btnAnimals').addEventListener('click', openAnimals);
  $('#btnIndex').addEventListener('click', openIndex);
  $('#btnSettings').addEventListener('click', openSettings);
  $('#btnRank').addEventListener('click', openRanking);

  /* ───────── 입력 ───────── */
  function interact() {
    if (panel) return;
    if (S.mode === 'walk') nearSpot?.act();
    else if (S.mode === 'train') exitTrain();
    else if (S.mode === 'card') confirmCatch();
    else if (S.mode === 'aim') stopMeter();
  }
  /* ───────── 쉬프트 락 (로블록스식 마우스 고정 시점) ───────── */
  const crosshair = $('#crosshair');
  function setShiftLock(on) {
    if (on === S.shiftLock) return;
    if (on && (S.mode !== 'walk' || panel)) return;
    S.shiftLock = on;
    crosshair.hidden = !on;
    drag = null;
    if (on) {
      try { renderer.domElement.requestPointerLock?.()?.catch?.(() => {}); } catch { /* 잠금 실패해도 마우스 이동으로 시점 회전 */ }
      toast('🔒 쉬프트 락 (Shift로 해제)');
    } else if (document.pointerLockElement) {
      document.exitPointerLock();
    }
  }
  // Esc 등으로 브라우저가 마우스 고정을 풀면 쉬프트 락도 해제
  document.addEventListener('pointerlockchange', () => {
    if (!document.pointerLockElement && S.shiftLock) { S.shiftLock = false; crosshair.hidden = true; }
  });
  addEventListener('mousemove', (e) => {
    if (!S.shiftLock) return;
    cam.yaw += e.movementX * 0.0035;
    cam.pitch = clamp(cam.pitch + e.movementY * 0.003, 0.08, 1.35);
  });

  addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT') return;
    if (e.code === 'Escape') {
      if (panel) closePanel();
      else if (S.mode === 'aim') cancelAim();
      else if (S.mode === 'train') exitTrain();
      return;
    }
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
    keys.add(e.code);
    if (e.repeat) return;
    if (e.code === 'KeyE' || e.code === 'Enter') interact();
    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') setShiftLock(!S.shiftLock);
    if (e.code === 'Space') {
      if (S.mode === 'aim') stopMeter();
      else if (S.mode === 'card') confirmCatch();
    }
  });
  addEventListener('keyup', (e) => keys.delete(e.code));
  addEventListener('blur', () => keys.clear());
  $('#prompt').addEventListener('click', interact);

  let drag = null;
  const ptrs = new Map(); // 캔버스 위 포인터(터치 여러 개)
  let pinch = null;
  renderer.domElement.style.touchAction = 'none';
  renderer.domElement.addEventListener('contextmenu', (e) => e.preventDefault());
  renderer.domElement.addEventListener('pointerdown', (e) => {
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (S.mode === 'flight') { S.ff = true; return; } // 화면을 누르고 있으면 빨리감기
    if (e.button === 0 && S.mode === 'aim') { stopMeter(); return; }
    if (ptrs.size === 2) { // 두 손가락: 핀치 줌
      const [p, q] = [...ptrs.values()];
      pinch = { d: Math.hypot(p.x - q.x, p.y - q.y) || 1, dist: cam.dist };
      drag = null;
    } else if (e.button === 2 || e.button === 0) drag = { x: e.clientX, y: e.clientY, id: e.pointerId };
  });
  addEventListener('pointermove', (e) => {
    if (ptrs.has(e.pointerId)) ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch && ptrs.size === 2) {
      const [p, q] = [...ptrs.values()];
      cam.dist = clamp(pinch.dist * pinch.d / (Math.hypot(p.x - q.x, p.y - q.y) || 1), 6, 28);
      return;
    }
    if (!drag || drag.id !== e.pointerId || S.shiftLock || !['walk', 'train'].includes(S.mode)) return;
    cam.yaw += (e.clientX - drag.x) * 0.006; // 오른쪽으로 끌면 시점도 오른쪽으로
    cam.pitch = clamp(cam.pitch + (e.clientY - drag.y) * 0.005, 0.08, 1.35);
    drag = { x: e.clientX, y: e.clientY, id: e.pointerId };
  });
  const pointerEnd = (e) => {
    ptrs.delete(e.pointerId);
    if (ptrs.size < 2) pinch = null;
    if (drag && drag.id === e.pointerId) drag = null;
    if (!ptrs.size) S.ff = false;
  };
  addEventListener('pointerup', pointerEnd);
  addEventListener('pointercancel', pointerEnd);

  /* ───────── 터치 UI: 가상 조이스틱 / 입력 방식 자동 전환 ───────── */
  const joyZone = $('#joyZone');
  const joyBase = $('#joyBase');
  const joyKnob = $('#joyKnob');
  const JOY_R = 56;
  let joyId = null;
  let joyO = { x: 0, y: 0 };
  function joyReset() {
    joyId = null; joy.x = 0; joy.y = 0;
    joyBase.style.display = 'none';
    joyKnob.style.transform = '';
  }
  joyZone.addEventListener('contextmenu', (e) => e.preventDefault());
  joyZone.addEventListener('pointerdown', (e) => {
    if (joyId !== null) return;
    joyId = e.pointerId;
    joyZone.setPointerCapture(e.pointerId);
    const r = joyZone.getBoundingClientRect();
    joyO = { x: e.clientX, y: e.clientY }; // 손가락을 댄 곳이 조이스틱 중심 (떠다니는 방식)
    joyBase.style.left = `${joyO.x - r.left}px`;
    joyBase.style.top = `${joyO.y - r.top}px`;
    joyBase.style.display = 'block';
  });
  joyZone.addEventListener('pointermove', (e) => {
    if (e.pointerId !== joyId) return;
    const dx = e.clientX - joyO.x;
    const dy = e.clientY - joyO.y;
    const len = Math.hypot(dx, dy);
    const k = Math.min(1, len / JOY_R);
    const dead = len < 8;
    joy.x = dead ? 0 : (dx / len) * k;
    joy.y = dead ? 0 : (dy / len) * k;
    joyKnob.style.transform = `translate(${dead ? 0 : (dx / len) * Math.min(len, JOY_R)}px, ${dead ? 0 : (dy / len) * Math.min(len, JOY_R)}px)`;
  });
  const joyEnd = (e) => { if (e.pointerId === joyId) joyReset(); };
  joyZone.addEventListener('pointerup', joyEnd);
  joyZone.addEventListener('pointercancel', joyEnd);
  joyZone.addEventListener('lostpointercapture', joyEnd);

  initInputMode();
  // 터치 전용 기기(손가락이 기본 포인터)는 처음부터 터치 모드, 키보드를 누르면 키보드 모드로 바뀜
  if (matchMedia('(pointer: coarse)').matches) window.dispatchEvent(new Event('touchstart'));
  onInputModeChange((mode) => {
    touchUI = mode === 'touch';
    if (touchUI && S.shiftLock) setShiftLock(false);
    $('#meterHint').textContent = touchUI ? '화면을 터치해서 멈추기' : '클릭 / 스페이스로 멈추기';
    $('#stopTrain').textContent = touchUI ? '그만하기' : '그만하기 (E)';
    $('#catchOk').textContent = touchUI ? '확인' : '확인 (E)';
    if (!touchUI) joyReset();
  });
  renderer.domElement.addEventListener('wheel', (e) => {
    cam.dist = clamp(cam.dist + e.deltaY * 0.01, 6, 28);
  }, { passive: true });

  /* ───────── 카메라 ───────── */
  const tgt = new THREE.Vector3();
  const dPos = new THREE.Vector3();
  const dLook = new THREE.Vector3();
  function updateCamera(dt) {
    let rate = 6;
    const pp = player.position;
    switch (S.mode) {
      case 'walk':
      case 'train': {
        tgt.set(pp.x, pp.y + 2.4, pp.z);
        if (S.shiftLock && S.mode === 'walk') {
          tgt.x += Math.sin(cam.yaw) * 1.9; // 캐릭터가 화면 왼쪽으로 가도록 오른쪽 어깨 위에서 봄
          tgt.z -= Math.cos(cam.yaw) * 1.9;
        }
        const d = S.mode === 'train' ? Math.min(cam.dist, 12) : cam.dist;
        dPos.set(
          tgt.x + Math.cos(cam.yaw) * Math.cos(cam.pitch) * d,
          tgt.y + Math.sin(cam.pitch) * d,
          tgt.z + Math.sin(cam.yaw) * Math.cos(cam.pitch) * d,
        );
        dLook.copy(tgt);
        rate = 9;
        break;
      }
      case 'aim':
      case 'throw':
        dPos.set(SPOTS.throwPad.x - 8.5, 5.6, 0);
        dLook.set(SPOTS.throwPad.x + 45, 0.2, 0); // 절벽 아래 레인이 보이도록 시선을 낮춤
        rate = 5;
        break;
      case 'flight': {
        const f = S.food.mesh.position;
        dPos.set(f.x - 10, f.y + 3.2, 0);
        dLook.set(f.x + 16, f.y - 1.2, 0);
        rate = 1000;
        break;
      }
      case 'peek':
      case 'land':
      case 'catch':
        dPos.set(S.landX - 13, S.landY + 5.1, 9);
        dLook.set(S.landX + 8, S.landY + 1.0, 0);
        rate = 3;
        break;
      case 'card': {
        const o = S.catch.obj.position;
        const k = Math.max(1, S.catch.scale * 0.9);
        dPos.set(o.x - 6.5 * k, -LANE_DROP + 2.6 + S.catch.h * 0.35, o.z + 7.5 * k);
        // 카드가 화면 아래쪽을 덮으므로 동물이 위쪽에 보이도록 시선을 아래로 내린다
        dLook.set(o.x, -LANE_DROP + S.catch.h * 0.5 - 1.1 * k, o.z);
        rate = 3.5;
        break;
      }
      default:
    }
    dPos.y = Math.max(dPos.y, ['walk', 'train', 'aim', 'throw'].includes(S.mode) ? 0.9 : -LANE_DROP + 0.9);
    if (!camInit) { camPos.copy(dPos); camLook.copy(dLook); camInit = true; }
    const k = 1 - Math.exp(-dt * rate);
    camPos.lerp(dPos, k);
    camLook.lerp(dLook, k);
    camera.position.copy(camPos);
    camera.lookAt(camLook);
  }

  /* ───────── 크기 / 루프 ───────── */
  function resize() {
    const w = stage.clientWidth;
    const hh = stage.clientHeight;
    renderer.setSize(w, hh);
    camera.aspect = w / hh;
    camera.updateProjectionMatrix();
  }
  addEventListener('resize', resize);
  resize();

  const skyTarget = new THREE.Color();
  let last = performance.now();
  let time = 0;
  let hudAcc = 0;

  /* 다른 창/탭에 있어 화면이 멈춰 있던 시간도 실제 시간 기준으로 따라잡기 (철봉 훈련·수익 계속 진행) */
  let lastWall = Date.now();
  function catchUp() {
    const now = Date.now();
    const gap = Math.min(OFFLINE_CAP_SEC, (now - lastWall) / 1000);
    if (gap < 1) return;
    lastWall = now;
    if (incomeCache == null) incomeCache = totalIncome(save);
    const g = incomeCache * gap;
    save.money += g;
    save.earned += g;
    if (S.mode === 'train') {
      S.repT += gap;
      const reps = Math.floor(S.repT / TRAIN.repInterval);
      S.repT -= reps * TRAIN.repInterval;
      S.rep += reps;
      addXp(BARS[save.bar].xp * reps);
    }
  }
  setInterval(catchUp, 1000); // 숨겨진 탭에서도 최소 1초마다 (브라우저가 더 늦추면 시간 차이만큼 한꺼번에 반영)
  document.addEventListener('visibilitychange', catchUp);

  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    lastWall += dt * 1000;
    time += dt;
    S.t += dt;

    // 수익
    if (incomeCache == null) incomeCache = totalIncome(save);
    const gain = incomeCache * dt;
    save.money += gain;
    save.earned += gain;

    switch (S.mode) {
      case 'walk': updateWalk(dt, time); break;
      case 'train': updateTrain(dt); break;
      case 'aim': updateAim(dt); break;
      case 'throw':
        posePlayer(player, 'throw', S.t);
        if (S.t > 0.5) launch();
        break;
      case 'flight': updateFlight(dt); break;
      case 'land': if (S.t > 0.7) startCatch(); break;
      case 'catch': updateCatch(dt, time); break;
      case 'card': {
        const c = S.catch;
        c.obj.rotation.y = lerpAngle(c.obj.rotation.y, -2.2, 0.06);
        animateAnimal(c.obj, time, false);
        updateRainbow(c.obj, time);
        break;
      }
      default:
    }

    updatePen(dt, time);

    // 배너 시간
    if (S.bannerT > 0 && ['flight', 'land'].includes(S.mode)) {
      S.bannerT -= dt;
      if (S.bannerT <= 0 && S.mode === 'land') $('#zoneBanner').hidden = true;
    }

    // 하늘 색
    const refX = S.mode === 'flight' ? S.food.mesh.position.x : (['peek', 'land', 'catch', 'card'].includes(S.mode) ? S.landX : 0);
    skyTarget.set(ZONES[zoneIndexAt(refX)].sky);
    scene.background.lerp(skyTarget, 1 - Math.exp(-dt * 2.5));
    if (scene.fog) scene.fog.color.copy(scene.background);

    // 그림자 / 햇빛이 대상 근처를 따라감
    const focus = S.mode === 'flight' ? S.food.mesh.position : (['peek', 'land', 'catch', 'card'].includes(S.mode) ? _v.set(S.landX, -LANE_DROP, 0) : player.position);
    sun.position.set(focus.x + 28, 48, focus.z + 18);
    sun.target.position.copy(focus);

    updateCamera(dt);

    // 상호작용 안내
    if (S.shiftLock && (S.mode !== 'walk' || panel)) setShiftLock(false);
    const joyOn = touchUI && S.mode === 'walk' && !panel;
    joyZone.classList.toggle('on', joyOn);
    if (!joyOn && joyId !== null) joyReset();
    nearSpot = S.mode === 'walk' && !S.ui ? findNearSpot() : null;
    $('#prompt').hidden = !nearSpot;
    if (nearSpot) $('#promptText').textContent = nearSpot.label;

    // HUD
    hudAcc += dt;
    if (hudAcc > 0.1) {
      hudAcc = 0;
      $('#money').textContent = money$(save.money);
      $('#rate').textContent = `${money$(incomeCache)}/s`;
      $('#level').textContent = fmt(save.level);
      $('#xpFill').style.width = `${(save.xp / xpForNext(save.level)) * 100}%`;
      if (panel) { /* 창이 열려 있으면 돈 표시 갱신 */
        $('#panelTitle').textContent = typeof panel.title === 'function' ? panel.title() : panel.title;
      }
    }

    renderer.render(scene, camera);
    requestAnimationFrame(frame);
  }

  syncPen();
  refreshBoards();
  persist();
  requestAnimationFrame(frame);

  if (/[?&]debug/.test(location.search)) {
    window.__feed = {
      S, save, THREE, scene, camera, renderer, cam, player,
      enterAim, stopMeter, confirmCatch, setShiftLock, enterTrain, exitTrain, openShop, openAnimals, openIndex, openSettings, openRanking, closePanel,
      setMode, invalidate, syncPen, toast,
      peek(x) { S.landX = x; S.landY = -LANE_DROP + 0.4; setMode('peek'); camInit = false; },
      give(n) { save.money += n; },
      setLevel(n) { save.level = n; save.xp = 0; },
      addAnimal(id, size = 0, mut = 0) { save.animals.push({ uid: save.nextUid++, id, size, mut }); invalidate(); syncPen(); },
    };
  }
}
