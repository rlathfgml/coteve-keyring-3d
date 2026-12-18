// 튜브 — #AB7EFF 매끈한 사출 플라스틱 (형태: Keyring_Ref 05 / 재질: Keyring_Ref 06·07)
// 형태: 납작한 고리 탭 → 짧은 노즐 → 키 큰 원통 뚜껑 → 어깨 이음선 → 둥근 몸통이 아래로 납작해짐 → 살짝 넓은 주름 실링
// 몸통 둘레 길이는 끝까지 같게 유지(실제 짜는 튜브처럼) → 인쇄가 자연스럽게 휘어짐
// 인쇄: Coteve_Logo_Signature.svg (로고 + 하단 문구 모두 흰색), 세로로 눕혀 위→아래로 읽힘
import * as THREE from 'three';
import { softboxGloss, saturatedSides } from './matfx.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { fbm } from './textures.js';

export const TUBE = {
  color: '#AB7EFF',
  R: 0.5,           // 몸통 위쪽 반지름 (cm)
  bodyLen: 3.6,     // 몸통 길이
  aMin: 0.04,       // 맨 아래 납작해진 두께의 절반
  capR: 0.43,       // 뚜껑 반지름
  capH: 0.8,        // 뚜껑 높이
  sealH: 0.48,      // 아래 주름 실링 높이
  logoH: 0.40,      // 로고 글자 높이(c·o 기준) (cm)
  logoTop: 0.3,     // 몸통 위에서 로고 시작까지 (cm)
};

function stadium(t, a, sh) {
  const P = 4 * sh + 2 * Math.PI * a;
  t = ((t % P) + P) % P;
  if (t < sh) return [t, a];
  t -= sh;
  const arc = Math.PI * a;
  if (t < arc) { const f = Math.PI / 2 - t / a; return [sh + a * Math.cos(f), a * Math.sin(f)]; }
  t -= arc;
  if (t < 2 * sh) return [sh - t, -a];
  t -= 2 * sh;
  if (t < arc) { const f = -Math.PI / 2 - t / a; return [-sh + a * Math.cos(f), a * Math.sin(f)]; }
  t -= arc;
  return [-sh + t, a];
}

function bodyGeometry() {
  const { R, bodyLen: L, aMin } = TUBE;
  const P = 2 * Math.PI * R;
  const NV = 110, NU = 160;
  const pos = [], uv = [], idx = [];
  for (let i = 0; i <= NV; i++) {
    const v = i / NV;
    // 위쪽 0.15는 거의 둥글게 유지 → 그 아래로 점점 납작
    const f = Math.pow(Math.max(0, (v - 0.06) / 0.94), 1.15);
    const a = R * (1 - f) + aMin * f;
    const sh = (P - 2 * Math.PI * a) / 4;
    for (let j = 0; j <= NU; j++) {
      const u = j / NU;
      const [x, z] = stadium((u - 0.5) * P, a, sh);
      pos.push(x, -v * L, z);
      uv.push(u, 1 - v);
    }
  }
  const row = NU + 1;
  for (let i = 0; i < NV; i++) for (let j = 0; j < NU; j++) {
    const a = i * row + j, b = a + 1, c = a + row, d = c + 1;
    idx.push(a, c, b, b, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

async function loadWhiteLogo(logoOnly = false) {
  let svg = await fetch('Coteve_Logo_Signature.svg').then(r => r.text());
  // 로고(cls-1)와 클래스 없는 하단 문구 모두 흰색 (logoOnly: 하단 문구는 빼고 coteve 로고만)
  svg = svg.replace(/fill:\s*#333/g, 'fill: #fff').replace('<svg ', `<svg fill="${logoOnly ? 'none' : '#ffffff'}" width="2724" height="725" `);
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  const img = new Image();
  img.src = url;
  await img.decode();
  return { img, vbW: 544.8, vbH: 144.92 };
}

// 색 · 거칠기 · 요철 맵을 같은 좌표로 함께 그림
async function bodyMaps(renderer) {
  const { R, bodyLen: L, logoH, logoTop } = TUBE;
  const P = 2 * Math.PI * R;
  const W = 2048, H = 4096;
  const mk = () => { const c = document.createElement('canvas'); c.width = W; c.height = H; return c; };
  const colorCv = mk(), roughCv = mk(), bumpCv = mk();
  const { img, vbW, vbH } = await loadWhiteLogo();
  const logoOnly = (await loadWhiteLogo(true)).img;
  const unit = logoH / 100;
  const wCm = vbW * unit, hCm = vbH * unit;
  const placeLogo = (ctx, im = img) => {
    ctx.save();
    ctx.setTransform(W / P, 0, 0, H / L, W / 2, 0);
    ctx.translate(0, logoTop);
    ctx.rotate(Math.PI / 2);
    ctx.drawImage(im, 0, -hCm / 2, wCm, hCm);
    ctx.restore();
  };

  // 색
  let ctx = colorCv.getContext('2d');
  ctx.fillStyle = TUBE.color; ctx.fillRect(0, 0, W, H);
  placeLogo(ctx);

  // 거칠기: 사출 플라스틱은 고르게 매끈(0.28, 아주 큰 얼룩만 ±0.015), 흰 인쇄는 살짝 무광 (G 채널 사용)
  ctx = roughCv.getContext('2d');
  const n = fbm(256, { seed: 21, base: 4, octaves: 4 });
  const small = document.createElement('canvas'); small.width = small.height = 256;
  const sctx = small.getContext('2d'); const id = sctx.createImageData(256, 256);
  for (let i = 0; i < n.length; i++) {
    const v = Math.round((0.34 + (n[i] - 0.5) * 0.05) * 255);   // PE 튜브: 세미 글로시 + 아주 옅은 얼룩
    id.data[i * 4] = id.data[i * 4 + 1] = id.data[i * 4 + 2] = v; id.data[i * 4 + 3] = 255;
  }
  sctx.putImageData(id, 0, 0);
  ctx.drawImage(small, 0, 0, W, H);
  // 잉크 부분은 살짝 무광
  const inkMask = mk(); const ictx = inkMask.getContext('2d');
  placeLogo(ictx);
  ictx.globalCompositeOperation = 'source-in';
  ictx.fillStyle = 'rgb(120,120,120)'; ictx.fillRect(0, 0, W, H);
  ctx.drawImage(inkMask, 0, 0);

  // 요철: 잉크가 아주 살짝 도드라짐
  ctx = bumpCv.getContext('2d');
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
  ctx.filter = 'blur(2px)';
  const inkB = mk(); const bctx = inkB.getContext('2d');
  placeLogo(bctx);
  bctx.globalCompositeOperation = 'source-in';
  bctx.fillStyle = 'rgb(45,45,45)'; bctx.fillRect(0, 0, W, H);
  ctx.drawImage(inkB, 0, 0);
  ctx.filter = 'none';

  const T = (cv, srgb) => {
    const t = new THREE.CanvasTexture(cv);
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = renderer.capabilities.getMaxAnisotropy();
    return t;
  };
  // ── 에폭시 돔 코팅 (coteve 로고에만): 투명 레진이 글자 위에 볼록하게 올라간 층
  //    높이 = 로고 마스크를 블러해 글자 안쪽으로만 남김 → 가장자리는 둥글게 내려오고 안쪽은 평평하게 부풂
  const maskCv = mk(); const mctx = maskCv.getContext('2d');
  mctx.fillStyle = '#000'; mctx.fillRect(0, 0, W, H);
  placeLogo(mctx, logoOnly);
  const heightCv = mk(); const hctx = heightCv.getContext('2d');
  hctx.fillStyle = '#000'; hctx.fillRect(0, 0, W, H);
  hctx.filter = 'blur(11px)';   // 둥근 가장자리 폭 (~0.2mm)
  hctx.drawImage(maskCv, 0, 0); hctx.filter = 'none';
  hctx.globalCompositeOperation = 'destination-in'; hctx.drawImage(maskCv, 0, 0);   // 글자 밖으로 번진 부분 제거 (안쪽만 돔)
  hctx.globalCompositeOperation = 'source-over';
  // 로고 영역만 계산 (속도)
  const bx0 = Math.floor(W / 2 - (hCm / 2) * (W / P)) - 16, bx1 = Math.ceil(W / 2 + (hCm / 2) * (W / P)) + 16;
  const by0 = Math.max(0, Math.floor(logoTop * (H / L)) - 16), by1 = Math.min(H, Math.ceil((logoTop + wCm) * (H / L)) + 16);
  const bw = bx1 - bx0, bh = by1 - by0;
  const hd = hctx.getImageData(bx0, by0, bw, bh).data;
  const md = mctx.getImageData(bx0, by0, bw, bh).data;
  const DOME = 0.025;                                  // 레진 두께 (cm)
  const du = P / W, dv = L / H;                         // 픽셀당 cm
  // 블러값은 글자 경계에서 0.5 → 안쪽 깊이 1. 0.5~0.85 구간을 0~1로 펴서
  // 경계에서 높이 0으로 시작해 둥글게 솟고 안쪽은 평평하게 (표면장력으로 부푼 레진)
  const prof = v => { const x = Math.min(1, Math.max(0, (v / 255 - 0.5) / 0.35)); return Math.sin(x * Math.PI / 2); };
  const hAt = (x, y) => prof(hd[(Math.min(bh - 1, Math.max(0, y)) * bw + Math.min(bw - 1, Math.max(0, x))) * 4]) * DOME;
  // 클리어코트 노멀 (탄젠트 공간: x = +u, y = +v(캔버스 위쪽))
  const nCv = mk(); const nctx = nCv.getContext('2d');
  nctx.fillStyle = 'rgb(128,128,255)'; nctx.fillRect(0, 0, W, H);
  const nImg = nctx.createImageData(bw, bh);
  // 클리어코트 세기(R)·거칠기(G): 로고 밖은 PE 세미글로시(넓고 흐린 반사), 로고 위는 에폭시(1.0 / 0.03 — 작고 또렷)
  const cCv = mk(); const cctx = cCv.getContext('2d');
  cctx.fillStyle = `rgb(${Math.round(BODY_CC * 255)},${Math.round(BODY_CCR * 255)},0)`; cctx.fillRect(0, 0, W, H);
  const cImg = cctx.createImageData(bw, bh);
  for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) {
    const i = (y * bw + x) * 4;
    const gx = (hAt(x + 1, y) - hAt(x - 1, y)) / (2 * du);
    const gy = (hAt(x, y + 1) - hAt(x, y - 1)) / (2 * dv);
    let nx = -gx, ny = gy, nz = 1;
    const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l;
    nImg.data[i] = Math.round((nx * 0.5 + 0.5) * 255);
    nImg.data[i + 1] = Math.round((ny * 0.5 + 0.5) * 255);
    nImg.data[i + 2] = Math.round((nz * 0.5 + 0.5) * 255);
    nImg.data[i + 3] = 255;
    const m = md[i] / 255;
    cImg.data[i] = Math.round((BODY_CC + (1 - BODY_CC) * m) * 255);
    cImg.data[i + 1] = Math.round((BODY_CCR + (0.03 - BODY_CCR) * m) * 255);
    cImg.data[i + 2] = 0; cImg.data[i + 3] = 255;
  }
  nctx.putImageData(nImg, bx0, by0);
  cctx.putImageData(cImg, bx0, by0);
  // 레진 아래 흰 잉크: 순백보다 아주 살짝 낮춰 레진 반사가 보이게 + 돔 가장자리는 레진 두께로 살짝 어둡게(굴절)
  {
    const cx = colorCv.getContext('2d');
    const cd = cx.getImageData(bx0, by0, bw, bh);
    for (let i = 0; i < cd.data.length; i += 4) {
      const m = md[i] / 255; if (m <= 0) continue;
      const edge = 1 - prof(hd[i]);                               // 가장자리 1 → 안쪽 0
      const k = 1 - m * (0.03 + 0.12 * Math.pow(Math.max(0, edge), 2));
      cd.data[i] *= k; cd.data[i + 1] *= k; cd.data[i + 2] *= k;
    }
    cx.putImageData(cd, bx0, by0);
  }
  // 레진 아래 잉크도 살짝 볼록하게 보이도록 기본 요철에 돔 높이를 더함
  ctx = bumpCv.getContext('2d');
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = 0.5; ctx.drawImage(heightCv, 0, 0);
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';

  return {
    map: T(colorCv, true), roughnessMap: T(roughCv), bumpMap: T(bumpCv),
    clearcoatNormalMap: T(nCv), clearcoatMap: T(cCv), clearcoatRoughnessMap: T(cCv),
  };
}

// 반환: 고리 탭 구멍의 위쪽 안쪽 접점이 원점, 아래로 매달린 튜브
// PE 몸통 광택층: 세기·거칠기 (원본 0.49 / 0.2 → 더 넓고 경계가 흐린 반사)
const BODY_CC = 0.6, BODY_CCR = 0.42;

// 납작해지는 몸통 아래쪽 (keyring_material_ref 01·02): 실물처럼 앞뒷면이 살짝 볼록한 베개 모양으로 빛을 받게
// 모양(위치)은 그대로 두고 법선만 가로 위치에 따라 기울임 → 왼쪽은 소프트박스를 받아 밝고, 오른쪽 끝으로 갈수록 진해지는 그라데이션
function pillowNormals(geo, bend) {
  const p = geo.attributes.position, n = geo.attributes.normal;
  const key = y => Math.round(y * 200);
  const hw = new Map();
  for (let i = 0; i < p.count; i++) { const k = key(p.getY(i)); hw.set(k, Math.max(hw.get(k) || 0, Math.abs(p.getX(i)))); }
  for (let i = 0; i < p.count; i++) {
    const w = hw.get(key(p.getY(i))) || 1;
    const nz = n.getZ(i), flat = nz * nz;               // 앞뒤 면일수록 많이
    const nx = n.getX(i) + bend * (p.getX(i) / w) * flat;
    const l = Math.hypot(nx, n.getY(i), nz);
    n.setXYZ(i, nx / l, n.getY(i) / l, nz / l);
  }
  n.needsUpdate = true;
  return geo;
}

export async function buildTube(renderer) {
  const { R, bodyLen: L, aMin, capR, capH, sealH } = TUBE;
  const P = 2 * Math.PI * R;
  // 재질 (Keyring_Ref 06·07): 표면 결 없는 매끈한 사출 플라스틱, 넓고 부드러운 하이라이트,
  // 빛이 살짝 스며들어 그림자 쪽도 회색이 아니라 진한 보라로 남음(서브서피스 느낌 → 같은 색을 약하게 발광)
  // PE(폴리에틸렌) 튜브 (Keyring_Ref 05·06·07): 사틴 무광, 넓고 흐린 하이라이트, 가장자리 살짝 부드러운 광택(sheen)
  // 캡·어깨는 PP 사출이라 몸통보다 조금 더 매끈하게 반사
  // 빛이 맺히는 곳엔 은은한 하이라이트가 들어가는 세미 글로시 (고무처럼 죽지 않게 얇은 광택층)
  const common = {
    roughness: 0.34, metalness: 0, specularIntensity: 1.05, specularColor: '#ffffff', ior: 1.51,   // 하이라이트 40% 강화 (0.75 → 1.05)
    clearcoat: 0.49, clearcoatRoughness: 0.2,                                                     // (0.35 → 0.49)
    sheen: 0.12, sheenRoughness: 0.5, sheenColor: '#e9dcff',
    emissiveIntensity: 0.05, envMapIntensity: 1.0,
  };
  const plain = new THREE.MeshPhysicalMaterial({ ...common, color: TUBE.color, emissive: TUBE.color, clearcoat: BODY_CC, clearcoatRoughness: BODY_CCR });
  const capMat = new THREE.MeshPhysicalMaterial({ ...common, color: TUBE.color, emissive: TUBE.color, roughness: 0.13, specularIntensity: 1.3, clearcoat: 1, clearcoatRoughness: 0.06 });   // keyring_material_ref: 캡은 PP 사출 유광 — 작고 또렷한 하이라이트   // 캡도 40% 강화 (0.5 → 0.7)
  const maps = await bodyMaps(renderer);
  const printed = new THREE.MeshPhysicalMaterial({
    ...common, color: '#ffffff', map: maps.map, emissive: '#ffffff', emissiveMap: maps.map,
    roughness: 1, roughnessMap: maps.roughnessMap, bumpMap: maps.bumpMap, bumpScale: 0.35,
    // 에폭시 코팅: 로고 위에만 투명 레진층 (맵이 로고 밖은 기존 광택층 값으로 유지)
    clearcoat: 1, clearcoatMap: maps.clearcoatMap, clearcoatRoughness: 1, clearcoatRoughnessMap: maps.clearcoatRoughnessMap,
    clearcoatNormalMap: maps.clearcoatNormalMap, clearcoatNormalScale: new THREE.Vector2(1, 1),
  });
  // 세미글로시 PE (keyring_material_ref): 넓고 흐린 반사가 몸통 곡면을 따라 더 잘 보이게 (임계 낮춤)
  softboxGloss(printed, { baseT: 0.6, base: 4.5 }); softboxGloss(plain, { baseT: 0.6, base: 4.5 }); softboxGloss(capMat, { baseT: 0.7, base: 3, coatT: 0.5, coat: 4 });
  // 옆벽이 진한 보라로 (Keyring_Ref 02): 스침각 회색 반사·흰 sheen을 줄여 같은 색의 더 진한 톤으로
  for (const m of [printed, plain, capMat]) { saturatedSides(m, { f90: 0.25 }); m.sheen *= 0.3; }

  const g = new THREE.Group();
  const add = (geo, mat, y = 0) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.y = y; m.castShadow = true; m.receiveShadow = true;
    g.add(m); return m;
  };

  // 납작한 고리 탭 (측면 판, 구멍 축 = x) — 클래스프 링이 이 구멍을 지나감
  const holeR = 0.065, tabW = 0.26, tabH = 0.36, tabT = 0.075;
  const holeCy = -(holeR);
  const tabShape = new THREE.Shape();
  {
    const r = tabW / 2, top = holeCy + 0.0, bot = holeCy - tabH + r;
    tabShape.absarc(0, top, r, 0, Math.PI, false);
    tabShape.lineTo(-r * 0.75, bot - r);
    tabShape.lineTo(r * 0.75, bot - r);
    tabShape.lineTo(r, top);
    const hole = new THREE.Path(); hole.absarc(0, holeCy, holeR, 0, Math.PI * 2, true);
    tabShape.holes.push(hole);
  }
  const tabGeo = new THREE.ExtrudeGeometry(tabShape, {
    depth: tabT - 0.03, bevelEnabled: true, bevelThickness: 0.015, bevelSize: 0.015, bevelOffset: -0.015, bevelSegments: 3, curveSegments: 32,
  });
  tabGeo.translate(0, 0, -(tabT - 0.03) / 2);
  // 판은 정면(xy) — 세로(zy)로 선 연결 링이 구멍을 관통해 걸림
  add(tabGeo, plain);
  const tabBottom = holeCy - tabH + 0.02;

  // 노즐 + 뚜껑 + 어깨 (회전체)
  const nozzleH = 0.12;
  const capTop = tabBottom - nozzleH;
  const prof = [
    [0, capH + nozzleH + 0.02], [0.09, capH + nozzleH + 0.02], [0.11, capH + nozzleH], [0.13, capH + 0.02],
    [0.2, capH], [0.33, capH - 0.012], [0.39, capH - 0.04], [0.42, capH - 0.085], [capR, capH - 0.14],
    [capR, 0.07], [capR - 0.004, 0.04], [capR - 0.02, 0.025],      // 뚜껑 아래 이음선 홈
    [capR - 0.02, 0.012], [0.45, 0.01], [0.48, 0.005], [R * 0.998, 0.0005], [R, 0],
  ].map(([x, y]) => new THREE.Vector2(x, y)).reverse();
  const bodyTop = capTop - capH;
  add(new THREE.LatheGeometry(prof, 128), capMat, bodyTop);

  // 몸통 (로고 인쇄)
  add(pillowNormals(bodyGeometry(), 0.45), printed, bodyTop).name = 'tubeBody';

  // 아래 실링: 몸통 끝보다 살짝 넓고, 아래쪽 3/4에 가는 세로 주름
  const bodyBottom = bodyTop - L;
  const bottomW = (P - 2 * Math.PI * aMin) / 2 + 2 * aMin;
  const sealW = bottomW * 1.05;
  const sealT = aMin * 2 + 0.01;
  add(new RoundedBoxGeometry(sealW, sealH, sealT, 4, 0.035), plain, bodyBottom - sealH / 2 + 0.03);
  // 몸통→실링 이어지는 얇은 띠
  add(new RoundedBoxGeometry(bottomW, 0.08, sealT + 0.015, 3, 0.03), plain, bodyBottom + 0.01);
  const ribs = [];
  const nR = 46, ribH = sealH * 0.66;
  for (let k = 0; k < nR; k++) {
    const r = new THREE.CylinderGeometry(0.009, 0.009, ribH, 6);
    const x = -sealW / 2 + 0.06 + (k / (nR - 1)) * (sealW - 0.12);
    for (const z of [sealT / 2, -sealT / 2]) {
      const c = r.clone(); c.translate(x, 0, z); ribs.push(c);
    }
  }
  add(mergeGeometries(ribs), plain, bodyBottom + 0.03 - sealH + ribH / 2 + 0.04);

  const lengthCm = capTop - (bodyBottom + 0.03 - sealH); // 뚜껑 위 ~ 실링 끝
  return { group: g, lengthCm, bottomY: bodyBottom - sealH };
}
