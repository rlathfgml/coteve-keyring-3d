// 실물 질감용 절차 텍스처 — 이음 없이 반복되는 노이즈, 미세 스크래치, 오렌지필
import * as THREE from 'three';

function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

// 반복 타일 가능한 fbm 밸류 노이즈 → Float32Array (0..1)
export function fbm(size, { seed = 1, base = 4, octaves = 4, gain = 0.5 } = {}) {
  const r = rng(seed);
  const out = new Float32Array(size * size);
  let amp = 1, total = 0;
  for (let o = 0; o < octaves; o++) {
    const n = base << o;
    const g = new Float32Array(n * n);
    for (let i = 0; i < g.length; i++) g[i] = r();
    const at = (x, y) => g[((y % n + n) % n) * n + ((x % n + n) % n)];
    for (let y = 0; y < size; y++) {
      const fy = (y / size) * n, y0 = Math.floor(fy), ty = fy - y0, sy = ty * ty * (3 - 2 * ty);
      for (let x = 0; x < size; x++) {
        const fx = (x / size) * n, x0 = Math.floor(fx), tx = fx - x0, sx = tx * tx * (3 - 2 * tx);
        const a = at(x0, y0), b = at(x0 + 1, y0), c = at(x0, y0 + 1), d = at(x0 + 1, y0 + 1);
        out[y * size + x] += amp * ((a * (1 - sx) + b * sx) * (1 - sy) + (c * (1 - sx) + d * sx) * sy);
      }
    }
    total += amp; amp *= gain;
  }
  for (let i = 0; i < out.length; i++) out[i] /= total;
  return out;
}

function toCanvas(size, fn) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = size;
  const ctx = cv.getContext('2d');
  const img = ctx.createImageData(size, size);
  for (let i = 0; i < size * size; i++) {
    const v = Math.max(0, Math.min(255, Math.round(fn(i) * 255)));
    img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = v;
    img.data[i * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return { cv, ctx };
}

function tex(cv, repeat = 1) {
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat, repeat);
  t.anisotropy = 8;
  return t;
}

// 크롬: 지문·얼룩(저주파) + 가는 헤어라인 스크래치 → 거칠기 맵
export function chromeRoughness(seed = 3) {
  const S = 512;
  const smudge = fbm(S, { seed, base: 3, octaves: 4 });
  const { cv, ctx } = toCanvas(S, i => 0.25 + Math.pow(smudge[i], 2.2) * 0.55);
  const r = rng(seed + 11);
  ctx.lineCap = 'round';
  for (let k = 0; k < 140; k++) {
    const x = r() * S, y = r() * S, a = r() * Math.PI, len = 10 + r() * 70;
    ctx.strokeStyle = `rgba(255,255,255,${0.08 + r() * 0.25})`;
    ctx.lineWidth = 0.5 + r() * 0.8;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len); ctx.stroke();
  }
  return cv;
}

// 플라스틱: 미세한 오렌지필 요철
export function orangePeel(seed = 5) {
  const S = 512;
  const n = fbm(S, { seed, base: 32, octaves: 3, gain: 0.55 });
  return toCanvas(S, i => n[i]).cv;
}

// 반투명 플라스틱: 부드러운 얼룩 거칠기
export function frostRoughness(seed = 9) {
  const S = 512;
  const n = fbm(S, { seed, base: 4, octaves: 5 });
  return toCanvas(S, i => 0.75 + (n[i] - 0.5) * 0.5).cv;
}

export const makeTex = tex;

// 샌드블라스트(비드 블라스트) 실버: 아주 고운 입자 결 + 크고 옅은 얼룩
// → 반사가 넓고 부드럽게 퍼지고(사틴), 표면에 미세한 반짝이는 입자감이 남음 (첨부 이미지 질감)
export function grainMetal(seed = 13, base = 0.3) {
  const S = 512;
  const r = rng(seed);
  const smudge = fbm(S, { seed: seed + 1, base: 3, octaves: 3 });
  const fine = fbm(S, { seed: seed + 2, base: 64, octaves: 2, gain: 0.6 });
  const white = new Float32Array(S * S);
  for (let i = 0; i < white.length; i++) white[i] = r();
  const rough = toCanvas(S, i => base + (white[i] - 0.5) * 0.1 + (fine[i] - 0.5) * 0.08 + (smudge[i] - 0.5) * 0.08).cv;
  // 요철: 고운 입자 (살짝 블러해 픽셀 단위로 깜빡이지 않게)
  const raw = toCanvas(S, i => 0.5 + (white[i] - 0.5) * 0.9).cv;   // 순수 고운 입자 (큰 얼룩 없음 → 망치 자국처럼 보이지 않게)
  const bump = document.createElement('canvas'); bump.width = bump.height = S;
  const b = bump.getContext('2d');
  // 타일 경계도 같은 블러가 되도록 3×3으로 깔고 가운데만 사용
  b.filter = 'blur(0.35px)';
  for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) b.drawImage(raw, x * S, y * S);
  return { rough, bump };
}
