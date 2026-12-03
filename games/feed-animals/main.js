/**
 * 동물에게 먹이를 던지세요 — Three.js 초안
 *
 * 조작: 스페이스바 또는 마우스 누르고 있기 = 충전, 놓기 = 던지기
 *       1~6 = 먹이 선택, 힘 강화/먹이 구매는 화면 버튼
 * 규칙: 5분 라운드. 동물을 유치하면 초당 수익이 생기고, 라운드 총 수익이 점수.
 */
import * as THREE from 'three';
import { requireHubLaunch } from '../../shared/gate.js';
import { createRenderer, applyEnvironment, addDefaultLights } from '../../shared/render.js';
import { getQualityPreset, applyQualityToRenderer, applyQualityToScene } from '../../shared/quality.js';
import {
  ROUND_SECONDS, GRAVITY, THROW, ZONES, FOODS, ANIMALS, upgradeCost, zoneIndexAt,
} from './data.js';
import { loadRanking, submitRanking } from './ranking.js';

const SLUG = 'feed-animals';
const LANE_LEN = 170;
const $ = (sel) => document.querySelector(sel);

if (requireHubLaunch(SLUG)) init();

function init() {
  /* ───────── 렌더러 / 씬 / 카메라 ───────── */
  const stage = $('#stage');
  const renderer = createRenderer(stage);
  const quality = getQualityPreset();
  applyQualityToRenderer(renderer, quality);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x9fd8ff);
  applyEnvironment(scene, renderer);
  addDefaultLights(scene);

  // 그림자 영역을 필드 전체 근처로 넓힘 (기본값은 아주 좁음)
  const key = scene.children.find((o) => o.isDirectionalLight);
  if (key) {
    const c = key.shadow.camera;
    c.left = -40; c.right = 40; c.top = 40; c.bottom = -40;
    c.updateProjectionMatrix();
  }

  const camera = new THREE.PerspectiveCamera(55, 1, 0.1, 400);
  applyQualityToScene(scene, camera, quality);
  if (scene.fog) scene.fog.color.set(0x9fd8ff); // 공용 안개 색이 어두워서 하늘색으로 맞춤

  buildWorld(scene);

  const player = buildPlayer();
  scene.add(player);

  /* ───────── 상태 ───────── */
  const state = {
    running: false,
    money: 0,
    totalEarned: 0,
    income: 0,            // 초당 수익 합
    maxDist: 0,
    powerLevel: 0,
    foodIndex: 0,
    owned: new Set(['carrot']),
    timeLeft: ROUND_SECONDS,
    throws: 0,
  };

  const projectiles = []; // 날아가는 먹이
  const pending = [];     // 떨어진 뒤 포획 연출 중인 동물
  const placed = [];      // 유치된 동물 (수익 발생)

  let charging = false;
  let chargeT = 0;
  let focusX = 0;
  let focusTarget = 0;

  /* ───────── 재사용 지오메트리 ───────── */
  const foodGeo = new THREE.SphereGeometry(0.2, 16, 12);
  const foodMats = new Map();
  const foodMat = (color) => {
    if (!foodMats.has(color)) foodMats.set(color, new THREE.MeshStandardMaterial({ color, roughness: 0.5 }));
    return foodMats.get(color);
  };

  /* ───────── HUD / 상점 ───────── */
  const hudMoney = $('#money');
  const hudTime = $('#time');
  const hudDist = $('#dist');
  const hudZone = $('#zone');
  const chargeBar = $('#chargeBar');
  const shopEl = $('#shop');
  const upgradeBtn = $('#upgrade');
  const logEl = $('#log');

  function log(msg) {
    const line = document.createElement('div');
    line.textContent = msg;
    logEl.prepend(line);
    while (logEl.childElementCount > 5) logEl.lastElementChild.remove();
  }

  function renderShop() {
    shopEl.innerHTML = '';
    FOODS.forEach((f, i) => {
      const btn = document.createElement('button');
      const owned = state.owned.has(f.id);
      btn.className = 'food' + (i === state.foodIndex ? ' sel' : '');
      btn.textContent = `${i + 1}. ${f.name}` + (owned ? '' : ` (${f.price.toLocaleString()})`);
      btn.addEventListener('click', () => onFoodButton(i));
      shopEl.appendChild(btn);
    });
    upgradeBtn.textContent = `던지는 힘 강화 Lv.${state.powerLevel} → 💰${upgradeCost(state.powerLevel).toLocaleString()}`;
  }

  function onFoodButton(i) {
    const f = FOODS[i];
    if (!state.owned.has(f.id)) {
      if (state.money < f.price) return log(`💰 ${f.name} 구매 금액이 부족합니다`);
      state.money -= f.price;
      state.owned.add(f.id);
      log(`🛒 ${f.name} 구매`);
    }
    state.foodIndex = i;
    renderShop();
  }

  upgradeBtn.addEventListener('click', () => {
    const cost = upgradeCost(state.powerLevel);
    if (state.money < cost) return log('💰 돈이 부족합니다');
    state.money -= cost;
    state.powerLevel += 1;
    log(`💪 던지는 힘 Lv.${state.powerLevel}`);
    renderShop();
  });

  /* ───────── 입력 ───────── */
  function startCharge() {
    if (!state.running || charging) return;
    charging = true;
    chargeT = 0;
  }
  function releaseCharge() {
    if (!charging) return;
    charging = false;
    const c = Math.min(1, chargeT / THROW.chargeTime);
    chargeT = 0;
    throwFood(c);
  }

  window.addEventListener('keydown', (e) => {
    if (e.code === 'Space') {
      e.preventDefault();
      if (!e.repeat) startCharge();
    }
    const n = /^Digit([1-6])$/.exec(e.code);
    if (n) onFoodButton(Number(n[1]) - 1);
  });
  window.addEventListener('keyup', (e) => {
    if (e.code === 'Space') {
      e.preventDefault();
      releaseCharge();
    }
  });
  renderer.domElement.addEventListener('pointerdown', startCharge);
  window.addEventListener('pointerup', releaseCharge);

  /* ───────── 던지기 / 착지 / 포획 ───────── */
  function throwFood(charge) {
    const food = FOODS[state.foodIndex];
    const speed = (THROW.baseSpeed + THROW.speedPerLevel * state.powerLevel)
      * (THROW.minFactor + (1 - THROW.minFactor) * charge);
    const vel = new THREE.Vector3(
      speed * Math.cos(THROW.angle),
      speed * Math.sin(THROW.angle),
      0,
    );
    const mesh = new THREE.Mesh(foodGeo, foodMat(food.color));
    mesh.castShadow = true;
    const pos = new THREE.Vector3(0.8, 1.5, 0);
    mesh.position.copy(pos);
    scene.add(mesh);
    projectiles.push({ mesh, pos, vel, food });
    state.throws += 1;
    focusTarget = 0;
  }

  function updateProjectiles(dt) {
    for (let i = projectiles.length - 1; i >= 0; i--) {
      const p = projectiles[i];
      p.vel.y -= GRAVITY * dt;
      p.pos.addScaledVector(p.vel, dt);
      p.mesh.position.copy(p.pos);
      p.mesh.rotation.z -= dt * 8;
      focusTarget = Math.max(0, p.pos.x);

      if (p.pos.y <= 0.2) {
        scene.remove(p.mesh);
        projectiles.splice(i, 1);
        land(p.pos.x, p.food);
      }
    }
  }

  function land(x, food) {
    const dist = Math.max(0, Math.round(x));
    state.maxDist = Math.max(state.maxDist, dist);
    focusTarget = x;
    const zi = zoneIndexAt(x);
    const pool = ANIMALS.filter((a) => a.minZone <= zi);
    const target = Math.min(5, food.tier + zi);
    const weights = pool.map((a) => 1 / ((Math.abs(a.tier - target) + 1) ** 2));
    const def = pickWeighted(pool, weights);

    const obj = createAnimalMesh(def);
    obj.position.set(x, 0, (Math.random() - 0.5) * 4);
    obj.scale.setScalar(0.01);
    scene.add(obj);
    pending.push({ obj, def, t: 0.8 });
  }

  function updatePending(dt) {
    for (let i = pending.length - 1; i >= 0; i--) {
      const p = pending[i];
      p.t -= dt;
      const k = Math.min(1, 1 - p.t / 0.8);
      p.obj.scale.setScalar(Math.max(0.01, k));
      if (p.t <= 0) {
        pending.splice(i, 1);
        placed.push({ obj: p.obj, def: p.def, phase: Math.random() * Math.PI * 2 });
        state.income += p.def.income;
        state.money += p.def.income * 5; // 포획 보너스
        log(`🎉 ${p.def.name} 유치! +${p.def.income}/초`);
      }
    }
  }

  function updatePlaced(time) {
    for (const a of placed) {
      a.obj.position.y = Math.abs(Math.sin(time * 2.5 + a.phase)) * 0.12;
    }
  }

  /* ───────── 라운드 ───────── */
  function startRound() {
    resetWorld();
    Object.assign(state, {
      running: true, money: 0, totalEarned: 0, income: 0, maxDist: 0,
      powerLevel: 0, foodIndex: 0, owned: new Set(['carrot']),
      timeLeft: ROUND_SECONDS, throws: 0,
    });
    logEl.innerHTML = '';
    log('🥕 라운드 시작! 당근부터 던져 보세요');
    renderShop();
    hideOverlay();
  }

  function resetWorld() {
    for (const p of projectiles) scene.remove(p.mesh);
    for (const p of pending) scene.remove(p.obj);
    for (const a of placed) scene.remove(a.obj);
    projectiles.length = 0;
    pending.length = 0;
    placed.length = 0;
    charging = false;
    chargeT = 0;
    focusX = 0;
    focusTarget = 0;
  }

  function endRound() {
    state.running = false;
    charging = false;
    const score = state.totalEarned;
    showResult(score, state.maxDist);
  }

  /* ───────── 오버레이 (시작 / 결과 + 랭킹) ───────── */
  const overlay = $('#overlay');
  function hideOverlay() { overlay.hidden = true; }

  function showResult(score, dist) {
    overlay.hidden = false;
    $('#panelStart').hidden = true;
    $('#panelEnd').hidden = false;
    $('#resultScore').textContent = `총 수익 ${Math.floor(score).toLocaleString()} · 최고 거리 ${dist}m`;
    $('#nick').value = '';
    $('#submitBtn').disabled = false;
    renderRanking($('#rankingEnd'));
  }

  function showStart() {
    overlay.hidden = false;
    $('#panelStart').hidden = false;
    $('#panelEnd').hidden = true;
    renderRanking($('#rankingStart'));
  }

  function renderRanking(el) {
    const list = loadRanking();
    el.innerHTML = '';
    if (!list.length) {
      const empty = document.createElement('li');
      empty.textContent = '아직 기록이 없습니다';
      el.appendChild(empty);
      return;
    }
    list.forEach((r) => {
      const li = document.createElement('li');
      li.textContent = `${r.name} — ${r.score.toLocaleString()} (${r.dist}m)`;
      el.appendChild(li);
    });
  }

  $('#startBtn').addEventListener('click', startRound);
  $('#restartBtn').addEventListener('click', startRound);
  $('#submitBtn').addEventListener('click', () => {
    submitRanking({
      name: $('#nick').value,
      score: state.totalEarned,
      dist: state.maxDist,
    });
    $('#submitBtn').disabled = true;
    renderRanking($('#rankingEnd'));
  });

  /* ───────── 카메라 / 루프 ───────── */
  function updateCamera(dt) {
    focusX += (focusTarget - focusX) * Math.min(1, dt * 2);
    camera.position.set(focusX - 10, 6.5, 11);
    camera.lookAt(focusX + 6, 0.5, 0);
  }

  function resize() {
    const w = stage.clientWidth;
    const h = stage.clientHeight;
    renderer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  window.addEventListener('resize', resize);
  resize();

  let last = performance.now();
  let hudAcc = 0;
  let time = 0;

  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    time += dt;

    if (state.running) {
      const gain = state.income * dt;
      state.money += gain;
      state.totalEarned += gain;
      state.timeLeft -= dt;
      if (state.timeLeft <= 0) {
        state.timeLeft = 0;
        endRound();
      }
    }
    if (charging) chargeT += dt;
    chargeBar.style.width = charging ? `${Math.min(1, chargeT / THROW.chargeTime) * 100}%` : '0%';

    updateProjectiles(dt);
    updatePending(dt);
    updatePlaced(time);
    updateCamera(dt);

    hudAcc += dt;
    if (hudAcc > 0.1) {
      hudAcc = 0;
      hudMoney.textContent = Math.floor(state.money).toLocaleString();
      hudTime.textContent = formatTime(state.timeLeft);
      hudDist.textContent = state.maxDist;
      hudZone.textContent = ZONES[zoneIndexAt(focusX)].name;
      if (state.running) renderShop();
    }

    renderer.render(scene, camera);
    requestAnimationFrame(frame);
  }

  renderShop();
  showStart();
  requestAnimationFrame(frame);
}

/* ───────── 월드 / 모델 (모두 절차적 생성: 외부 모델 파일 없음) ───────── */

function buildWorld(scene) {
  ZONES.forEach((z, i) => {
    const end = ZONES[i + 1]?.from ?? LANE_LEN;
    const w = end - z.from;
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(w, 30),
      new THREE.MeshStandardMaterial({ color: z.color, roughness: 1 }),
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(z.from + w / 2, 0, 0);
    ground.receiveShadow = true;
    scene.add(ground);

    const count = Math.floor(w / 5);
    for (let k = 0; k < count; k++) {
      const prop = makeProp(z.prop);
      prop.position.set(
        z.from + Math.random() * w,
        0,
        (Math.random() < 0.5 ? -1 : 1) * (6 + Math.random() * 8),
      );
      scene.add(prop);
    }
  });
}

function makeProp(kind) {
  const g = new THREE.Group();
  if (kind === 'tree') {
    const trunk = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18, 0.25, 1.4, 8),
      new THREE.MeshStandardMaterial({ color: 0x6b4423 }),
    );
    trunk.position.y = 0.7;
    const top = new THREE.Mesh(
      new THREE.ConeGeometry(1.1, 2.6, 10),
      new THREE.MeshStandardMaterial({ color: 0x2e7d32, roughness: 0.9 }),
    );
    top.position.y = 2.6;
    trunk.castShadow = top.castShadow = true;
    g.add(trunk, top);
  } else {
    const rock = new THREE.Mesh(
      new THREE.DodecahedronGeometry(0.9 + Math.random() * 0.5),
      new THREE.MeshStandardMaterial({ color: 0x8d8d8d, roughness: 0.95 }),
    );
    rock.position.y = 0.4;
    rock.castShadow = true;
    g.add(rock);
  }
  return g;
}

function buildPlayer() {
  const g = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.CylinderGeometry(0.35, 0.4, 1.2, 14),
    new THREE.MeshStandardMaterial({ color: 0x3b82f6, roughness: 0.6 }),
  );
  body.position.y = 0.6;
  const head = new THREE.Mesh(
    new THREE.SphereGeometry(0.3, 16, 12),
    new THREE.MeshStandardMaterial({ color: 0xffd7b0 }),
  );
  head.position.y = 1.45;
  body.castShadow = head.castShadow = true;
  g.add(body, head);
  return g;
}

function createAnimalMesh(def) {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: def.color, roughness: 0.7 });
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.45, 16, 12), mat);
  body.scale.set(1, 0.8, 1.2);
  body.position.y = 0.4;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.28, 14, 10), mat);
  head.position.set(0.45, 0.8, 0);
  body.castShadow = head.castShadow = true;
  g.add(body, head);
  return g;
}

/* ───────── 유틸 ───────── */

function pickWeighted(items, weights) {
  const total = weights.reduce((s, w) => s + w, 0);
  let r = Math.random() * total;
  for (let i = 0; i < items.length; i++) {
    r -= weights[i];
    if (r <= 0) return items[i];
  }
  return items[items.length - 1];
}

function formatTime(sec) {
  const s = Math.ceil(Math.max(0, sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
