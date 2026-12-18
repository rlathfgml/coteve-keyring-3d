// Coteve Keyring 3D — 실물 질감 렌더 + Keyring_Ref 01 느낌의 비틀림 모션 (4:5, 8초 루프)
// 구조: 메인 스플릿 링 → 연결 링 → 랍스터(원형) 고리 → { 비즈 참, 튜브, 로고 참, 스위블 훅 → 치아 케이스 }
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';
import { splitRing, jumpRing, ringClasp, swivelHook, toothCase } from './parts.js';
import { buildTube } from './tube.js';
import { buildCharm } from './charm.js';
import { buildBeads } from './beads.js';
import { chromeRoughness, frostRoughness, grainMetal, makeTex } from './textures.js';
import { satinShell, softboxGloss, highlightShoulder, reflectionContrast, lavenderReflections } from './matfx.js';
import { backgroundTextures } from './bg.js';
import { createPost } from './postfx.js';
import { DURATION, motionAt, cameraAt } from './motion.js';
import { exportMp4 } from './exporter.js';
import { collisionBody, createSolver } from './collide.js';
import { precomputeChain } from './chain.js';

const W = 1080, H = 1350;
const canvas = document.getElementById('stage');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(1);
renderer.setSize(W, H, false);
renderer.toneMapping = THREE.NeutralToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.VSMShadowMap;

const scene = new THREE.Scene();
const BG = backgroundTextures(W, H);
scene.background = BG.scene;

// ── 조명: Soft Diffused Studio — 크고 가장자리가 부드럽게 번지는 소프트박스들 + 밝은 벽/바닥
//    (어두운 곳이 없어 크롬이 돌아도 까매지지 않고, 하이라이트가 넓고 부드럽게 맺힘)
function softStudio() {
  const s = new THREE.Scene();
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `varying vec3 vDir;
      float wrapA(float a){ return abs(atan(sin(a), cos(a))); }
      // 방위각(az, 0 = 카메라 쪽) · 고도(el) 기준 사각 소프트박스, soft 만큼 가장자리가 번짐
      float box(float az, float el, float az0, float el0, float hw, float hh, float soft){
        return (1.0 - smoothstep(hw, hw + soft, wrapA(az - az0))) * (1.0 - smoothstep(hh, hh + soft, abs(el - el0)));
      }
      void main(){
        vec3 d = normalize(vDir);
        float az = atan(d.x, d.z), el = asin(clamp(d.y, -1.0, 1.0));
        // 밝은 스튜디오 벽: 아래 연회색 → 위 흰빛 (살짝 라벤더)
        vec3 c = mix(vec3(0.36, 0.355, 0.39), vec3(0.56, 0.55, 0.61), smoothstep(-0.7, 0.9, d.y));
        vec3 W = vec3(1.0, 0.995, 1.0);
        c += W * 1.9 * box(az, el, -0.95, 0.30, 0.30, 0.55, 0.50);   // 키: 왼쪽 앞 큰 소프트박스 (정면에서 비켜 → 면에 밝음→은회색 그라데이션)
        c += W * 0.9 * box(az, el,  1.25, 0.10, 0.26, 0.65, 0.45);   // 필: 오른쪽
        c += W * 0.55 * box(az, el, -0.12, 0.42, 0.20, 0.22, 0.42);  // 정면 위 흰 반사판 → 정면 크롬 면이 위는 밝고 아래로 은회색 그라데이션
        c += W * 1.3 * smoothstep(0.65, 1.3, el);                     // 천장 확산판
        c += W * 1.2 * box(az, el, -1.75, 0.15, 0.10, 0.85, 0.22);   // 왼쪽 세로 띠 (돌 때 크롬에 흐르는 반사)
        c += W * 1.2 * box(az, el,  2.55, 0.10, 0.10, 0.85, 0.22);   // 뒤쪽 세로 띠
        c += W * 0.9 * box(az, el, -2.45, 0.20, 0.16, 0.70, 0.30);   // 뒤 왼쪽
        // 실제 촬영 스튜디오처럼 검은 플래그(가림판)·어두운 바닥 → 크롬에 진한 반사 띠가 생겨 금속 대비가 살아남
        // (가늘게 여러 개 → 어느 각도에서도 밝은 소프트박스와 함께 비쳐, 통째로 새까매지지 않음)
        c *= 1.0 - 0.5 * box(az, el,  0.6, 0.05, 0.08, 0.95, 0.16);   // 정면에서 조금 떨어뜨림 (정면·뒷면이 카메라를 볼 때 통째로 어두워지지 않게)
        c *= 1.0 - 0.6 * box(az, el, -1.35, 0.10, 0.07, 0.95, 0.14);
        c *= 1.0 - 0.6 * box(az, el,  1.95, 0.05, 0.11, 0.95, 0.18);
        c *= 1.0 - 0.6 * box(az, el,  3.05, 0.00, 0.13, 0.95, 0.20);
        c *= mix(1.0, 0.72, smoothstep(-0.08, -0.35, d.y));          // 수평선 아래 살짝 어두운 띠 (링 아래쪽에 짙은 반사)
        c += vec3(0.2, 0.198, 0.215) * smoothstep(-0.45, -0.85, d.y);  // 바닥은 흰 스윕 반사 → 참이 아래로 기울어 바닥을 비춰도 새까매지지 않음
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
  s.add(new THREE.Mesh(new THREE.SphereGeometry(50, 96, 48), mat));
  const pm = new THREE.PMREMGenerator(renderer);
  const t = pm.fromScene(s, 0.02, 0.1, 100).texture;   // 살짝 블러 → 소프트박스 경계가 더 부드럽게
  pm.dispose(); mat.dispose();
  return t;
}
const ENV = { env: softStudio(), name: 'Soft Diffused Studio' };
scene.environment = ENV.env;
scene.environmentIntensity = 1.0;

// 부드러운 전체 채움광 (그림자 쪽도 밝게)
scene.add(new THREE.HemisphereLight('#ffffff', '#e6e0f2', 0.35));

const key = new THREE.DirectionalLight('#ffffff', 0.55);   // 약하게 — 그림자는 연하고 넓게 퍼지도록
key.position.set(-5, 8, 10);
key.castShadow = true;
key.shadow.mapSize.set(2048, 2048);
key.shadow.radius = 14;   // 부드럽지만 오너먼트끼리 겹친 곳에 접촉 그림자가 보이게
key.shadow.blurSamples = 25;
key.shadow.bias = -0.0002;
Object.assign(key.shadow.camera, { left: -7, right: 7, top: 7, bottom: -7, near: 1, far: 40 });
scene.add(key, key.target);

// 큰 확산 소프트박스 — 넓고 부드러운 하이라이트 (작고 강한 띠 대신)
RectAreaLightUniformsLib.init();
const strip = (w, h, intensity, pos) => {
  const l = new THREE.RectAreaLight('#ffffff', intensity, w, h);
  l.position.set(...pos); l.lookAt(0, 0, 0); scene.add(l); return l;
};
strip(8, 14, 1.9, [-6, 4, 11]);    // 왼쪽 앞 큰 소프트박스 (주광)
strip(7, 14, 0.8, [10, 2, 6]);     // 오른쪽 필
strip(12, 6, 0.8, [0, 12, 4]);     // 위 확산판

// ── 재질
const chromeR = makeTex(chromeRoughness(3), 1);
// 로고 참: 샌드블라스트 실버 결 (UV = 로고 도형 단위, 1단위 ≈ 화면 1px → 입자 하나가 1px 안팎)
const gLetters = grainMetal(7, 0.24), gBase = grainMetal(8, 0.32);
const grainTex = cv => { const t = makeTex(cv, 1); t.repeat.set(1 / 300, 1 / 300); return t; };   // 입자 크기 절반 (더 곱고 촘촘하게)
const frostR = makeTex(frostRoughness(9), 0.7);
const flossStripe = (() => {
  const c = document.createElement('canvas'); c.width = 8; c.height = 512;
  const x = c.getContext('2d');
  for (let y = 0; y < 512; y++) {
    const v = Math.round(128 + 110 * Math.sin(y * 0.9) * (0.6 + 0.4 * Math.sin(y * 0.13)));
    x.fillStyle = `rgb(${v},${v},${v})`; x.fillRect(0, y, 8, 1);
  }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
})();

const M = {
  chrome: new THREE.MeshPhysicalMaterial({ color: '#dcdce1', metalness: 1,   // 니켈 도금 실버 (밝은 반사 + 진한 반사 띠 대비)
    roughness: 0.16, roughnessMap: chromeR }),
  // 치아 케이스: 반투명 사틴 PP (첨부 사진) — 안의 치실 통이 보이고, 두께가 겹치는 가장자리는 하얗게 뿌옇게,
  // 표면은 살짝 무광이라 하이라이트가 넓고 부드럽게 퍼짐
  clear: new THREE.MeshPhysicalMaterial({
    // keyring_material_ref 01·02: 연보라빛 우윳빛 프로스트 — 치실 통은 흐리게 비치고, 두께 있는 가장자리는 더 진한 라벤더
    color: '#f6f1fc', metalness: 0, roughness: 0.26, roughnessMap: frostR,
    transmission: 0.93, thickness: 0.7, ior: 1.49, attenuationColor: '#dacfe2', attenuationDistance: 1.0,
    specularIntensity: 0.75, sheen: 0.2, sheenRoughness: 0.45, sheenColor: '#ffffff', envMapIntensity: 1.0,
  }),
  floss: new THREE.MeshStandardMaterial({ color: '#fbfbfb', roughness: 0.82, bumpMap: flossStripe, bumpScale: 0.6 }),
  flossFace: new THREE.MeshStandardMaterial({ color: '#f7f7f7', roughness: 0.88, side: THREE.DoubleSide }),
  hub: new THREE.MeshPhysicalMaterial({ color: '#ececf2', roughness: 0.22, transmission: 0.55, thickness: 0.12, side: THREE.DoubleSide }),
};
satinShell(M.clear);   // 둥근 옆벽은 안쪽이 더 흐리게, 윤곽 회색 반사(어두운 테두리) 줄임
// 링·고리 (keyring_material_ref 01·02): 연마 크롬 — 반사 띠는 연보라빛 회색, 밝은 띠는 흰색
lavenderReflections(M.chrome, { tint: '#8a7f9a', amount: 0.7, lo: 0.15, hi: 0.9 });
reflectionContrast(M.chrome, { pivot: 1.15, gamma: 2.8, floor: 0.45 });
const charmMats = {
  // 샌드블라스트 실버 (keyring_material_ref 01·02): 아주 고운 결 — 가까이서도 입자가 거의 안 보이는 매끈한 무광
  chrome: new THREE.MeshPhysicalMaterial({ color: '#d3d3d8', metalness: 1, roughness: 0.55, bumpMap: grainTex(gLetters.bump), bumpScale: 0.012 }),
  satin: new THREE.MeshPhysicalMaterial({ color: '#cdcdd3', metalness: 1, roughness: 0.62, bumpMap: grainTex(gBase.bump), bumpScale: 0.012 }),
  // 옆벽: 결 없이 반쯤 연마 — 돌아갈 때 연보라 튜브·배경이 부드럽게 비침
  wall: new THREE.MeshPhysicalMaterial({ color: '#dcdce2', metalness: 1, roughness: 0.4 }),
  // 모서리 베벨: 텀블링으로 연마된 실버 — 사선에서 가는 흰 반사선
  edge: new THREE.MeshPhysicalMaterial({ color: '#d3d3d8', metalness: 1, roughness: 0.14 }),
};
softboxGloss(charmMats.edge, { baseT: 0.8, base: 1.5, coat: 0 });   // 베벨: 소프트박스가 비칠 때만 가는 반사선이 더 밝게
// 실버 톤 8% 낮춤 + 어두운 반사는 연보라로(검게 죽지 않게) + 아주 밝은 반사만 부드럽게 눌러 결이 남게
for (const [k, m] of Object.entries(charmMats)) {
  if (k !== 'wall') m.color.multiplyScalar(0.86);
  lavenderReflections(m, k === 'wall' ? { tint: '#b29ad8', amount: 0.85, lo: 0.3, hi: 1.2 } : { tint: '#b19bc9', amount: 0.6, lo: 0.2, hi: 0.8 });
  if (k !== 'wall') reflectionContrast(m, { pivot: 0.75, gamma: 1.3, floor: 0.9 });
  highlightShoulder(m, { knee: 0.6, room: 0.35 });
}

// ── 조립 (자식의 원점 = 부모 선재 위에 걸리는 접점)
const stage = new THREE.Group();     // 화면 중앙 맞춤
const hang = new THREE.Group();      // 맨 위 매달린 점 — 전체 비틀림/흔들림
const keyring = new THREE.Group();
scene.add(stage); stage.add(hang); hang.add(keyring);
const hangAt = (child, parent, x, y, wire) => { child.position.set(x, y + wire, 0); parent.add(child); };

const split = splitRing(M.chrome, { R: 0.88, r: 0.068 });   // 메인 링: 조금 키움 (지름 1.45 → 1.76cm)
keyring.add(split);
const SR = split.userData;
keyring.position.y = -(SR.R + SR.r);   // 링 맨 위가 매달린 점

// 메인 링 → 연결 링 → 랍스터(원형) 고리 → 모든 오너먼트
const jr1 = jumpRing(M.chrome, { R: 0.17, r: 0.034 });
hangAt(jr1, keyring, 0, -SR.R, SR.r);
const clasp = ringClasp(M.chrome, { ringR: 0.62, ringW: 0.055 });   // 고리 링을 키워 오너먼트 사이 여유
hangAt(clasp, jr1, 0, -(2 * 0.17 - 0.034), 0.034);
const CR = clasp.userData;
// 고리 링 아래쪽 호에 좌우 균형 있게: 비즈(왼쪽 끝) · 튜브 · 로고 참 · 스위블 → 치아 케이스(오른쪽 끝)
const ANG = { beads: -148, tube: -116, charm: -70, swivel: -36 };
const onClasp = deg => {
  const a = THREE.MathUtils.degToRad(deg);
  return [CR.ringR * Math.cos(a), CR.ringCenterY + CR.ringR * Math.sin(a)];
};

// 튜브도 연결 링으로 (고리 선재에 제대로 걸리고, 앞뒤로 비켜 갈 여유)
const tube = await buildTube(renderer);
const jr5 = jumpRing(M.chrome, { R: 0.17, r: 0.034 });
hangAt(jr5, clasp, ...onClasp(ANG.tube), CR.ringW);
const tubePivot = new THREE.Group();
tubePivot.add(tube.group);
hangAt(tubePivot, jr5, 0, -(2 * 0.17 - 0.034), 0.034);

const swivel = swivelHook(M.chrome);
hangAt(swivel, clasp, ...onClasp(ANG.swivel), CR.ringW);
const jr2 = jumpRing(M.chrome, { R: 0.13, r: 0.03 });
hangAt(jr2, swivel, 0, swivel.userData.bottom, swivel.userData.wire);
const tooth = toothCase(M);
hangAt(tooth, jr2, 0, -(2 * 0.13 - 0.03), 0.03);

const charmLen = tube.lengthCm * 1.1; // 로고 참 = 튜브 길이 + 10%
const charm = await buildCharm({ lengthCm: charmLen, materials: charmMats });
const jr3 = jumpRing(M.chrome, { R: 0.19, r: 0.034 });
hangAt(jr3, clasp, ...onClasp(ANG.charm), CR.ringW);
const charmPivot = new THREE.Group();
charm.body.position.y = -charm.holeR;
charmPivot.add(charm.body);
hangAt(charmPivot, jr3, 0, -(2 * 0.19 - 0.034), 0.034);

// 비즈 참: 튜브 옆 (가장 왼쪽), 가장 가늘고 가장 긴 줄 — 일렬로 곧게
const beads = await buildBeads(M);
const jr4 = jumpRing(M.chrome, { R: 0.15, r: 0.03 });
hangAt(jr4, clasp, ...onClasp(ANG.beads), CR.ringW);
const beadsPivot = new THREE.Group();
beadsPivot.add(beads.group);
hangAt(beadsPivot, jr4, 0, -(2 * 0.15 - 0.03), 0.03);

for (const o of [hang, clasp, tubePivot, swivel, tooth, charmPivot]) o.rotation.order = 'ZXY'; // 자기 축 비틀림 → 흔들림 순

// ── 기본(쉬는) 포즈 + 모션
const POSE = {
  tube: { x: -0.04, y: 0, z: -0.12 },        // 첫 장면 정면
  swivel: { x: 0.1, z: 0.42 },
  tooth: { y: -0.3, z: -0.06 },
  charm: { x: -0.06, y: 0, z: 0.1 },         // 첫 장면 정면
  beads: { x: 0.06, y: 0.35, z: -0.3 },
};
let motionOn = true;
// ── 비즈 줄 사슬 (얇은 실에 꿴 비즈 → 비즈마다 관절)
//    줄 전체의 스프링 흔들림 방향(연결 링 기준)을 '중력'으로 삼아, 방향이 바뀌면 아래 비즈일수록 늦게 따라오며 휘어짐
const _DOWN = new THREE.Vector3(0, -1, 0), _Y = new THREE.Vector3(0, 1, 0);
const _tw = new THREE.Quaternion(), _twi = new THREE.Quaternion(), _prev = new THREE.Quaternion(), _prevInv = new THREE.Quaternion(), _cur = new THREE.Quaternion();
const _be = new THREE.Euler(0, 0, 0, 'ZXY'), _bq = new THREE.Quaternion(), _bd = new THREE.Vector3();
// 줄 윗부분 방향 = 기본 포즈 + 줄 전체 스프링 흔들림 (고리에 기대 바깥으로 뻗음)
const beadsDir = (t, on, out = new THREE.Vector3()) => {
  const mb = on ? motionAt(t).beads : { x: 0, z: 0 };
  _be.set(POSE.beads.x + mb.x, 0, POSE.beads.z + mb.z);
  return out.copy(_DOWN).applyQuaternion(_bq.setFromEuler(_be));
};
// 중력 = 아래 + 돌 때 관성(스프링 흔들림만큼 기울어짐)
const _poseDir = beadsDir(0, false), _gv = new THREE.Vector3(), _tv = new THREE.Vector3();
const beadsGravity = (t, on) => _gv.copy(beadsDir(t, on, _tv)).sub(_poseDir).multiplyScalar(1.0).add(_DOWN).normalize();
// 늘어진 모양: 위는 바깥으로 기대고 천천히 세로로 휘어 내려감(drapeCm↑) + 비즈마다 살짝 다른 꺾임
const beadKinks = [beads.top, ...beads.lengths].map((_, k) => k < 2 ? null : [
  0.11 * Math.sin(k * 1.9 + 0.4) + 0.05 * Math.sin(k * 0.7 + 2.1),   // 옆
  0.09 * Math.sin(k * 1.3 + 1.2),                                     // 앞뒤
]);
const chainOpts = { lengths: [beads.top, ...beads.lengths], fixed: 2, duration: DURATION, drapeCm: 3.2, lagPerCm: 0.055, whip: 1.3, kinks: beadKinks };
const beadChain = precomputeChain({ ...chainOpts, topDir: t => beadsDir(t, true, _bd), gravityAt: t => beadsGravity(t, true) });
// 실에 헐겁게 꿰인 비즈: 비즈마다 조금씩 다른 기울기·회전 (일렬로 빳빳하지 않게, 고정 값)
const beadLoose = beads.segments.map((_, i) => {
  const r = k => Math.sin(i * 12.9898 + k * 78.233) * 43758.5453 % 1;
  return new THREE.Quaternion().setFromEuler(new THREE.Euler(0.09 * r(1), 0.28 * r(2), 0.09 * r(3)));
});
const beadRest = precomputeChain({ ...chainOpts, topDir: () => _poseDir, gravityAt: () => _DOWN }).sample(0).map(v => v.clone());
const ZERO = { x: 0, y: 0, z: 0, bob: 0 };
function applyMotion(time) {
  const m = motionOn ? motionAt(time) : null;
  const g = k => (m ? m[k] : ZERO);
  const hm = g('hang');
  hang.rotation.set(hm.x, hm.y, hm.z);
  hang.position.y = hm.bob;
  const c = g('clasp'); clasp.rotation.set(c.x, c.y, c.z);
  const tb = g('tube'); tubePivot.rotation.set(POSE.tube.x + tb.x, POSE.tube.y + tb.y, POSE.tube.z + tb.z);
  const sw = g('swivel'); swivel.rotation.set(POSE.swivel.x + sw.x, sw.y, POSE.swivel.z + sw.z);
  const th = g('tooth'); tooth.rotation.set(th.x, POSE.tooth.y + th.y, POSE.tooth.z + th.z);
  const ch = g('charm'); charmPivot.rotation.set(POSE.charm.x + ch.x, POSE.charm.y + ch.y, POSE.charm.z + ch.z);
  // 비즈: 사슬 방향표에서 비즈마다 방향을 받아 관절처럼 (줄 전체 비틀림은 모든 비즈에 같이)
  const bd = g('beads');
  _tw.setFromAxisAngle(_Y, POSE.beads.y + bd.y); _twi.copy(_tw).invert();
  const dirs = m ? beadChain.sample(time) : beadRest;
  _prev.setFromUnitVectors(_DOWN, dirs[0]);
  beadsPivot.quaternion.copy(_prev).multiply(_tw);
  beads.segments.forEach((sg, i) => {
    _cur.setFromUnitVectors(_DOWN, dirs[i + 1]);
    sg.quaternion.copy(_twi).multiply(_prevInv.copy(_prev).invert()).multiply(_cur).multiply(_tw).multiply(beadLoose[i]);
    _prev.copy(_cur);
  });
}
// ── 겹침 방지: 오너먼트끼리 뚫고 지나가지 않게 매 프레임 밀어냄
const solver = createSolver([
  collisionBody(tubePivot, { name: 'tube', mass: 1.0, ring: jr5, depth: -0.04, slack: 0.25 }),
  collisionBody(charmPivot, { name: 'charm', mass: 1.3, ring: jr3, depth: 0.16, slack: 0.3 }),             // 앞 층
  collisionBody(tooth, { name: 'tooth', mass: 0.8, ring: jr2, depth: -0.05, slack: 0.2 }),
  collisionBody(beadsPivot, { name: 'beads', anchors: beads.segments, mass: 0.5, ring: jr4, depth: -0.1, slack: 0.12 }), // 뒤 층
]);
function pose(time) { applyMotion(time); return solver.solve(hang); }

// 튜브·로고 참이 0초 장면에서 정확히 정면을 보도록 (모션·겹침 방지까지 반영해 몇 번 맞춤)
{
  const q = new THREE.Quaternion(), n = new THREE.Vector3();
  const facing = o => { o.getWorldQuaternion(q); n.set(0, 0, 1).applyQuaternion(q); return Math.atan2(n.x, n.z); };
  for (let k = 0; k < 6; k++) {
    pose(0);
    POSE.tube.y -= facing(tube.group);
    POSE.charm.y -= facing(charm.body);
  }
}

// ── 카메라 + 구도: 영상 첫 장면(0초)의 실제 화면 기준으로
//    메인 링이 가로 정중앙, 키링이 세로 정중앙 · 화면 높이 92%를 채우는 거리에서 20% 멀리
const FOV = 24, FILL = 0.86;
const camera = new THREE.PerspectiveCamera(FOV, W / H, 0.5, 300);
const tanH = Math.tan(THREE.MathUtils.degToRad(FOV / 2));
pose(0);
const box0 = new THREE.Box3().setFromObject(hang);
const size = box0.getSize(new THREE.Vector3()), center = box0.getCenter(new THREE.Vector3());
stage.position.set(0, -center.y, 0);   // 메인 링(회전축) = 가로 정중앙
let fitDist = Math.max((size.y / FILL / 2) / tanH, (size.x / FILL / 2) / (tanH * (W / H))) + size.z / 2;
// 원근 때문에 생기는 차이를 실제 화면에 투영해 두 번 보정
const framePts = [];
hang.traverse(m => {
  if (!m.isMesh) return;
  const p = m.geometry.attributes.position, step = Math.max(1, Math.floor(p.count / 400));
  for (let i = 0; i < p.count; i += step) framePts.push([m, i]);
});
for (let pass = 0; pass < 3; pass++) {
  camera.position.set(0, 0, fitDist); camera.lookAt(0, 0, 0); camera.updateMatrixWorld(true);
  stage.updateMatrixWorld(true);
  const v = new THREE.Vector3(); let x0 = 9, x1 = -9, y0 = 9, y1 = -9;
  for (const [m, i] of framePts) {
    v.fromBufferAttribute(m.geometry.attributes.position, i).applyMatrix4(m.matrixWorld).project(camera);
    x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x); y0 = Math.min(y0, v.y); y1 = Math.max(y1, v.y);
  }
  stage.position.y -= (y0 + y1) / 2 * fitDist * tanH;
  fitDist *= Math.max((y1 - y0) / 2, Math.max(-x0, x1)) / FILL;
  window.__frameNdc = { x0, x1, y0, y1 };
}
fitDist = Math.max(fitDist, 20.7 * 1.2);   // 이전 카메라(≈20.7)보다 20% 멀리
stage.position.y += 0.02 * 2 * fitDist * tanH;  // 세로 정중앙보다 화면 높이의 2% 위로 (메인 링 윗부분이 위에서 약 4.3% 지점)
const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.enabled = false;
function filmCamera(time) {
  const c = cameraAt(time);
  const d = fitDist * c.dolly;
  camera.position.set(Math.sin(c.orbit) * d, Math.sin(c.lift) * d, Math.cos(c.orbit) * d);
  camera.lookAt(0, 0, 0);
}
filmCamera(0);

const post = createPost(renderer, scene, camera, W, H, BG.raw);

// ── 재생
const $ = id => document.getElementById(id);
let t = 0, playing = true, last = performance.now(), freeCam = false, frame = 0, exporting = false;
const scrub = $('scrub'), timeLabel = $('time'), playBtn = $('play');

function renderAt(time, seed = frame) {
  pose(time);
  if (!freeCam) filmCamera(time);
  post.render(seed);
}

function tick(now) {
  if (exporting) return;
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (playing) t = (t + dt) % DURATION;
  if (freeCam) controls.update();
  renderAt(t, frame++);
  scrub.value = String(t / DURATION);
  timeLabel.textContent = `${t.toFixed(2)} / ${DURATION.toFixed(2)}초`;
  requestAnimationFrame(tick);
}

function setPlaying(p) { playing = p; playBtn.textContent = p ? '일시정지' : '재생'; last = performance.now(); }
playBtn.addEventListener('click', () => setPlaying(!playing));
scrub.addEventListener('input', () => { setPlaying(false); t = Math.min(DURATION - 1e-3, +scrub.value * DURATION); });
document.addEventListener('keydown', e => {
  if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;
  if (e.code === 'Space') { e.preventDefault(); setPlaying(!playing); }
  if (e.code === 'ArrowRight') { setPlaying(false); t = Math.min(DURATION - 1e-3, t + 1 / 30); }
  if (e.code === 'ArrowLeft') { setPlaying(false); t = Math.max(0, t - 1 / 30); }
});

$('cam').addEventListener('change', e => {
  freeCam = e.target.value === 'free';
  controls.enabled = freeCam;
  if (freeCam) { controls.target.set(0, 0, 0); controls.update(); }
});
$('motion').addEventListener('change', e => { motionOn = e.target.checked; });

$('png').addEventListener('click', () => {
  renderAt(t);
  canvas.toBlob(b => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(b);
    a.download = `coteve_keyring_material_${t.toFixed(2)}s.png`;
    a.click();
  }, 'image/png');
});

// ── MP4 저장
let abort = null;
const exportBtn = $('exportBtn'), prog = $('progress');
const updateInfo = () => { $('exportInfo').textContent = `${W}×${H} (4:5) · ${$('fps').value}fps · ${DURATION}초 루프 · H.264 MP4`; };
$('fps').addEventListener('change', updateInfo); updateInfo();
exportBtn.addEventListener('click', async () => {
  if (abort) { abort.abort(); return; }
  abort = new AbortController();
  exporting = true;
  freeCam = false; controls.enabled = false; $('cam').value = 'film';
  exportBtn.textContent = '저장 취소';
  prog.hidden = false;
  const bar = prog.querySelector('i'), label = prog.querySelector('span');
  try {
    const blob = await exportMp4({
      canvas, fps: +$('fps').value, duration: DURATION, signal: abort.signal,
      renderAt: (time, i) => renderAt(time, i),
      onProgress: p => { bar.style.width = (p * 100) + '%'; label.textContent = `영상 만드는 중… ${Math.round(p * 100)}%`; },
    });
    const a = document.createElement('a');
    const stamp = new Date().toISOString().slice(0, 19).replace(/[-:T]/g, '');
    a.href = URL.createObjectURL(blob);
    a.download = `coteve_keyring_3d_material_${W}x${H}_${stamp}.mp4`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    label.textContent = `저장 완료 (${(blob.size / 1e6).toFixed(1)}MB) — 다운로드 폴더를 확인하세요`;
  } catch (e) {
    label.textContent = e.name === 'AbortError' ? '저장을 취소했어요' : '저장 실패: ' + e.message;
    console.error(e);
  } finally {
    abort = null; exporting = false;
    exportBtn.textContent = 'MP4로 저장하기';
    last = performance.now();
    requestAnimationFrame(tick);
  }
});

$('info').textContent =
  `튜브 ${tube.lengthCm.toFixed(2)}cm · 로고 참 ${charmLen.toFixed(2)}cm (튜브 +10%) · 비즈 ${beads.length.toFixed(2)}cm · 조명: ${ENV.name}`;

const q = new URLSearchParams(location.search);
if (q.has('t')) { t = +q.get('t'); setPlaying(false); }
requestAnimationFrame(tick);

window.__kr = { beadChain, pose, scene, camera, renderer, post, hang, stage, tube, charm, tooth, beadsPivot, solver, POSE, renderAt, setT: v => { t = v; setPlaying(false); } };
document.body.dataset.ready = '1';
