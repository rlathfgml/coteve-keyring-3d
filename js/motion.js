// 모션 — 한 방향으로 팽팽 도는 키링 (Easy Ease로 쫀득하게 가속·감속) + 관성으로 흔들거리는 오너먼트
// · 8초에 3바퀴. 바퀴마다 천천히 출발 → 확 빨라짐 → 부드럽게 멈추듯 감속 (After Effects Easy Ease 느낌, 영향력 강하게)
// · 오너먼트는 스프링처럼 반응: 가속 때 뒤로 처지고, 빠를 때 바깥으로 벌어지고, 감속 때 앞으로 쏠렸다 출렁이며 돌아옴
// · 처음과 끝이 이어지도록, 반응은 같은 8초를 여러 번 미리 돌려 안정된(주기적인) 상태를 표로 저장해 사용
export const DURATION = 8;
export const SPIN = {
  turns: 3,        // 8초 동안 도는 바퀴 수 (정수 → 루프)
  easeAmount: 0.88, // 1에 가까울수록 바퀴 사이에 더 멈칫 (쫀득), 0이면 일정한 속도
  easePower: 3.2,  // 가속·감속의 날카로움 (3 = cubic)
};
const TAU = Math.PI * 2;

function easeInOut(x, p) {
  return x < 0.5 ? Math.pow(2 * x, p) / 2 : 1 - Math.pow(2 * (1 - x), p) / 2;
}

// 위에서 본 회전각 (한 방향으로 계속 증가)
export function yaw(t) {
  const seg = DURATION / SPIN.turns;
  const tt = ((t % DURATION) + DURATION) % DURATION;
  const n = Math.floor(tt / seg);
  const x = (tt - n * seg) / seg;
  const f = (1 - SPIN.easeAmount) * x + SPIN.easeAmount * easeInOut(x, SPIN.easePower);
  return (n + f) * TAU;
}
const H = 1 / 480;
const yawVel = t => (yaw(t + H) - yaw(t - H) + (yaw(t + H) < yaw(t - H) ? TAU * SPIN.turns : 0)) / (2 * H);
const yawAcc = t => (yawVel(t + H) - yawVel(t - H)) / (2 * H);

// ── 스프링 반응 (감쇠 진동자)
// side: 회전축(메인 링)에서 어느 쪽 (-1 왼쪽 / 1 오른쪽), r: 축에서 거리 비율 — 비즈·튜브 왼쪽 / 로고 참·치아 케이스 오른쪽
const ORN = {
  hang:   { side: 0,    r: 0.3,  f: 0.9, zeta: 0.22, tilt: 0.010, flare: 0.0,    twist: 0,    twf: 1, twz: 1 },
  clasp:  { side: 0,    r: 0.5,  f: 1.6, zeta: 0.2,  tilt: 0.012, flare: 0.0,    twist: 0.010, twf: 1.4, twz: 0.25 },
  tube:   { side: -0.6, r: 0.9,  f: 1.15, zeta: 0.16, tilt: 0.030, flare: 0.0075, twist: 0.022, twf: 1.0, twz: 0.2 },
  swivel: { side: 1,    r: 0.9,  f: 1.3, zeta: 0.17, tilt: 0.028, flare: 0.0065, twist: 0.014, twf: 1.2, twz: 0.22 },
  tooth:  { side: 1,    r: 1.0,  f: 1.05, zeta: 0.15, tilt: 0.024, flare: 0.002,  twist: 0.045, twf: 0.7, twz: 0.12 }, // 스위블이라 잘 돎
  charm:  { side: 0.5,  r: 0.8,  f: 1.0, zeta: 0.15, tilt: 0.030, flare: 0.004,  twist: 0.028, twf: 0.9, twz: 0.16 },
  beads:  { side: -1,   r: 1.0, f: 0.95, zeta: 0.17, tilt: 0.02, flare: 0.0035, twist: 0.03, twf: 0.8, twz: 0.14 }, // 가볍고 길어서 더 출렁임
};

const STEPS = 960;              // 8초를 960칸 (120fps 간격)으로 저장
const TABLE = {};
(function precompute() {
  const dt = DURATION / STEPS, sub = 8, h = dt / sub;
  const st = {};
  for (const k of Object.keys(ORN)) { st[k] = { x: 0, vx: 0, z: 0, vz: 0, y: 0, vy: 0 }; TABLE[k] = new Float32Array(STEPS * 3); }
  const LOOPS = 6;  // 앞의 루프는 예열, 마지막 루프를 기록 → 처음과 끝이 이어짐
  for (let loop = 0; loop < LOOPS; loop++) {
    for (let i = 0; i < STEPS; i++) {
      for (let j = 0; j < sub; j++) {
        const t = (i * sub + j) * h;
        const w = yawVel(t), a = yawAcc(t);
        for (const [k, o] of Object.entries(ORN)) {
          const s = st[k];
          const w0 = TAU * o.f, c = 2 * o.zeta * w0;
          // 접선 방향: 가속하면 뒤로 처짐 (회전축 바깥쪽 물건일수록 크게)
          const sgn = o.side === 0 ? 1 : Math.sign(o.side);
          const ax = -w0 * w0 * s.x - c * s.vx - sgn * o.tilt * o.r * a * w0 * w0 / 1.5;
          // 바깥으로 벌어짐: 빠를수록 (원심력) 평형점이 바깥으로
          const zEq = o.side * o.flare * w * w;
          const az = -w0 * w0 * (s.z - zEq) - c * s.vz;
          // 자기 축 비틀림: 고리에 걸린 채 늦게 따라옴
          const wt = TAU * o.twf, ct = 2 * o.twz * wt;
          const ay = -wt * wt * s.y - ct * s.vy - o.twist * a * 10;
          s.vx += ax * h; s.x += s.vx * h;
          s.vz += az * h; s.z += s.vz * h;
          s.vy += ay * h; s.y += s.vy * h;
        }
      }
      if (loop === LOOPS - 1) {
        for (const k of Object.keys(ORN)) {
          const s = st[k], T = TABLE[k];
          T[i * 3] = s.x; T[i * 3 + 1] = s.y; T[i * 3 + 2] = s.z;
        }
      }
    }
  }
})();

function sample(k, t) {
  const T = TABLE[k];
  const f = ((((t % DURATION) + DURATION) % DURATION) / DURATION) * STEPS;
  const i0 = Math.floor(f) % STEPS, i1 = (i0 + 1) % STEPS, u = f - Math.floor(f);
  const g = j => T[i0 * 3 + j] * (1 - u) + T[i1 * 3 + j] * u;
  return { x: g(0), y: g(1), z: g(2) };
}

export function motionAt(t) {
  const out = {};
  for (const k of Object.keys(ORN)) out[k] = sample(k, t);
  // 비즈 줄 휘어짐: 아래 마디일수록 조금씩 늦게 따라옴 (채찍처럼)
  const LAG = 0.07;
  out.beadsBend = [1, 2, 3].map(k => {
    const a = sample('beads', t - LAG * k), b = sample('beads', t - LAG * (k - 1));
    return { x: 0.9 * (a.x - b.x), y: 0.6 * (a.y - b.y), z: 0.9 * (a.z - b.z) };
  });
  const hs = out.hang;
  out.hang = { y: yaw(t), x: hs.x * 0.6 + 0.025 * Math.sin(TAU * 2 * t / DURATION), z: hs.z + 0.03 * Math.sin(TAU * 3 * t / DURATION + 1.1), bob: 0.04 * Math.sin(TAU * 3 * t / DURATION + 0.4) };
  return out;
}

// 카메라: 거의 고정, 아주 느린 흔들림만
const s = (f, t, p = 0) => Math.sin(TAU * f * t / DURATION + p);
export function cameraAt(t) {
  return { orbit: 0.04 * s(1, t, 0.3), lift: 0.02 * s(2, t, 1.4), dolly: 1 - 0.012 * s(1, t, 2.0) };
}
