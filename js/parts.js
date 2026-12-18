// 금속 부품(링·클래스프·스위블)과 치아 플로스 케이스
// 모든 부품: 위쪽 매달리는 접점이 원점, 아래로 매달림. 단위 cm.
import * as THREE from 'three';

const shadowed = m => { m.castShadow = true; m.receiveShadow = true; return m; };

// ── 공통: 둥근 사각형 고리 곡선 (plane: 'xy' 정면 / 'zy' 측면)
function roundedRectCurve(w, h, r, plane = 'xy', n = 160) {
  r = Math.min(r, w / 2, h / 2);
  const hw = w / 2 - r, hh = h / 2 - r;
  const per = 4 * hw + 4 * hh + 2 * Math.PI * r;
  const pts = [];
  for (let i = 0; i < n; i++) {
    let t = (i / n) * per, x, y;
    const seg = [2 * hw, Math.PI * r / 2, 2 * hh, Math.PI * r / 2, 2 * hw, Math.PI * r / 2, 2 * hh, Math.PI * r / 2];
    let k = 0;
    while (t > seg[k]) { t -= seg[k]; k++; }
    switch (k) {
      case 0: [x, y] = [-hw + t, h / 2]; break;
      case 1: [x, y] = [hw + r * Math.cos(Math.PI / 2 - t / r), hh + r * Math.sin(Math.PI / 2 - t / r)]; break;
      case 2: [x, y] = [w / 2, hh - t]; break;
      case 3: [x, y] = [hw + r * Math.cos(-t / r), -hh + r * Math.sin(-t / r)]; break;
      case 4: [x, y] = [hw - t, -h / 2]; break;
      case 5: [x, y] = [-hw + r * Math.cos(-Math.PI / 2 - t / r), -hh + r * Math.sin(-Math.PI / 2 - t / r)]; break;
      case 6: [x, y] = [-w / 2, -hh + t]; break;
      default: [x, y] = [-hw + r * Math.cos(Math.PI - t / r), hh + r * Math.sin(Math.PI - t / r)];
    }
    pts.push(plane === 'xy' ? new THREE.Vector3(x, y, 0) : new THREE.Vector3(0, y, x));
  }
  return new THREE.CatmullRomCurve3(pts, true, 'centripetal');
}

const ringGeo = (R, r) => new THREE.TorusGeometry(R, r, 20, 96);

// 작은 연결 링 (측면 plane = 'zy' 가 기본: 부모 고리와 직각)
export function jumpRing(mat, { R = 0.16, r = 0.032, plane = 'zy' } = {}) {
  const g = new THREE.Group();
  const m = shadowed(new THREE.Mesh(ringGeo(R, r), mat));
  if (plane === 'zy') m.rotation.y = Math.PI / 2;
  m.position.y = -(R - r);
  g.add(m);
  // 접점 정보: 아래쪽 안쪽 접점
  g.userData = { R, r, bottom: -(R - r) - (R - r) };
  return g;
}

// 큰 스플릿 링 (두 바퀴 감긴 납작한 링) — 원점은 링 중심
export function splitRing(mat, { R = 1.45, r = 0.085 } = {}) {
  const turns = 1.88, n = 400;
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const a = -Math.PI / 2 + 0.6 + (i / n) * turns * Math.PI * 2;
    const z = -r + (i / n) * 2 * r * 1.02;
    pts.push(new THREE.Vector3(R * Math.cos(a), R * Math.sin(a), z));
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  const geo = new THREE.TubeGeometry(curve, 900, r, 18, false);
  geo.scale(1, 1, 0.8);  // 살짝 납작한 선재
  const g = new THREE.Group();
  g.add(shadowed(new THREE.Mesh(geo, mat)));
  // 끝 마구리
  for (const t of [0, 1]) {
    const cap = shadowed(new THREE.Mesh(new THREE.SphereGeometry(r, 16, 12), mat));
    cap.position.copy(curve.getPoint(t)); cap.scale.z = 0.8;
    g.add(cap);
  }
  g.userData = { R, r };
  return g;
}

// 원형 클래스프 링 (레버 없음) — 원점은 위쪽 눈고리 안쪽 접점
export function ringClasp(mat, { ringR = 0.43, ringW = 0.052 } = {}) {
  const g = new THREE.Group();
  const eyeR = 0.11, eyeW = 0.036;
  const eye = shadowed(new THREE.Mesh(ringGeo(eyeR, eyeW), mat));
  eye.position.y = -(eyeR - eyeW);
  g.add(eye);
  const cy = eye.position.y - eyeR - ringR + 0.03;
  const ring = shadowed(new THREE.Mesh(ringGeo(ringR, ringW), mat));
  ring.position.y = cy;
  g.add(ring);
  // 눈고리와 링을 잇는 목
  const neck = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.075, 0.12, 24), mat));
  neck.position.y = cy + ringR + 0.01;
  g.add(neck);
  g.userData = { ringCenterY: cy, ringR, ringW };
  return g;
}

// 회전 고리가 달린 스냅 훅 — 원점은 위쪽 D고리 안쪽 접점, 아래 끝 접점을 반환
export function swivelHook(mat) {
  const g = new THREE.Group();
  const add = (geo, y = 0) => { const m = shadowed(new THREE.Mesh(geo, mat)); m.position.y = y; g.add(m); return m; };
  const eW = 0.036;
  const eye = add(new THREE.TubeGeometry(roundedRectCurve(0.34, 0.42, 0.13, 'zy'), 160, eW, 14, true), -(0.21 - eW));
  const eyeBottom = eye.position.y - 0.21 - eW;
  add(new THREE.CylinderGeometry(0.045, 0.05, 0.1, 24), eyeBottom - 0.04);
  add(new THREE.CylinderGeometry(0.095, 0.095, 0.1, 32), eyeBottom - 0.13);
  add(new THREE.CylinderGeometry(0.115, 0.115, 0.03, 32), eyeBottom - 0.195);
  add(new THREE.CylinderGeometry(0.07, 0.07, 0.07, 24), eyeBottom - 0.24);
  const hookTop = eyeBottom - 0.27;
  const hW = 0.046, hookH = 1.02;
  add(new THREE.TubeGeometry(roundedRectCurve(0.46, hookH, 0.2, 'xy'), 200, hW, 14, true), hookTop - hookH / 2 + hW);
  // 스프링 게이트 (왼쪽 안쪽 판)
  const gate = add(new THREE.BoxGeometry(0.03, hookH * 0.62, 0.075), hookTop - hookH * 0.48);
  gate.position.x = -0.155; gate.rotation.z = -0.06;
  const bottom = hookTop - hookH + hW;  // 아래 안쪽 접점
  g.userData = { bottom, wire: hW };
  return g;
}

// ── 치아 플로스 케이스 (투명) — 원점은 위쪽 탭 구멍 안쪽 접점
function toothShape(s = 1) {
  const p = new THREE.Shape();
  const R = [
    [0, 1.1],
    [0.2, 1.22, 0.5, 1.26, 0.72, 1.17],
    [0.9, 1.09, 0.94, 0.88, 0.93, 0.6],
    [0.92, 0.1, 0.86, -0.42, 0.79, -0.8],
    [0.73, -1.12, 0.63, -1.3, 0.5, -1.3],
    [0.36, -1.3, 0.3, -1.12, 0.24, -0.93],
    [0.18, -0.75, 0.1, -0.68, 0, -0.68],
  ];
  p.moveTo(R[0][0] * s, R[0][1] * s);
  for (let i = 1; i < R.length; i++) p.bezierCurveTo(...R[i].map(v => v * s));
  for (let i = R.length - 1; i >= 1; i--) {
    const prev = i - 1 === 0 ? R[0] : R[i - 1].slice(4);
    const c = R[i];
    p.bezierCurveTo(-c[2] * s, c[3] * s, -c[0] * s, c[1] * s, -prev[0] * s, prev[1] * s);
  }
  return p;
}

export const TOOTH = { depth: 0.9, lidCut: 0.5, top: 1.26 };

export function toothCase(mats) {
  const g = new THREE.Group();
  const { depth, lidCut, top } = TOOTH;
  const bevel = 0.15;
  const clipShape = (keepAbove) => {
    // 치아 외곽을 뚜껑/몸체로 가르기 위해 가로선으로 자름 (사각형과 교집합)
    const C = window.ClipperLib, K = 1000;
    const pts = toothShape().extractPoints(64).shape.map(v => ({ X: Math.round(v.x * K), Y: Math.round(v.y * K) }));
    const y0 = keepAbove ? lidCut + 0.012 : -2, y1 = keepAbove ? 2 : lidCut - 0.012;
    const rect = [{ X: -2 * K, Y: y0 * K }, { X: 2 * K, Y: y0 * K }, { X: 2 * K, Y: y1 * K }, { X: -2 * K, Y: y1 * K }];
    const c = new C.Clipper();
    c.AddPath(pts, C.PolyType.ptSubject, true);
    c.AddPath(rect, C.PolyType.ptClip, true);
    const out = new C.Paths();
    c.Execute(C.ClipType.ctIntersection, out, C.PolyFillType.pftNonZero, C.PolyFillType.pftNonZero);
    return out.map(path => new THREE.Shape(path.map(q => new THREE.Vector2(q.X / K, q.Y / K))));
  };
  const ext = (shapes, d, bv) => {
    const geo = new THREE.ExtrudeGeometry(shapes, {
      depth: d - bv * 2, curveSegments: 48, bevelEnabled: true,
      bevelThickness: bv, bevelSize: bv * 0.85, bevelOffset: -bv * 0.85, bevelSegments: 8,
    });
    geo.translate(0, 0, -(d - bv * 2) / 2);
    geo.computeVertexNormals();
    return geo;
  };

  const shell = new THREE.Group();
  const lid = new THREE.Mesh(ext(clipShape(true), depth + 0.02, bevel), mats.clear);
  const base = new THREE.Mesh(ext(clipShape(false), depth, bevel), mats.clear);
  lid.name = base.name = 'toothShell';
  shell.add(lid, base);

  // 안쪽 플로스 실타래 (흰 실이 감긴 결) + 반투명 심 + 가운데 구멍
  const spool = new THREE.Group();
  const flossSide = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.4, 72, 1, true), mats.floss);
  const flossFace = new THREE.RingGeometry(0.24, 0.5, 72, 1);
  const f1 = new THREE.Mesh(flossFace, mats.flossFace); f1.position.y = 0.2; f1.rotation.x = -Math.PI / 2;
  const f2 = new THREE.Mesh(flossFace, mats.flossFace); f2.position.y = -0.2; f2.rotation.x = Math.PI / 2;
  const hubOuter = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.5, 48, 1, true), mats.hub);
  const hubRing = new THREE.RingGeometry(0.1, 0.24, 48);
  const h1 = new THREE.Mesh(hubRing, mats.hub); h1.position.y = 0.25; h1.rotation.x = -Math.PI / 2;
  const h2 = new THREE.Mesh(hubRing, mats.hub); h2.position.y = -0.25; h2.rotation.x = Math.PI / 2;
  const hubCore = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.5, 32, 1, true), mats.hub);
  spool.add(flossSide, f1, f2, hubOuter, h1, h2, hubCore);
  spool.rotation.x = Math.PI / 2;
  spool.position.y = -0.4;
  // 뚜껑 쪽 실 나오는 홈 + 금속 커터 날
  const cutter = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.07, 0.02), mats.chrome);
  cutter.position.set(0.18, lidCut + 0.06, depth / 2 - 0.14);
  const thread = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 1.0, 6), mats.flossFace);
  thread.position.set(0.12, lidCut - 0.35, 0.1); thread.rotation.z = 0.12;

  // 위쪽 탭 (구멍 뚫린 투명 고리)
  const tabShape = new THREE.Shape(); tabShape.absarc(0, 0, 0.15, 0, Math.PI * 2);
  const hole = new THREE.Path(); hole.absarc(0, 0, 0.065, 0, Math.PI * 2, true);
  tabShape.holes.push(hole);
  const tab = new THREE.Mesh(ext([tabShape], 0.2, 0.03), mats.clear);

  // 배치: 탭 구멍 위쪽 안쪽 접점이 원점
  const holeCy = -0.065 + 0.03;
  tab.position.y = holeCy;
  const bodyY = holeCy - 0.11 - 1.1;  // 탭이 치아 윗면 가운데 오목한 곳에 박히도록
  shell.position.y = bodyY; spool.position.y += bodyY; cutter.position.y += bodyY; thread.position.y += bodyY;
  g.add(spool, cutter, thread, shell, tab);
  for (const m of [lid, base, tab]) m.castShadow = true;
  spool.traverse(m => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
  g.userData = { height: top + 1.3 + 0.1 };
  return g;
}
