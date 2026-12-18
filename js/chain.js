// 비즈 줄 — 얇은 실에 꿰인 비즈들이 관절처럼 늘어지고 따라오는 사슬
// · 맨 위 몇 마디(끈 고리·첫 비즈)는 고리에 기대 바깥으로 뻗은 방향(topDir)을 따르고,
//   아래로 갈수록 중력(gravityAt) 쪽으로 서서히 늘어짐 → 바깥으로 나왔다가 자연스럽게 세로로 처지는 곡선
// · 아래 비즈일수록 조금 늦게(lag) 따라오고 흔들림이 조금 더 커짐 → 채찍처럼 휘며 따라옴
// · 시간만으로 계산 (입력인 스프링 흔들림이 8초 주기) → 처음과 끝이 정확히 이어짐, 튀거나 뒤집히지 않음
import * as THREE from 'three';

export function precomputeChain({ lengths, topDir, gravityAt, fixed = 2, duration, lagPerCm = 0.03, drapeCm = 1.6, whip = 0.7, kinks = null }) {
  const N = lengths.length;
  // 각 링크 가운데의 줄 위 거리(cm)
  const mid = [];
  let acc = 0;
  for (let k = 0; k < N; k++) { mid.push(acc + lengths[k] / 2); acc += lengths[k]; }
  const total = acc, fixedLen = lengths.slice(0, fixed).reduce((a, b) => a + b, 0);
  const down = new THREE.Vector3(0, -1, 0);
  const T = new THREE.Vector3(), G = new THREE.Vector3();
  const out = Array.from({ length: N }, () => new THREE.Vector3());
  const smooth = x => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
  // 실 사이 여유로 비즈마다 살짝 꺾인 고정 각도 (옆·앞뒤) — 일렬로 곧지 않게
  const kinkQ = Array.from({ length: N }, (_, k) => {
    const q = new THREE.Quaternion();
    if (kinks && kinks[k]) q.setFromEuler(new THREE.Euler(kinks[k][1], 0, kinks[k][0]));
    return q;
  });

  function at(t, k, o) {
    const s = t - lagPerCm * mid[k];
    T.copy(topDir(s));
    G.copy(gravityAt(s));
    // 아래로 갈수록 흔들림(중력 기울어짐) 조금 더 크게
    G.sub(down).multiplyScalar(1 + whip * mid[k] / total).add(down).normalize();
    const w = k < fixed ? 0 : smooth((mid[k] - fixedLen) / drapeCm);
    return o.copy(T).lerp(G, w).normalize().applyQuaternion(kinkQ[k]);
  }
  return {
    N,
    sample(t) { for (let k = 0; k < N; k++) at(t, k, out[k]); return out; },
    seam() {
      let m = 0; const a = new THREE.Vector3(), b = new THREE.Vector3();
      for (let k = 0; k < N; k++) { at(duration - 1e-4, k, a); at(0, k, b); m = Math.max(m, a.angleTo(b)); }
      return m;
    },
  };
}
