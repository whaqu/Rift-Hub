/**
 * Rift Hub 품질 설정 (고품질 / 밸런스 모드)
 *
 * 해상도(렌더링 해상도, 픽셀 비율)는 두 모드 모두 그대로 둡니다.
 * 밸런스 모드는 외관을 최소한으로 줄이고, 렌더 거리와 불필요한 연산/로딩을 줄여 저사양(예: Intel N100)에서 랙을 줄입니다.
 *
 * 사용법:
 *   const quality = getQualityPreset();          // 저장된 설정 또는 자동 추천
 *   applyQualityToRenderer(renderer, quality);
 *   applyQualityToScene(scene, camera, quality);
 *   setQualityPreset('balance');                 // 허브/게임 설정 화면에서 전환
 */
import * as THREE from 'three';

const STORAGE_KEY = 'rift:quality';

export const QUALITY_PRESETS = {
  high: {
    name: '고품질',
    drawDistance: 1000,        // 카메라 far 거리
    shadows: true,
    shadowMapSize: 2048,
    fogDensity: 0,             // 0 = 안개 없음
    particleScale: 1.0,        // 파티클 개수 배율 (게임 코드에서 참조)
    lazyLoadRadius: 300,       // 이 거리 밖의 에셋은 미리 로드하지 않음
    envIntensity: 1.0,
  },
  balance: {
    name: '밸런스',
    drawDistance: 180,         // 렌더 거리를 짧게
    shadows: false,            // 그림자 끔 (가장 비싼 연산 중 하나)
    shadowMapSize: 512,
    fogDensity: 0.012,         // 안개로 먼 거리를 가려 드로우콜을 줄임
    particleScale: 0.25,       // 파티클 줄임
    lazyLoadRadius: 80,        // 가까운 에셋만 로드
    envIntensity: 0.6,
  },
};

/** 저사양 기기 추정: 논리 코어 4개 이하 또는 메모리 4GB 이하이면 밸런스를 추천 */
function guessLowEndDevice() {
  const cores = navigator.hardwareConcurrency || 8;
  const memory = navigator.deviceMemory || 8;
  return cores <= 4 || memory <= 4;
}

/** 저장된 설정을 읽고, 없으면 기기에 맞는 기본값을 씁니다. */
export function getQualityPreset() {
  const saved = localStorage.getItem(STORAGE_KEY);
  if (saved && QUALITY_PRESETS[saved]) return saved;
  return guessLowEndDevice() ? 'balance' : 'high';
}

export function setQualityPreset(key) {
  if (!QUALITY_PRESETS[key]) throw new Error(`알 수 없는 품질 설정: ${key}`);
  localStorage.setItem(STORAGE_KEY, key);
  return QUALITY_PRESETS[key];
}

/** 렌더러 설정. 해상도(픽셀 비율)는 건드리지 않습니다. */
export function applyQualityToRenderer(renderer, key) {
  const q = QUALITY_PRESETS[key];
  renderer.shadowMap.enabled = q.shadows;
  renderer.shadowMap.type = q.shadows ? THREE.PCFSoftShadowMap : THREE.BasicShadowMap;
}

/** 씬/카메라 설정: 렌더 거리, 안개, 그림자 맵 크기 등 */
export function applyQualityToScene(scene, camera, key) {
  const q = QUALITY_PRESETS[key];
  camera.far = q.drawDistance;
  camera.updateProjectionMatrix();
  scene.fog = q.fogDensity > 0 ? new THREE.FogExp2(0x0b0b10, q.fogDensity) : null;
  scene.environmentIntensity = q.envIntensity;
  scene.traverse((obj) => {
    if (obj.isLight && obj.shadow) {
      obj.castShadow = q.shadows;
      obj.shadow.mapSize.set(q.shadowMapSize, q.shadowMapSize);
      obj.shadow.map?.dispose();
      obj.shadow.map = null; // 다음 프레임에 새 크기로 재생성
    }
  });
}

/**
 * 거리 기반 지연 로딩: 플레이어(카메라) 근처 에셋만 로드합니다.
 * @param {{ position: THREE.Vector3, loaded: boolean, load: () => void, unload?: () => void }[]} assets
 * @param {THREE.Vector3} playerPos
 * @param {string} key 품질 설정 키
 */
export function updateLazyAssets(assets, playerPos, key) {
  const radius = QUALITY_PRESETS[key].lazyLoadRadius;
  for (const a of assets) {
    const near = a.position.distanceTo(playerPos) <= radius;
    if (near && !a.loaded) {
      a.load();
      a.loaded = true;
    } else if (!near && a.loaded && a.unload) {
      a.unload();
      a.loaded = false;
    }
  }
}
