/**
 * Rift Hub 공용 렌더링 설정 (Three.js)
 *
 * 폴리곤이 각져 보이는 주된 원인을 줄이기 위한 공통 설정입니다.
 *  - 법선(normal) 평활화: 공유 정점을 합친 뒤 법선을 다시 계산
 *  - 환경 조명(IBL) + ACES 톤 매핑 + 그림자
 *  - 픽셀 비율과 안티앨리어싱 설정
 *
 * 필요 패키지: three
 */
import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

/**
 * 렌더러를 고품질 설정으로 만듭니다.
 * @param {HTMLElement} container 캔버스를 붙일 요소
 * @returns {THREE.WebGLRenderer}
 */
export function createRenderer(container) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(container.clientWidth, container.clientHeight);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  container.appendChild(renderer.domElement);
  return renderer;
}

/**
 * 씬에 환경 조명을 적용합니다. 금속/광택 재질이 자연스럽게 보이게 해 줍니다.
 * @param {THREE.Scene} scene
 * @param {THREE.WebGLRenderer} renderer
 */
export function applyEnvironment(scene, renderer) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  pmrem.dispose();
}

/**
 * 면이 각져 보이지 않도록 법선을 부드럽게 만듭니다.
 * 같은 위치의 정점을 합친 뒤 법선을 다시 계산합니다.
 * 날카로워야 하는 모서리(예: 상자)에는 쓰지 말고, 곡면 모델에 사용합니다.
 * @param {THREE.BufferGeometry} geometry 지오메트리
 * @returns {THREE.BufferGeometry}
 */
export function smoothGeometry(geometry) {
  const geo = geometry.index ? geometry : mergeVertices(geometry);
  geo.deleteAttribute('normal');
  geo.computeVertexNormals();
  return geo;
}

/**
 * 조명 세팅 (키 라이트 + 그림자 + 약한 채움광)
 * @param {THREE.Scene} scene
 */
export function addDefaultLights(scene) {
  const hemi = new THREE.HemisphereLight(0xffffff, 0x222233, 0.6);
  scene.add(hemi);

  const key = new THREE.DirectionalLight(0xffffff, 2.2);
  key.position.set(5, 10, 7);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.bias = -0.0005;
  scene.add(key);
}
