// 겹침 방지 — 오너먼트끼리 서로 뚫고 지나가지 않게
// · 각 오너먼트 표면을 작은 구(지름 ~0.3cm)들로 근사
// · 매 프레임 모션을 적용한 뒤, 겹친 구들을 밀어내는 방향으로 각 오너먼트를 자기 고리(피벗) 기준으로 살짝 회전 (여러 번 반복)
// · 이전 프레임 상태를 쓰지 않으므로 같은 시간 = 같은 결과 → 8초 루프 이음새 유지
import * as THREE from 'three';

const _v = new THREE.Vector3(), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3();
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _pq = new THREE.Quaternion();
// 고정 시드 난수 (불러올 때마다 같은 구 배치 → 같은 결과)
let seed = 12345;
const rand = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);

// 메시 표면을 고르게 찍어 → 칸(cell)마다 하나의 구 중심으로 (기준 = anchor 오브젝트의 좌표계)
function sampleSpheres(meshes, anchor, cell) {
  anchor.updateWorldMatrix(true, true);
  const inv = new THREE.Matrix4().copy(anchor.matrixWorld).invert();
  const cells = new Map();
  const add = (p) => {
    const k = `${Math.floor(p.x / cell)},${Math.floor(p.y / cell)},${Math.floor(p.z / cell)}`;
    let c = cells.get(k);
    if (!c) cells.set(k, (c = [0, 0, 0, 0]));
    c[0] += p.x; c[1] += p.y; c[2] += p.z; c[3]++;
  };
  for (const mesh of meshes) {
    _m.multiplyMatrices(inv, mesh.matrixWorld);
    const g = mesh.geometry, pos = g.attributes.position, idx = g.index;
    const tri = idx ? idx.count / 3 : pos.count / 3;
    const at = (i, out) => out.fromBufferAttribute(pos, idx ? idx.getX(i) : i).applyMatrix4(_m);
    for (let t = 0; t < tri; t++) {
      at(t * 3, _a); at(t * 3 + 1, _b); at(t * 3 + 2, _c);
      const area = _v.subVectors(_b, _a).cross(_c.clone().sub(_a)).length() / 2;
      const n = Math.min(60, 1 + Math.floor(area / (cell * cell * 0.15)));
      for (let s = 0; s < n; s++) {
        let u = rand(), w = rand();
        if (u + w > 1) { u = 1 - u; w = 1 - w; }
        add(new THREE.Vector3().copy(_a).multiplyScalar(1 - u - w).addScaledVector(_b, u).addScaledVector(_c, w));
      }
    }
  }
  const out = new Float32Array(cells.size * 3);
  let i = 0;
  for (const c of cells.values()) { out[i++] = c[0] / c[3]; out[i++] = c[1] / c[3]; out[i++] = c[2] / c[3]; }
  return out;
}

// pivot: 회전으로 밀어낼 오브젝트 (고리에 걸린 점이 원점)
// anchors: pivot 아래에서 따로 움직이는 부분들 (비즈 마디 등) — 메시는 가장 가까운 anchor 기준으로 저장
// 앞뒤 여유: ring(연결 링)이 있으면 링이 걸린 선재를 축으로 기울어져 아래 끝이 앞뒤로 움직임 (실제 키링처럼)
//            ring이 없으면 걸린 구멍의 여유만큼 피벗이 앞뒤로 조금 이동
// depth: 기본 앞뒤 위치 (+ 앞 / - 뒤) — 오너먼트끼리 층을 나눠 겹칠 때 자연스럽게 앞뒤로 지나가게
export function collisionBody(pivot, { name = '', anchors = [], cell = 0.2, mass = 1, ignoreNear = 0.12, slack = 0.3, reach = 1.3, ring = null, depth = 0 } = {}) {
  const all = [pivot, ...anchors];
  const groups = new Map(all.map(a => [a, []]));
  pivot.traverse(o => {
    if (!o.isMesh || o.userData.noCollide) return;
    let p = o.parent;
    while (p && !groups.has(p)) p = p.parent;
    groups.get(p || pivot).push(o);
  });
  const parts = all.map(a => ({ obj: a, pts: sampleSpheres(groups.get(a), a, cell) })).filter(p => p.pts.length);
  const count = parts.reduce((s, p) => s + p.pts.length / 3, 0);
  const ringLen = ring ? 2 * (ring.userData.R - ring.userData.r) : 0;
  return { name, pivot, parts, base: pivot.position.clone(), ring, ringLen, depth, off: depth, applied: 0, slack, reach, tz: 0, thits: 0, r: cell * 0.55, mass, ignoreNear, world: new Float32Array(count * 3), n: count, box: new THREE.Box3(), p0: new THREE.Vector3(), rot: new THREE.Vector3(), hits: 0 };
}

export function createSolver(bodies, { iterations = 36, margin = 0.015, maxStep = 0.08 } = {}) {
  const stats = { iters: 0, maxPen: 0 };
  function toWorld(b) {
    b.pivot.getWorldPosition(b.p0);
    b.box.makeEmpty();
    let k = 0;
    for (const part of b.parts) {
      const e = part.obj.matrixWorld.elements, P = part.pts;
      for (let i = 0; i < P.length; i += 3) {
        const x = P[i], y = P[i + 1], z = P[i + 2];
        const wx = e[0] * x + e[4] * y + e[8] * z + e[12];
        const wy = e[1] * x + e[5] * y + e[9] * z + e[13];
        const wz = e[2] * x + e[6] * y + e[10] * z + e[14];
        b.world[k++] = wx; b.world[k++] = wy; b.world[k++] = wz;
        _v.set(wx, wy, wz); b.box.expandByPoint(_v);
      }
    }
    b.box.expandByScalar(b.r);
  }
  // 겹친 구 쌍마다 밀어낼 양 → 피벗 기준 회전량으로 누적
  // 피벗 가까운 접촉은 앞뒤 이동(연결 링 기울기)으로, 먼 접촉은 회전으로 풂
  function push(b, px, py, pz, dx, dy, dz, zs) {
    const rx = px - b.p0.x, ry = py - b.p0.y, rz = pz - b.p0.z;
    const r2 = rx * rx + ry * ry + rz * rz, r = Math.sqrt(r2);
    const ft = Math.max(0, Math.min(1, 1 - r / b.reach));
    b.tz += zs * ft; b.thits++;   // 앞뒤 층 순서대로 벌림 (옆으로 겹쳐도 앞/뒤로 비켜 지나감)
    if (r < b.ignoreNear) return;
    const fr = 1 - ft;
    b.rot.x += fr * (ry * dz - rz * dy) / r2;
    b.rot.y += fr * (rz * dx - rx * dz) / r2;
    b.rot.z += fr * (rx * dy - ry * dx) / r2;
    b.hits++;
  }
  function pair(A, B) {
    if (!A.box.intersectsBox(B.box)) return;
    const lim = A.r + B.r + margin, lim2 = lim * lim;
    const wa = B.mass / (A.mass + B.mass), wb = A.mass / (A.mass + B.mass);
    const PA = A.world, PB = B.world;
    // B의 상자 안에 있는 A의 구만 / A의 상자 안의 B 구만 검사
    const ia = [], ib = [];
    for (let i = 0; i < PA.length; i += 3) { _v.set(PA[i], PA[i + 1], PA[i + 2]); if (B.box.containsPoint(_v)) ia.push(i); }
    if (!ia.length) return;
    for (let j = 0; j < PB.length; j += 3) { _v.set(PB[j], PB[j + 1], PB[j + 2]); if (A.box.containsPoint(_v)) ib.push(j); }
    for (const i of ia) {
      const ax = PA[i], ay = PA[i + 1], az = PA[i + 2];
      for (const j of ib) {
        const dx = PB[j] - ax, dy = PB[j + 1] - ay, dz = PB[j + 2] - az;
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 >= lim2 || d2 < 1e-12) continue;
        // 둘 다 고리 바로 옆(걸린 철물 부분)이면 무시 — 같은 링에 나란히 걸린 부분
        const ra2 = (ax - A.p0.x) ** 2 + (ay - A.p0.y) ** 2 + (az - A.p0.z) ** 2;
        const rb2 = (PB[j] - B.p0.x) ** 2 + (PB[j + 1] - B.p0.y) ** 2 + (PB[j + 2] - B.p0.z) ** 2;
        if (ra2 < 0.09 && rb2 < 0.09) continue;
        const d = Math.sqrt(d2), pen = (lim - d) / d;
        if (lim - d > stats.maxPen) { stats.maxPen = lim - d; stats.where = [A.name, B.name, +(Math.hypot(ax - A.p0.x, ay - A.p0.y, az - A.p0.z)).toFixed(2), +(Math.hypot(PB[j] - B.p0.x, PB[j + 1] - B.p0.y, PB[j + 2] - B.p0.z)).toFixed(2)]; }
        // 밀어낼 방향 = 맞닿은 방향 + 층 방향(앞에 있을 쪽은 앞으로) → 깊이 겹쳐도 방향이 흔들리지 않음
        const pm = lim - d, sB = B.depth >= A.depth ? 1 : -1;
        let nx = dx / d + sB * AX.x, ny = dy / d + sB * AX.y, nz = dz / d + sB * AX.z;
        const nl = Math.hypot(nx, ny, nz) || 1; nx /= nl; ny /= nl; nz /= nl;
        push(B, PB[j], PB[j + 1], PB[j + 2], nx * pm * wb, ny * pm * wb, nz * pm * wb, sB * pm * wb);
        push(A, ax, ay, az, -nx * pm * wa, -ny * pm * wa, -nz * pm * wa, -sB * pm * wa);
      }
    }
  }
  const _X = new THREE.Vector3(1, 0, 0), AX = new THREE.Vector3(0, 0, 1);
  function setDepth(b) {
    if (b.ring) {
      // 링만 기울이고, 매달린 오너먼트는 중력대로 세로 유지 (링 기울기만큼 되돌림)
      const a = -Math.asin(Math.max(-0.95, Math.min(0.95, b.off / b.ringLen)));
      b.ring.rotation.x = a;
      _q.setFromAxisAngle(_X, -(a - b.applied));
      b.pivot.quaternion.premultiply(_q);
      b.applied = a;
    }
    else { b.pivot.position.copy(b.base); b.pivot.position.z += b.off; }
  }
  function rotate(b) {
    if (b.thits) {
      const dz = b.tz / b.thits * 1.6;
      b.off = Math.max(b.depth - b.slack, Math.min(b.depth + b.slack, b.off + dz));
      setDepth(b);
    }
    if (!b.hits) return;
    _v.copy(b.rot).divideScalar(b.hits).multiplyScalar(1.6);   // 평균 → 조금 더 세게 (반복하며 수렴)
    const ang = Math.min(_v.length(), maxStep);
    if (ang < 1e-7) return;
    _q.setFromAxisAngle(_v.normalize(), ang);
    // 세계 기준 회전 → 부모 기준으로 바꿔 곱함
    b.pivot.parent.getWorldQuaternion(_pq);
    const local = _pq.clone().invert().multiply(_q).multiply(_pq);
    b.pivot.quaternion.premultiply(local);
  }
  return {
    bodies,
    solve(root) {
      for (const b of bodies) { b.off = b.depth; b.applied = 0; setDepth(b); }
      root.updateMatrixWorld(true);
      root.getWorldQuaternion(_pq); AX.set(0, 0, 1).applyQuaternion(_pq);   // 키링의 앞 방향
      for (let it = 0; it < iterations; it++) {
        stats.iters = it + 1; stats.maxPen = 0;
        root.updateMatrixWorld(true);
        for (const b of bodies) { toWorld(b); b.rot.set(0, 0, 0); b.hits = 0; b.tz = 0; b.thits = 0; }
        for (let i = 0; i < bodies.length; i++) for (let j = i + 1; j < bodies.length; j++) pair(bodies[i], bodies[j]);
        let any = 0;
        for (const b of bodies) { any += b.hits + b.thits; rotate(b); }
        if (!any) break;
      }
      root.updateMatrixWorld(true);
      return stats;
    },
  };
}
