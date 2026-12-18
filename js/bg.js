// 배경 — 위 #EAE0FE → #EEE5FF → 아래 #FFFFFF 세로 그라데이션
// 최종 합성에서 배경 픽셀(깊이 = 가장 먼 곳)은 톤매핑을 거치지 않은 지정 색 그대로 내보냄
import * as THREE from 'three';

export const BG_COLORS = { top: '#EAE0FE', lilac: '#EEE5FF', white: '#FFFFFF' };

function drawBg(ctx, w, h) {
  // 1) 세로 그라데이션: #EAE0FE → #EEE5FF → #FFFFFF
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0.0, '#EAE0FE');
  g.addColorStop(0.35, '#EEE5FF');
  g.addColorStop(0.72, '#FFFFFF');
  g.addColorStop(1.0, '#FFFFFF');
  ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  // 2) 왼쪽 가운데에서 오른쪽 아래로 흐르는 부드러운 흰 호 (BG의 빛 띠)
  ctx.save();
  ctx.filter = `blur(${Math.round(w * 0.05)}px)`;
  ctx.strokeStyle = 'rgba(255,255,255,0.9)';
  ctx.lineWidth = w * 0.12;
  ctx.beginPath();
  ctx.ellipse(w * 1.15, h * 1.12, w * 1.2, h * 0.42, 0, Math.PI * 1.02, Math.PI * 1.5);
  ctx.stroke();
  ctx.restore();
}

// 배경 텍스처 2개: 장면용(sRGB → 선형, 투명 케이스 너머로 비침) / 최종 합성용(지정한 sRGB 값을 그대로 출력)
export function backgroundTextures(W = 1080, H = 1350) {
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  drawBg(cv.getContext('2d'), W, H);
  const scene = new THREE.CanvasTexture(cv);
  scene.colorSpace = THREE.SRGBColorSpace;
  const raw = new THREE.CanvasTexture(cv);   // 색 변환 없이 그대로
  return { scene, raw, canvas: cv };
}
