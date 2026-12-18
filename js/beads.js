// 비즈 참 — Keyring_Beads 01처럼 일렬로 늘어뜨린 줄, Keyring_Beads 03처럼 coteve 글자 코인 비즈 + 파스텔 비즈
// · 오너먼트 중 가장 가늘고(지름 ~0.55cm) 가장 긺(로고 참보다 길게)
// · 글자는 Coteve_Logo.svg 의 글자 모양 그대로 (t의 홈 등)
// · 비즈 하나하나가 관절 (얇은 실에 꿰인 구조) — segments[i] = i번째 비즈, 위 비즈에 매달림
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { lensRefraction, saturatedSides } from './matfx.js';

// 팔레트: #FFFFFF · #AB7EFF · #24D0F2 · #17E528 · #FF80A0
export const BEAD_COLORS = {
  white: '#FFFFFF', purple: '#AB7EFF', cyan: '#24D0F2', green: '#17E528', pink: '#FF80A0',
  letterGreen: '#5EC941',   // 'e' 글자만 (형광빛 줄임) — 초록 비즈는 #17E528 유지
};

// 글자 코인: 바탕색 / 글자색
const LETTERS = [
  { ch: 'c', bg: 'white', fg: 'purple' },
  { ch: 'o', bg: 'white', fg: 'pink' },
  { ch: 't', bg: 'white', fg: 'cyan' },
  { ch: 'e', bg: 'white', fg: 'letterGreen' },
  { ch: 'v', bg: 'white', fg: 'pink' },
  { ch: 'e2', bg: 'purple', fg: 'white' },
];

// 줄 구성 (위 → 아래)
const STRAND = [
  ['round', 'white'], ['glass', 'cyan'], ['barrel', 'pink'],
  ['letters'],
  ['glass', 'green'], ['fluted', 'white'], ['barrel', 'purple'], ['round', 'cyan'],
];

const R = 0.26;          // 둥근 비즈 반지름
const GAP = 0.012;

async function glyphs() {
  const svg = await fetch('Coteve_Logo.svg').then(r => r.text());
  const doc = new DOMParser().parseFromString(svg, 'image/svg+xml');
  const out = {};
  // 글자별 위치(시작 x) → 이름, 범위 [x0, x1, y0, y1]
  const byStart = [
    [139.5, 'o', [94.86, 184.14, 10.68, 99.96]],
    [44.96, 'c', [0, 88.6, 10.68, 99.96]],
    [253.4, 't', [192.78, 253.4, 0, 100]],
    [349.83, 'e', [260.55, 349.83, 10.68, 99.96]],
    [530.42, 'e2', [441.14, 530.42, 10.68, 99.96]],
  ];
  for (const p of doc.querySelectorAll('path')) {
    const d = p.getAttribute('d');
    const x = parseFloat(d.slice(1));
    const hit = byStart.find(([sx]) => Math.abs(sx - x) < 0.01);
    if (hit) out[hit[1]] = { path: new Path2D(d), box: hit[2] };
  }
  const poly = doc.querySelector('polygon');
  const nums = poly.getAttribute('points').trim().split(/[\s,]+/).map(Number);
  let d = `M${nums[0]},${nums[1]}`;
  for (let i = 2; i < nums.length; i += 2) d += `L${nums[i]},${nums[i + 1]}`;
  out.v = { path: new Path2D(d + 'Z'), box: [346.65, 445.41, 13.09, 97.54] };
  return out;
}

// 투명 코인 위에 인쇄된 글자만 (바탕 투명) — 원형 데칼용
function letterDecal(g, fg, frac) {
  const S = 512;
  const cv = document.createElement('canvas'); cv.width = cv.height = S;
  const ctx = cv.getContext('2d');
  const [x0, x1] = g.box;
  const scale = (S * frac) / 100;      // frac = 글자 높이 / 데칼 지름
  ctx.translate(S / 2, S / 2);
  ctx.scale(scale, scale);
  ctx.translate(-(x0 + x1) / 2, -55.32);
  ctx.fillStyle = BEAD_COLORS[fg];
  ctx.fill(g.path);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

// 코인 앞·뒷면 텍스처 (ExtrudeGeometry 앞면 UV = 도형 좌표 → repeat/offset 으로 0..1 에 맞춤)
function letterTexture(g, bg, fg, radius) {
  const S = 512;
  const cv = document.createElement('canvas'); cv.width = cv.height = S;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = bg === 'white' ? OFFWHITE : BEAD_COLORS[bg]; ctx.fillRect(0, 0, S, S);
  const [x0, x1] = g.box;
  const scale = (S * 0.5) / 100;              // 글자 높이(x-height 기준 100단위) ≈ 지름의 절반
  ctx.save();
  ctx.translate(S / 2, S / 2);
  ctx.scale(scale, scale);
  ctx.translate(-(x0 + x1) / 2, -55.32);   // 모든 글자를 같은 기준선(x-height 가운데)에 맞춤
  ctx.fillStyle = BEAD_COLORS[fg];
  ctx.fill(g.path);
  ctx.restore();
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.repeat.set(1 / (2 * radius), 1 / (2 * radius));
  tex.offset.set(0.5, 0.5);
  tex.anisotropy = 8;
  return tex;
}

// 불투명 아크릴/ABS 사출 비즈 (Keyring_Beads 03): 속까지 색이 찬 플라스틱 + 매끈한 광택 겉면
// 발광 없이 빛·그림자로만 형태가 보이게 (그림자 쪽은 색이 진해지고, 가장자리는 반사로 밝아짐)
const OFFWHITE = '#f3f2f6';   // 순백 대신 실제 흰 플라스틱 톤 (하얗게 날아가지 않게)
function glossy(color) {
  return saturatedSides(new THREE.MeshPhysicalMaterial({
    color: color.toUpperCase() === '#FFFFFF' ? OFFWHITE : color,
    roughness: 0.24, clearcoat: 0.85, clearcoatRoughness: 0.1, specularIntensity: 0.55, ior: 1.5,
    sheen: 0.05, sheenRoughness: 0.4, sheenColor: '#ffffff',   // 옆면이 하얗게 바래지 않게 (Keyring_Ref 02)
  }), { f90: 0.25 });
}
function glass(color) {
  return lensRefraction(new THREE.MeshPhysicalMaterial({
    color, roughness: 0.04, transmission: 1, thickness: 0.45, ior: 1.5,
    attenuationColor: color, attenuationDistance: 0.8, clearcoat: 1, clearcoatRoughness: 0.02,
    iridescence: 0.35, iridescenceIOR: 1.3,
  }));
}

// 투명 아크릴 비즈 (하얀 비즈 대신) — 맑게 비치고 안의 낚싯줄이 보임, 가장자리 반사로 형태가 살아남
function clear() {
  return lensRefraction(new THREE.MeshPhysicalMaterial({
    color: '#f8f5ff', roughness: 0.1, transmission: 1, thickness: 0.55, ior: 1.49,   // keyring_material_ref: 살짝 우윳빛 라벤더
    attenuationColor: '#e2d8fb', attenuationDistance: 1.1,
    clearcoat: 1, clearcoatRoughness: 0.03, specularIntensity: 1, envMapIntensity: 1.25,
    iridescence: 0.2, iridescenceIOR: 1.3,
  }));
}
const isWhite = c => c === 'white';

function flutedGeometry(r) {
  const g = new THREE.SphereGeometry(r, 96, 48);
  const p = g.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const a = Math.atan2(v.z, v.x);
    const k = 1 - 0.07 * Math.pow(Math.abs(Math.cos(a * 7)), 0.6) * (1 - Math.pow(v.y / r, 2));
    v.x *= k; v.z *= k;
    p.setXYZ(i, v.x, v.y * 0.92, v.z);
  }
  g.computeVertexNormals();
  return g;
}

function barrelGeometry(r, h) {
  const e = 0.07;
  const prof = [[0.045, -h / 2], [r - e, -h / 2]];
  for (let i = 0; i <= 8; i++) { const a = -Math.PI / 2 + (i / 8) * Math.PI / 2; prof.push([r - e + e * Math.cos(a), -h / 2 + e + e * Math.sin(a)]); }
  for (let i = 0; i <= 8; i++) { const a = (i / 8) * Math.PI / 2; prof.push([r - e + e * Math.cos(a), h / 2 - e + e * Math.sin(a)]); }
  prof.push([0.045, h / 2]);
  return new THREE.LatheGeometry(prof.map(([x, y]) => new THREE.Vector2(x, y)), 64);
}

function coinGeometry(radius, thick) {
  const s = new THREE.Shape(); s.absarc(0, 0, radius, 0, Math.PI * 2);
  const bv = 0.06;
  const g = new THREE.ExtrudeGeometry(s, {
    depth: thick - bv * 2, curveSegments: 64, bevelEnabled: true,
    bevelThickness: bv, bevelSize: bv, bevelOffset: -bv, bevelSegments: 6,
  });
  g.translate(0, 0, -(thick - bv * 2) / 2);
  g.computeVertexNormals();
  return g;
}

// 반환: { group (원점 = 연결 링에 걸리는 접점), segments: [Group...], length }
export async function buildBeads(mats) {
  const G = await glyphs();
  const root = new THREE.Group();
  const shadow = m => { m.castShadow = true; m.receiveShadow = true; return m; };

  // 맨 위: 하얀 끈 고리 + 은색 매듭 캡
  const cord = new THREE.MeshStandardMaterial({ color: '#f4f2f8', roughness: 0.7 });
  const loop = shadow(new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.022, 12, 40), cord));
  loop.position.y = -(0.11 - 0.022);   // 정면(xy) 고리 — 세로(zy) 연결 링과 서로 꿰어짐
  root.add(loop);
  const cap = shadow(new THREE.Mesh(barrelGeometry(0.075, 0.12), mats.chrome));
  cap.position.y = -0.24;
  root.add(cap);

  // 관절: 비즈 하나하나가 실에 꿰인 마디 — 각 비즈 윗면(실이 나오는 곳)이 관절, 아래 비즈는 위 비즈에 매달림
  const segments = [], lengths = [];
  let parent = root, y = -0.3, segTop = 0;
  const place = (mesh, h) => {
    const seg = new THREE.Group();
    seg.position.y = y - segTop;   // 부모 마디의 관절 기준
    parent.add(seg);
    if (segments.length) lengths.push(segTop - y);
    segments.push(seg);
    parent = seg; segTop = y;
    mesh.position.y = -h / 2;
    seg.add(shadow(mesh));
    y -= h + GAP;
  };

  // 낚싯줄(투명 나일론 실) — 각 마디의 관절에서 다음 관절까지, 투명 비즈 안으로 살짝 비쳐 보임
  const lineMat = new THREE.MeshPhysicalMaterial({
    color: '#c3cbd9', roughness: 0.18, clearcoat: 1, clearcoatRoughness: 0.1,   // 불투명이어야 투명 비즈 안으로 비쳐 보임
  });
  const lineGeo = new THREE.CylinderGeometry(0.023, 0.023, 1, 12, 1, true).translate(0, -0.5, 0);
  const thread = (parentObj, len, y0 = 0) => {
    const m = new THREE.Mesh(lineGeo, lineMat);
    m.scale.y = len; m.position.y = y0; m.userData.noCollide = true;
    parentObj.add(m);
  };
  thread(root, 0.3 - 0.18, -0.18);   // 매듭 캡 → 첫 비즈

  const coinR = 0.28, coinT = 0.2, decalR = coinR - 0.065;
  const coinGeo = coinGeometry(coinR, coinT);
  for (const item of STRAND) {
    const [kind, color] = item;
    if (kind === 'round') place(new THREE.Mesh(new THREE.SphereGeometry(R, 48, 32), isWhite(color) ? clear() : glossy(BEAD_COLORS[color])), R * 2);
    else if (kind === 'glass') place(new THREE.Mesh(new THREE.SphereGeometry(R * 0.96, 48, 32), glass(BEAD_COLORS[color])), R * 1.92);
    else if (kind === 'fluted') place(new THREE.Mesh(flutedGeometry(R), isWhite(color) ? clear() : glass(BEAD_COLORS[color])), R * 1.84);
    else if (kind === 'barrel') place(new THREE.Mesh(barrelGeometry(R * 0.92, 0.42), glossy(BEAD_COLORS[color])), 0.42);
    else if (kind === 'letters') {
      LETTERS.forEach(L => {
        if (isWhite(L.bg)) {
          // 투명 코인 + 앞면에 인쇄된 글자 — 안의 낚싯줄이 비쳐 보이고, 뒤에서 보면 글자가 좌우 뒤집혀 비쳐 보임
          const coinMat = clear();
          coinMat.depthWrite = false;   // 코인이 깊이를 막지 않게 → 뒤에서 볼 때 반대편(앞면)의 글자가 코인 너머로 보임
          const coin = new THREE.Mesh(coinGeo, coinMat);
          const map = letterDecal(G[L.ch], L.fg, coinR / decalR / 2);
          // 앞에서: 또렷한 인쇄 / 뒤에서: 아크릴 너머로 살짝 흐리게 (투명 패스라 굴절 화면에 다시 잡혀 겹쳐 보이지 않음)
          const inkFront = new THREE.MeshPhysicalMaterial({ color: '#ffffff', map, alphaTest: 0.5, transparent: true, side: THREE.FrontSide, roughness: 0.3, clearcoat: 0.6 });
          const inkBack = new THREE.MeshPhysicalMaterial({ color: '#f1edf8', map, alphaTest: 0.5, transparent: true, opacity: 0.82, side: THREE.BackSide, roughness: 0.5 });
          // 데칼은 코인 앞면 안쪽 원 (사각 평면이면 깊이 마스크에 네모 테두리가 남음)
          const decalGeo = new THREE.CircleGeometry(decalR, 48);
          for (const m of [inkFront, inkBack]) {
            const decal = new THREE.Mesh(decalGeo, m);
            decal.position.z = coinT / 2 + 0.003;
            decal.userData.noCollide = true;
            decal.renderOrder = 1;
            coin.add(decal);
          }
          place(coin, coinR * 2);
          return;
        }
        const tex = letterTexture(G[L.ch], L.bg, L.fg, coinR);
        const face = new THREE.MeshPhysicalMaterial({
          color: '#ffffff', map: tex, roughness: 0.24, clearcoat: 0.85, clearcoatRoughness: 0.1, specularIntensity: 0.55,
          sheen: 0.15, sheenRoughness: 0.4, sheenColor: '#ffffff',
        });
        const side = glossy(BEAD_COLORS[L.bg]);
        place(new THREE.Mesh(coinGeo, [face, side]), coinR * 2);
      });
    }
  }
  // 맨 아래 은색 마무리 캡
  const end = new THREE.Mesh(barrelGeometry(0.07, 0.1), mats.chrome);
  place(end, 0.1);
  lengths.push(0.1 + GAP);
  // 마디마다 다음 관절까지 실을 이어, 비즈 사이 틈과 투명 비즈 속에서 보이게
  segments.forEach((sg, i) => thread(sg, i < segments.length - 1 ? lengths[i] : 0.06));
  // 맨 위 관절까지 실 길이 (끈 고리·캡 아래)
  const top = 0.3;

  return { group: root, segments, lengths, top, length: -y };
}
