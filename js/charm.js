// 로고 참 — Coteve_Logo.svg 글자 외곽을 두껍게 키워(오프셋) 하나의 실루엣으로 붙인 실버 참
// · ® 마크 제외 · 세로로 매달림(첫 글자 c가 위, 글자 머리가 오른쪽 — Dior 레퍼런스)
// · 바닥판(오프셋 실루엣, 무광에 가까운 크롬) 위에 원래 글자(유광 크롬)가 살짝 도드라짐
import * as THREE from 'three';
import { splitBevel } from './matfx.js';
import { SVGLoader } from 'three/addons/loaders/SVGLoader.js';

const CL = () => window.ClipperLib;
const K = 1000; // Clipper 정수 좌표 배율 (SVG 단위 × 1000)

export const CHARM = {
  offset: 7,        // 글자 외곽을 키우는 두께 (SVG 단위, 글자 높이 100 기준)
  tabR: 15,         // 맨 위 고리 탭 반지름
  holeR: 6.4,       // 탭 구멍 반지름
  baseThick: 0.17,  // 바닥판 두께 (cm)
  letterThick: 0.23,// 글자 두께 (cm) — 바닥판보다 양면으로 0.03cm 도드라짐
};

function toPath(pts) {
  return pts.map(p => ({ X: Math.round(p.x * K), Y: Math.round(p.y * K) }));
}

function circlePath(cx, cy, r, n = 64) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    out.push({ X: Math.round((cx + r * Math.cos(a)) * K), Y: Math.round((cy + r * Math.sin(a)) * K) });
  }
  return out;
}

// Clipper PolyTree → THREE.Shape[] (SVG의 y-아래 좌표를 y-위로 뒤집음)
function treeToShapes(tree) {
  const v = p => new THREE.Vector2(p.X / K, -p.Y / K);
  const shapes = [];
  const walk = node => {
    for (const outer of node.Childs()) {
      const shape = new THREE.Shape(outer.Contour().map(v));
      for (const hole of outer.Childs()) {
        shape.holes.push(new THREE.Path(hole.Contour().map(v)));
        walk(hole);
      }
      shapes.push(shape);
    }
  };
  walk(tree);
  return shapes;
}

function run(clipType, subj, clip) {
  const C = CL();
  const c = new C.Clipper();
  c.AddPaths(subj, C.PolyType.ptSubject, true);
  if (clip && clip.length) c.AddPaths(clip, C.PolyType.ptClip, true);
  const tree = new C.PolyTree();
  c.Execute(clipType, tree, C.PolyFillType.pftNonZero, C.PolyFillType.pftNonZero);
  return tree;
}

export async function buildCharm({ lengthCm, materials }) {
  const C = CL();
  const svg = await fetch('Coteve_Logo.svg').then(r => r.text());
  const data = new SVGLoader().parse(svg);

  const outers = [], holes = [];
  let maxX = -Infinity;
  for (const p of data.paths) {
    for (const s of SVGLoader.createShapes(p)) {
      const e = s.extractPoints(20);
      const minX = Math.min(...e.shape.map(q => q.x));
      if (minX > 520) continue; // ® 마크 제외
      maxX = Math.max(maxX, ...e.shape.map(q => q.x));
      const o = toPath(e.shape);
      if (!C.Clipper.Orientation(o)) o.reverse(); // 바깥 윤곽 방향 통일
      outers.push(o);
      for (const h of e.holes) {
        const hp = toPath(h);
        if (C.Clipper.Orientation(hp)) hp.reverse();
        holes.push(hp);
      }
    }
  }

  // 1) 글자 바깥 윤곽을 둥글게 키움 → 글자끼리 붙어 하나의 실루엣
  const co = new C.ClipperOffset(2, 0.15 * K);
  co.AddPaths(outers, C.JoinType.jtRound, C.EndType.etClosedPolygon);
  const grown = new C.Paths();
  co.Execute(grown, CHARM.offset * K);

  // 2) 맨 위(c 왼쪽 끝) 고리 탭을 붙이고, 글자 속 구멍(o·e 등)과 탭 구멍을 뚫음
  const tabCx = -CHARM.offset - CHARM.tabR + 6, tabCy = 55;
  const tab = circlePath(tabCx, tabCy, CHARM.tabR);
  const tabHole = circlePath(tabCx, tabCy, CHARM.holeR);
  const unionTree = run(C.ClipType.ctUnion, [...grown, tab]);
  const unionPaths = C.Clipper.PolyTreeToPaths(unionTree);
  const baseShapes = treeToShapes(run(C.ClipType.ctDifference, unionPaths, [...holes, tabHole]));
  const letterShapes = treeToShapes(run(C.ClipType.ctDifference, outers, holes));

  // 크기: 탭 끝 ~ 마지막 글자 오프셋 끝 = lengthCm
  const totalUnits = (maxX + CHARM.offset) - (tabCx - CHARM.tabR);
  const s = lengthCm / totalUnits;

  const extrude = (shapes, thickCm, bevelCm) => {
    const bt = bevelCm / s;
    const depth = thickCm / s - bt * 2;
    const g = new THREE.ExtrudeGeometry(shapes, {
      depth, curveSegments: 24, bevelEnabled: true,
      bevelThickness: bt, bevelSize: bt * 0.9, bevelOffset: -bt * 0.9, bevelSegments: 3,
    });
    g.translate(-tabCx, tabCy, -depth / 2); // 탭 구멍 중심을 원점으로 (y는 이미 뒤집힘)
    g.scale(s, s, s);
    g.computeVertexNormals();
    return g;
  };

  // 앞뒤 면·옆벽은 샌드블라스트 그대로, 모서리 베벨만 연마된 실버 (사선에서 얇은 반사로 두께가 읽힘)
  const edge = materials.edge;
  const base = new THREE.Mesh(edge ? splitBevel(extrude(baseShapes, CHARM.baseThick, 0.018)) : extrude(baseShapes, CHARM.baseThick, 0.018),
    edge ? [materials.satin, materials.wall || materials.satin, edge] : materials.satin);
  const letters = new THREE.Mesh(edge ? splitBevel(extrude(letterShapes, CHARM.letterThick, 0.014)) : extrude(letterShapes, CHARM.letterThick, 0.014),
    edge ? [materials.chrome, materials.wall || materials.chrome, edge] : materials.chrome);

  base.name = 'charmBase'; letters.name = 'charmLetters';
  const body = new THREE.Group();
  body.add(base, letters);
  // 글자 진행 방향(+x)을 아래로, 글자 머리(+y)를 오른쪽으로
  body.rotation.z = -Math.PI / 2;
  for (const m of [base, letters]) { m.castShadow = true; m.receiveShadow = true; }

  return { body, holeR: CHARM.holeR * s, lengthCm };
}
