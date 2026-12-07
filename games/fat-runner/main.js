/**
 * 먹자골목 런 (fat-runner) — 3차선 러너
 *
 * 먹자골목을 달리며 햄버거를 모으고, 푸드 트럭/카트/현수막을 피하는 게임.
 * 조작: 터치 = 스와이프(좌우 차선 · 위 점프 · 아래 구르기), 키보드 = 방향키/WASD/스페이스.
 * 충돌: 트럭 정면 = 즉시 게임오버, 그 외 = 비틀거림 → 주방장이 바짝 쫓아옴 → 7초 안에 또 부딪히면 잡힘.
 */
import * as THREE from 'three';
import { requireHubLaunch } from '../../shared/gate.js';
import { initInputMode } from '../../shared/input.js';
import { createRunTracker } from '../../shared/rift-token.js';
import { getQualityPreset } from '../../shared/quality.js';
import { World, CHUNK_LEN } from './world.js';
import {
  buildRunner, poseRunner, buildTruck, buildCart, buildScooter, buildBanner, buildPowerup, burgerMesh,
} from './models.js';
import { shadowTexture } from './art.js';
import { initMats } from './geo.js';

const SLUG = 'fat-runner';
const SAVE_KEY = 'rift:fat-runner';
const LANES = [-2.2, 0, 2.2];
const GRAV = 44;
const JUMP_H = 2.1;
const SPRING_H = 4.1;
const ROLL_TIME = 0.7;
const SPAWN_AHEAD = 150;
const POWER_TIME = { magnet: 9, spring: 8, x2: 9 };
const POWER_LABEL = { magnet: ['🧲', '자석'], spring: ['👟', '스프링 신발'], x2: ['✖2', '점수 2배'] };

if (requireHubLaunch(SLUG)) boot();

function loadSave() {
  try { return { best: 0, burgers: 0, ...JSON.parse(localStorage.getItem(SAVE_KEY) || '{}') }; } catch { return { best: 0, burgers: 0 }; }
}
function writeSave(d) { try { localStorage.setItem(SAVE_KEY, JSON.stringify(d)); } catch { /* 저장소 사용 불가 */ } }

function boot() {
  initInputMode();
  initMats();
  const $ = (id) => document.getElementById(id);
  const stage = $('stage');
  const debug = new URLSearchParams(location.search).has('debug');
  const quality = getQualityPreset();
  const lowEnd = quality === 'balance';

  /* ───────── 렌더러 / 씬 ───────── */
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping;
  stage.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera(60, 1, 0.1, 400);
  scene.add(new THREE.HemisphereLight(0xdcc8ff, 0x6a4a60, 1.6));
  const sun = new THREE.DirectionalLight(0xffc9a0, 1.3);
  sun.position.set(-5, 10, 7);
  scene.add(sun);

  const world = new World(scene, { fogNear: lowEnd ? 35 : 50, fogFar: lowEnd ? 125 : 175 });

  /* ───────── 캐릭터 ───────── */
  const player = buildRunner({ decal: true });
  player.root.scale.setScalar(0.82);
  scene.add(player.root);
  const chaser = buildRunner({
    fat: 0.55, hat: 'chef', shirt: 0xf5f5f7, shorts: 0x35354a, accent: 0xd32f2f, shoes: 0x2a2a30, mustache: true, burger: false, skin: 0xe9ac80,
  });
  chaser.root.scale.setScalar(0.86);
  chaser.root.rotation.y = Math.PI;
  scene.add(chaser.root);

  const shadowMat = new THREE.MeshBasicMaterial({ map: shadowTexture(), transparent: true, depthWrite: false });
  const shadowGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const shadow = new THREE.Mesh(shadowGeo, shadowMat);
  shadow.position.y = 0.03;
  scene.add(shadow);
  const chaserShadow = new THREE.Mesh(shadowGeo, shadowMat);
  chaserShadow.position.y = 0.03; chaserShadow.scale.set(2, 1, 2);
  scene.add(chaserShadow);

  /* ───────── 풀(pool) ───────── */
  const protos = {};
  const freeList = {};
  function acquire(key, make) {
    let m = (freeList[key] ||= []).pop();
    if (!m) {
      protos[key] ||= make();
      m = protos[key].clone();
    }
    m.visible = true; scene.add(m);
    return m;
  }
  function release(key, m) { scene.remove(m); freeList[key].push(m); }

  // 햄버거 코인은 InstancedMesh 한 번으로 그립니다 (드로우콜 1회)
  const COIN_MAX = 220;
  const coinInst = new THREE.InstancedMesh(burgerMesh().geometry, burgerMesh().material, COIN_MAX);
  coinInst.frustumCulled = false;
  coinInst.count = 0;
  scene.add(coinInst);
  const _o = new THREE.Object3D();
  function drawCoins() {
    const n = Math.min(COIN_MAX, coins.length);
    for (let i = 0; i < n; i++) {
      const c = coins[i];
      _o.position.set(c.x, c.y + Math.sin(c.a * 1.3) * 0.08, c.z);
      _o.rotation.set(0.25, c.a, 0.12);
      _o.scale.setScalar(0.85);
      _o.updateMatrix();
      coinInst.setMatrixAt(i, _o.matrix);
    }
    coinInst.count = n;
    coinInst.instanceMatrix.needsUpdate = true;
  }

  /* ───────── 게임 상태 ───────── */
  const save = loadSave();
  const S = {};
  let obstacles = [];
  let coins = [];
  let powerups = [];
  let parts = [];
  const partGeo = new THREE.SphereGeometry(0.1, 6, 5);
  const partMats = { coin: new THREE.MeshBasicMaterial({ color: 0xffd23a }), dust: new THREE.MeshBasicMaterial({ color: 0xc9b9d6, transparent: true, opacity: 0.8 }), star: new THREE.MeshBasicMaterial({ color: 0xff7a3a }) };

  const TOKEN_RUN = createRunTracker('runner-5000');   // 리프트 토큰: 5,000점 (판정은 서버)

  function resetState(mode) {
    Object.assign(S, {
      mode, t: 0, intro: 0, speed: 0, dist: 0, score: 0, burgers: 0, lane: 1, prevLane: 1,
      px: 0, py: 0, vy: 0, air: false, fastFall: false, queueRoll: false, rolling: 0, rollAng: 0,
      stumbleT: 0, lastStumble: -99, slow: 1, shake: 0, phase: 0, deadT: 0, cause: '', chaseZ: 16, cursor: -62,
      power: { magnet: 0, spring: 0, x2: 0 }, paused: false, idleT: 0, cleared: 0,
    });
  }
  resetState('title');

  function clearWorld() {
    obstacles.forEach((o) => release(o.key, o.mesh)); obstacles = [];
    coins = [];
    powerups.forEach((p) => release(p.key, p.mesh)); powerups = [];
    parts.forEach((p) => scene.remove(p.mesh)); parts = [];
  }

  /* ───────── 오디오 (간단한 합성음) ───────── */
  let actx = null;
  let muted = localStorage.getItem('rift:fat-runner:mute') === '1';
  function unlockAudio() {
    if (actx) { if (actx.state === 'suspended') actx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (AC) { try { actx = new AC(); } catch { actx = null; } }
  }
  function tone(freq, dur = 0.09, type = 'square', vol = 0.05, slide = 0, delay = 0) {
    if (!actx || muted) return;
    const t0 = actx.currentTime + delay;
    const o = actx.createOscillator(); const g = actx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t0);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t0 + dur);
    g.gain.setValueAtTime(vol, t0); g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    o.connect(g).connect(actx.destination); o.start(t0); o.stop(t0 + dur + 0.02);
  }
  const sfx = {
    coin: () => { tone(880 + Math.min(S.combo || 0, 8) * 60, 0.07, 'triangle', 0.06); tone(1320, 0.09, 'triangle', 0.05, 0, 0.04); },
    jump: () => tone(300, 0.16, 'square', 0.04, 360),
    roll: () => tone(260, 0.2, 'sawtooth', 0.035, -160),
    lane: () => tone(420, 0.05, 'triangle', 0.03, 120),
    power: () => { tone(520, 0.1, 'square', 0.05); tone(780, 0.1, 'square', 0.05, 0, 0.08); tone(1040, 0.16, 'square', 0.05, 0, 0.16); },
    stumble: () => { tone(160, 0.25, 'sawtooth', 0.07, -90); },
    crash: () => { tone(120, 0.5, 'sawtooth', 0.09, -90); tone(70, 0.6, 'square', 0.08, -30, 0.05); },
    land: () => tone(120, 0.08, 'sine', 0.05, -40),
  };

  /* ───────── 스폰 ───────── */
  function addTruck(lane, z, v) {
    const key = `truck${v}`;
    const mesh = acquire(key, () => buildTruck(v));
    mesh.position.set(LANES[lane], 0, z);
    obstacles.push({ key, mesh, x: LANES[lane], z, hit: false, ...mesh.userData });
  }
  function addLow(lane, z, kind) { // 0 카트, 1 박스, 2 스쿠터
    const key = `low${kind}`;
    const mesh = acquire(key, () => (kind === 2 ? buildScooter() : buildCart(kind)));
    mesh.position.set(LANES[lane], 0, z);
    obstacles.push({ key, mesh, x: LANES[lane], z, hit: false, ...mesh.userData });
  }
  function addBanner(lane, z, v) {
    const key = `banner${v}`;
    const mesh = acquire(key, () => buildBanner(v));
    mesh.position.set(LANES[lane], 0, z);
    obstacles.push({ key, mesh, x: LANES[lane], z, hit: false, ...mesh.userData });
  }
  function addCoin(x, y, z) {
    if (coins.length >= COIN_MAX) return;
    coins.push({ x, y, z, a: Math.random() * 6.28 });
  }
  function addPower(kind, lane, z) {
    const key = `pw${kind}`;
    const mesh = acquire(key, () => buildPowerup(kind));
    mesh.position.set(LANES[lane], 1.2, z);
    powerups.push({ key, mesh, kind, x: LANES[lane], y: 1.2, z });
  }
  const coinLine = (lane, z0, n, step = 2.1, y = 0.95) => { for (let i = 0; i < n; i++) addCoin(LANES[lane], y, z0 - i * step); };
  const coinArc = (lane, z0, n = 7, step = 1.5) => {
    for (let i = 0; i < n; i++) { const k = i / (n - 1); addCoin(LANES[lane], 0.9 + Math.sin(k * Math.PI) * 1.5, z0 - i * step); }
  };
  const rnd = (n) => Math.floor(Math.random() * n);
  const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = rnd(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };

  /** z0 에서 시작하는 한 묶음을 만들고 그 길이를 돌려줌 */
  function spawnPattern(z0) {
    const diff = Math.min(1, S.t / 100);
    if (S.cleared < 2) { coinLine(rnd(3), z0 - 1, 6 + rnd(3)); S.cleared++; return 18; }
    const w = [
      ['coins', 26 - diff * 8], ['truck', 22], ['double', 6 + diff * 14], ['low', 14], ['banner', 12], ['mixed', 4 + diff * 14], ['scooter', 8],
    ];
    let tot = w.reduce((a, b) => a + b[1], 0); let r = Math.random() * tot; let kind = 'coins';
    for (const [k, v] of w) { if ((r -= v) <= 0) { kind = k; break; } }
    let len = 12;
    const lanes = shuffle([0, 1, 2]);
    if (kind === 'coins') {
      const n = 8 + rnd(5);
      if (Math.random() < 0.45) { let l = lanes[0]; for (let i = 0; i < n; i++) { if (i && i % 4 === 0) l = Math.max(0, Math.min(2, l + (Math.random() < 0.5 ? -1 : 1))); addCoin(LANES[l], 0.95, z0 - i * 2.1); } }
      else coinLine(lanes[0], z0, n);
      len = n * 2.1;
    } else if (kind === 'truck') {
      addTruck(lanes[0], z0 - 3, rnd(4));
      coinLine(lanes[1], z0, 8);
      if (Math.random() < 0.5) coinLine(lanes[2], z0 - 2, 5);
      len = 17;
    } else if (kind === 'double') {
      addTruck(lanes[0], z0 - 3, rnd(4)); addTruck(lanes[1], z0 - 3, rnd(4));
      if (Math.random() < 0.6) coinLine(lanes[2], z0 + 1, 8); else addLow(lanes[2], z0 - 3, rnd(2));
      len = 12;
    } else if (kind === 'low') {
      const n = 1 + rnd(3); const k = rnd(2);
      for (let i = 0; i < n; i++) addLow(lanes[i], z0 - 2, k);
      coinArc(lanes[0], z0 + 3);
      len = 10;
    } else if (kind === 'banner') {
      const n = 1 + rnd(3); const v = rnd(4);
      for (let i = 0; i < n; i++) addBanner(lanes[i], z0 - 2, v);
      for (let i = 0; i < 5; i++) addCoin(LANES[lanes[0]], 0.6, z0 + 3 - i * 1.4);
      len = 10;
    } else if (kind === 'mixed') {
      addTruck(lanes[0], z0 - 3, rnd(4)); addLow(lanes[1], z0 - 3, rnd(2)); addBanner(lanes[2], z0 - 3, rnd(4));
      len = 11;
    } else { // scooter
      const n = 1 + rnd(2);
      for (let i = 0; i < n; i++) addLow(lanes[i], z0 - 2 - i * 5, 2);
      coinLine(lanes[2], z0, 7);
      len = 14;
    }
    if (Math.random() < 0.09) addPower(rnd(3), lanes[2], z0 - len - 3);
    return len;
  }

  function topUpWorld() {
    while (S.cursor > -SPAWN_AHEAD) {
      const len = spawnPattern(S.cursor);
      const gap = 8 + Math.random() * 5 + S.speed * 0.22;
      S.cursor -= len + gap;
    }
  }

  /* ───────── 입력 ───────── */
  function setLane(dir) {
    if (S.mode !== 'run' && S.mode !== 'title') return;
    if (S.mode === 'title') { startRun(); return; }
    const n = Math.max(0, Math.min(2, S.lane + dir));
    if (n === S.lane) { S.shake = Math.max(S.shake, 0.12); return; }
    S.prevLane = S.lane; S.lane = n; sfx.lane();
  }
  function doJump() {
    if (S.mode === 'title') { startRun(); return; }
    if (S.mode !== 'run' || S.air) return;
    S.vy = Math.sqrt(2 * GRAV * (S.power.spring > 0 ? SPRING_H : JUMP_H));
    S.air = true; S.rolling = 0; S.queueRoll = false; sfx.jump();
  }
  function doRoll() {
    if (S.mode === 'title') { startRun(); return; }
    if (S.mode !== 'run') return;
    if (S.air) { S.fastFall = true; S.queueRoll = true; return; }
    if (S.rolling > 0) return;
    S.rolling = ROLL_TIME; S.rollAng = 0; sfx.roll();
  }

  window.addEventListener('keydown', (e) => {
    unlockAudio();
    if (e.repeat && e.code !== 'KeyP') return;
    const k = e.code;
    if (S.mode === 'over') { if (k === 'Space' || k === 'Enter') { e.preventDefault(); restart(); } return; }
    if (k === 'Escape' || k === 'KeyP') { togglePause(); return; }
    if (S.paused) return;
    if (k === 'ArrowLeft' || k === 'KeyA') { e.preventDefault(); setLane(-1); }
    else if (k === 'ArrowRight' || k === 'KeyD') { e.preventDefault(); setLane(1); }
    else if (k === 'ArrowUp' || k === 'KeyW' || k === 'Space') { e.preventDefault(); doJump(); }
    else if (k === 'ArrowDown' || k === 'KeyS') { e.preventDefault(); doRoll(); }
    else if (k === 'Enter' && S.mode === 'title') startRun();
  });

  let tp = null;
  window.addEventListener('pointerdown', (e) => {
    unlockAudio();
    if (e.target.closest('button, a')) return;
    tp = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false };
  });
  window.addEventListener('pointermove', (e) => {
    if (!tp || e.pointerId !== tp.id || S.paused) return;
    const dx = e.clientX - tp.x; const dy = e.clientY - tp.y;
    if (Math.hypot(dx, dy) < 28) return;
    tp.moved = true;
    if (Math.abs(dx) > Math.abs(dy)) setLane(dx > 0 ? 1 : -1); else if (dy < 0) doJump(); else doRoll();
    tp.x = e.clientX; tp.y = e.clientY;
  });
  const endPtr = (e) => {
    if (!tp || e.pointerId !== tp.id) return;
    if (!tp.moved && S.mode === 'title' && !S.paused) startRun();
    else if (!tp.moved && S.mode === 'over' && S.deadT > 1.2) restart();
    tp = null;
  };
  window.addEventListener('pointerup', endPtr);
  window.addEventListener('pointercancel', () => { tp = null; });
  document.addEventListener('visibilitychange', () => { if (document.hidden && S.mode === 'run' && !S.paused) togglePause(true); });
  document.addEventListener('contextmenu', (e) => e.preventDefault());

  /* ───────── 흐름 ───────── */
  function showOnly(id) { ['title', 'over', 'pause'].forEach((n) => { $(n).hidden = n !== id; }); }
  function startRun() {
    if (S.mode !== 'title') return;
    S.mode = 'run'; S.intro = 0; S.t = 0;
    showOnly(null); $('hud').classList.add('playing');
    unlockAudio();
    TOKEN_RUN.begin();
  }
  function restart() {
    clearWorld();
    resetState('run');
    S.intro = 1;
    showOnly(null); $('hud').classList.add('playing');
    S.speed = 14;
    topUpWorld();
    refreshHud(true);
    TOKEN_RUN.begin();
  }
  function togglePause(force) {
    if (S.mode !== 'run') return;
    S.paused = force === undefined ? !S.paused : force;
    $('pause').hidden = !S.paused;
  }
  $('btnPause').addEventListener('click', () => togglePause());
  $('btnResume').addEventListener('click', () => togglePause(false));
  $('btnRetry').addEventListener('click', restart);
  $('btnMute').addEventListener('click', () => {
    muted = !muted; localStorage.setItem('rift:fat-runner:mute', muted ? '1' : '0'); $('btnMute').textContent = muted ? '🔇' : '🔊';
  });
  $('btnMute').textContent = muted ? '🔇' : '🔊';

  function burst(x, y, z, kind, n = 6, spread = 2) {
    for (let i = 0; i < n; i++) {
      const m = new THREE.Mesh(partGeo, partMats[kind]);
      m.position.set(x, y, z);
      scene.add(m);
      parts.push({ mesh: m, vx: (Math.random() - 0.5) * spread * 2, vy: Math.random() * spread + 0.6, vz: (Math.random() - 0.5) * spread, life: 0.45 + Math.random() * 0.25, max: 0.7 });
    }
  }

  function stumble() {
    if (S.t - S.lastStumble < 7) return die('caught');
    S.lastStumble = S.t; S.stumbleT = 0.6; S.slow = 0.5; S.shake = 0.6;
    S.rolling = 0; sfx.stumble(); burst(S.px, 0.8, 0, 'star', 8, 3);
    $('flash').classList.remove('on'); void $('flash').offsetWidth; $('flash').classList.add('on');
    S.rolling = 0;
  }
  function die(cause) {
    if (S.mode === 'dead' || S.mode === 'over') return;
    S.mode = 'dead'; S.deadT = 0; S.cause = cause; S.shake = 0.8; sfx.crash();
    burst(S.px, 1, 0, 'dust', 14, 4);
    const best = Math.floor(S.score) > save.best;
    if (best) save.best = Math.floor(S.score);
    save.burgers += S.burgers; save.lastBest = best;
    writeSave(save);
    S.newBest = best;
  }

  /* ───────── 충돌 ───────── */
  const PLAYER_HALF_W = 0.5;
  function collide() {
    const feet = S.py;
    const top = S.py + (S.rolling > 0 ? 1.15 : 2.0);
    for (const o of obstacles) {
      if (o.hit) continue;
      if (Math.abs(o.z) > o.halfLen + 0.45) continue;
      const dx = Math.abs(o.x - S.px);
      if (dx > o.halfW + PLAYER_HALF_W - 0.1) continue;
      if (o.type === 'banner') {
        if (top <= o.low - 0.05 || feet >= o.h) continue;
        o.hit = true; stumble(); continue;
      }
      if (feet >= o.h - 0.05) continue; // 위를 넘어감
      if (o.type === 'truck') {
        const pen = o.z + o.halfLen + 0.45;       // 트럭 앞면이 플레이어 앞으로 파고든 깊이
        if (dx < 0.9 && pen < 1.4) { o.hit = true; return die('crash'); }
        // 옆구리 → 가던 차선으로 되돌림
        S.lane = S.prevLane; if (S.lane === Math.round(S.px / 2.2) + 1 && dx < 1.0) S.lane = Math.max(0, Math.min(2, S.lane + (S.px > o.x ? 1 : -1)));
        S.px += (S.px > o.x ? 0.12 : -0.12);
        stumble();
        if (S.mode === 'dead') return;
      } else {
        o.hit = true; stumble();
      }
    }
  }

  /* ───────── HUD ───────── */
  const hud = { score: -1, burgers: -1, meters: -1 };
  function refreshHud(force) {
    const sc = Math.floor(S.score), bg = S.burgers, mt = Math.floor(S.dist);
    if (force || sc !== hud.score) { $('score').textContent = sc.toLocaleString(); hud.score = sc; TOKEN_RUN.report(sc); }
    if (force || bg !== hud.burgers) { $('burgers').textContent = bg; hud.burgers = bg; }
    if (force || mt !== hud.meters) { $('meters').textContent = mt; hud.meters = mt; }
    const box = $('power');
    ['magnet', 'spring', 'x2'].forEach((k) => {
      let el = box.querySelector(`[data-k="${k}"]`);
      const t = S.power[k];
      if (t > 0) {
        if (!el) {
          el = document.createElement('div'); el.className = 'pw'; el.dataset.k = k;
          el.innerHTML = `<span class="ic">${POWER_LABEL[k][0]}</span><span class="nm">${POWER_LABEL[k][1]}</span><i><b></b></i>`;
          box.appendChild(el);
        }
        el.querySelector('b').style.width = `${Math.max(0, t / POWER_TIME[k]) * 100}%`;
      } else if (el) el.remove();
    });
  }

  /* ───────── 업데이트 ───────── */
  const camRun = new THREE.Vector3(); const camLook = new THREE.Vector3();
  function layout() {
    const w = stage.clientWidth || window.innerWidth; const h = stage.clientHeight || window.innerHeight;
    renderer.setSize(w, h);
    cam.aspect = w / h;
    cam.fov = cam.aspect < 0.75 ? 82 : cam.aspect < 1.2 ? 70 : 58;
    cam.updateProjectionMatrix();
    camRun.set(0, cam.aspect < 0.75 ? 6.1 : 4.8, cam.aspect < 0.75 ? 11.2 : 8.8);
  }
  window.addEventListener('resize', layout);
  layout();

  const clock = new THREE.Clock();
  const ease = (k) => k * k * (3 - 2 * k);
  let poseT = 0;

  function update(dt) {
    S.t += S.mode === 'run' ? dt : 0;
    S.idleT += dt;

    /* 속도 */
    if (S.mode === 'run') {
      S.intro = Math.min(1, S.intro + dt / 0.9);
      const target = (17 + Math.min(15, S.t * 0.14)) * S.slow;
      S.speed += (target - S.speed) * Math.min(1, dt * 3);
      S.slow += (1 - S.slow) * Math.min(1, dt * 1.6);
      if (S.stumbleT > 0) S.stumbleT -= dt;
    } else if (S.mode === 'title') {
      S.speed = 5;
    } else if (S.mode === 'dead') {
      S.speed += (0 - S.speed) * Math.min(1, dt * 7);
    } else S.speed = 0;

    const d = S.speed * dt;
    if (d > 0) {
      world.scroll(d);
      for (const o of obstacles) { o.z += d; o.mesh.position.z = o.z; }
      for (const c of coins) { c.z += d; }
      for (const p of powerups) { p.z += d; p.mesh.position.z = p.z; }
      S.cursor += d;
    }
    if (S.mode === 'run') {
      S.dist += d;
      S.score += d * (S.power.x2 > 0 ? 2 : 1);
      topUpWorld();
    }

    /* 플레이어 */
    if (S.mode === 'run' || S.mode === 'title') {
      const tx = LANES[S.lane];
      const dx = tx - S.px; const step = 24 * dt;
      S.px += Math.abs(dx) <= step ? dx : Math.sign(dx) * step;
      if (S.air) {
        S.vy -= GRAV * dt * (S.fastFall ? 2.4 : 1);
        S.py += S.vy * dt;
        if (S.py <= 0) {
          S.py = 0; S.vy = 0; S.air = false; S.fastFall = false; sfx.land(); burst(S.px, 0.1, 0, 'dust', 4, 1.5);
          if (S.queueRoll) { S.queueRoll = false; S.rolling = ROLL_TIME; S.rollAng = 0; sfx.roll(); }
        }
      }
      if (S.rolling > 0) { S.rolling -= dt; S.rollAng = (1 - Math.max(0, S.rolling) / ROLL_TIME) * Math.PI * 2; }
      ['magnet', 'spring', 'x2'].forEach((k) => { if (S.power[k] > 0) S.power[k] = Math.max(0, S.power[k] - dt); });
      S.phase += dt * (6 + S.speed * 0.32);
    }

    /* 코인 / 파워업 */
    if (S.mode === 'run') {
      const mg = S.power.magnet > 0;
      for (let i = coins.length - 1; i >= 0; i--) {
        const c = coins[i];
        if (mg && c.z > -16 && c.z < 3) {
          const k = Math.min(1, dt * 10);
          c.x += (S.px - c.x) * k; c.y += (S.py + 1 - c.y) * k; c.z += (0 - c.z) * Math.min(1, dt * 6);
        }
        const near = Math.abs(c.z) < 1.0 && Math.abs(c.x - S.px) < 1.0 && c.y > S.py - 0.2 && c.y < S.py + (S.rolling > 0 ? 1.3 : 2.3);
        if (near) {
          S.burgers++; S.combo = (S.combo || 0) + 1; S.score += 10 * (S.power.x2 > 0 ? 2 : 1);
          sfx.coin(); burst(c.x, c.y, c.z, 'coin', 4, 1.6);
          coins.splice(i, 1); continue;
        }
        if (c.z > 12) { coins.splice(i, 1); continue; }
        c.a += dt * 3.2;
      }
      for (let i = powerups.length - 1; i >= 0; i--) {
        const p = powerups[i];
        p.mesh.rotation.y += dt * 3; p.mesh.position.y = p.y + Math.sin(S.idleT * 3) * 0.12;
        if (Math.abs(p.z) < 1.1 && Math.abs(p.x - S.px) < 1.1 && S.py < 2.6) {
          S.power[['magnet', 'spring', 'x2'][p.kind]] = POWER_TIME[['magnet', 'spring', 'x2'][p.kind]];
          sfx.power(); burst(p.x, p.y, 0, 'coin', 10, 2.5);
          release(p.key, p.mesh); powerups.splice(i, 1); continue;
        }
        if (p.z > 12) { release(p.key, p.mesh); powerups.splice(i, 1); }
      }
      // 지나간 장애물 정리
      for (let i = obstacles.length - 1; i >= 0; i--) { if (obstacles[i].z - obstacles[i].halfLen > 14) { release(obstacles[i].key, obstacles[i].mesh); obstacles.splice(i, 1); } }
      collide();
      if (S.t > 0.5 && S.combo && S.t - (S.lastCoinT || 0) > 1.2) S.combo = 0;
    } else if (S.mode === 'title') {
      for (const c of coins) c.a += dt * 3;
    }

    /* 파티클 */
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i];
      p.life -= dt; p.vy -= 9 * dt;
      p.mesh.position.x += p.vx * dt; p.mesh.position.y += p.vy * dt; p.mesh.position.z += (p.vz + S.speed) * dt;
      p.mesh.scale.setScalar(Math.max(0.01, p.life / p.max));
      if (p.life <= 0) { scene.remove(p.mesh); parts.splice(i, 1); }
    }

    /* 죽음 */
    if (S.mode === 'dead') {
      S.deadT += dt;
      if (S.deadT > 0.95) {
        S.mode = 'over';
        $('overScore').textContent = Math.floor(S.score).toLocaleString();
        $('overBest').textContent = save.best.toLocaleString();
        $('overBurgers').textContent = S.burgers;
        $('overMeters').textContent = `${Math.floor(S.dist)}m`;
        $('overTitle').textContent = S.cause === 'caught' ? '주방장에게 잡혔다!' : '트럭에 쾅!';
        $('newBest').hidden = !S.newBest;
        $('hud').classList.remove('playing');
        showOnly('over');
      }
    } else if (S.mode === 'over') S.deadT += dt;

    /* 주방장 (비틀거린 뒤 7초 동안 바로 뒤에서 쫓아옴) */
    const near = S.mode === 'run' && S.t - S.lastStumble < 7;
    const chaseTarget = S.mode === 'dead' || S.mode === 'over' ? (S.cause === 'caught' ? 1.4 : 16) : near ? 5.4 : 17;
    S.chaseZ += (chaseTarget - S.chaseZ) * Math.min(1, dt * (near ? 5 : 1.6));

    /* 자세 */
    poseT += dt;
    const lean = (LANES[S.lane] - S.px);
    let mode = 'run';
    if (S.mode === 'title') mode = 'idle';
    else if (S.mode === 'dead' || S.mode === 'over') mode = 'dead';
    else if (S.stumbleT > 0) mode = 'stumble';
    else if (S.rolling > 0 && !S.air) mode = 'roll';
    else if (S.air) mode = 'jump';
    poseRunner(player, mode, { phase: S.phase, t: mode === 'dead' ? S.deadT : poseT, vy: S.vy, roll: S.rollAng });
    const faceK = S.mode === 'title' ? 0 : ease(Math.min(1, S.intro * 1.6));
    player.root.position.set(S.px, S.py, 0);
    player.root.rotation.set(0, Math.PI * faceK + lean * 0.12, -lean * 0.06 * (faceK > 0.5 ? 1 : 0));
    shadow.position.set(S.px, 0.03, 0);
    const sh = Math.max(0.4, 1.9 - S.py * 0.35);
    shadow.scale.set(sh, 1, sh);

    // 주방장
    const cphase = S.phase * 0.95;
    poseRunner(chaser, S.mode === 'over' || S.mode === 'dead' ? 'idle' : 'run', { phase: cphase, t: poseT });
    chaser.root.position.set(S.px * 0.9, 0, S.chaseZ);
    chaser.root.rotation.y = S.mode === 'over' && S.cause === 'caught' ? 0 : Math.PI;
    chaser.root.visible = S.chaseZ < 15;
    chaserShadow.position.set(S.px * 0.9, 0.03, S.chaseZ);
    chaserShadow.visible = chaser.root.visible;

    /* 카메라 */
    let cx; let cy; let cz; let lx; let ly; let lz;
    if (S.mode === 'title') {
      const sway = Math.sin(S.idleT * 0.5) * 0.5;
      cx = sway; cy = 2.5; cz = 6.4; lx = 0; ly = 1.55; lz = 0;
    } else {
      const k = ease(S.intro);
      cx = (S.px * 0.62) * k; cy = 2.5 + (camRun.y - 2.5) * k + S.py * 0.18; cz = 6.4 + (camRun.z - 6.4) * k;
      lx = S.px * 0.4; ly = 1.55 + 0.2 * k; lz = -2 - 8 * k;
      if (S.mode === 'over') { cz -= Math.min(1, S.deadT) * 2; }
    }
    if (S.shake > 0) { S.shake = Math.max(0, S.shake - dt * 1.8); cx += (Math.random() - 0.5) * S.shake * 0.35; cy += (Math.random() - 0.5) * S.shake * 0.35; }
    cam.position.set(cx, cy, cz);
    cam.lookAt(lx, ly, lz);

    drawCoins();
    if (S.mode === 'run' || S.mode === 'dead') refreshHud(false);
  }

  function frame() {
    const dt = Math.min(0.05, clock.getDelta());
    if (!S.paused) update(dt);
    renderer.render(scene, cam);
  }

  // 타이틀 화면용 최고 기록
  $('titleBest').textContent = save.best.toLocaleString();
  $('titleBurgers').textContent = save.burgers.toLocaleString();
  // 타이틀 배경: 코인 몇 개 + 거리 천천히 흐름
  S.cursor = -40;
  coinLine(0, -12, 4, 3); coinLine(2, -12, 4, 3);
  showOnly('title');
  refreshHud(true);

  renderer.setAnimationLoop(frame);

  if (debug) window.__run = { addTruck, addLow, addBanner, addCoin, addPower, S, world, player, chaser, obstacles: () => obstacles, coins: () => coins, scene, cam, startRun, restart, die, stumble, setLane, doJump, doRoll, renderer };
}
