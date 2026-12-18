// 재질 셰이더 보정 — 기존 조명·환경맵은 그대로 두고, 빛이 표면에 맺히거나 투과되는 방식만 부품별로 조정
import * as THREE from 'three';

const FIND_N = 'vec3 n = inverseTransformDirection( normal, viewMatrix );';
const CALL_ROUGH = 'n, v, material.roughness, material.diffuseColor';

function patch(mat, key, fn) {
  const prev = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, r) => { if (prev) prev(shader, r); fn(shader); };
  const pk = mat.customProgramCacheKey.bind(mat);
  mat.customProgramCacheKey = () => pk() + key;
  return mat;
}
const must = (src, find) => { if (!src.includes(find)) throw new Error('shader chunk changed: ' + find); };

// 투명 비즈(볼 렌즈): 굴절 광선이 비즈 중심을 지나는 화면 평행면(=낚싯줄이 있는 곳)에 닿는 지점을 읽음
// · 중심에서는 줄이 제자리에 또렷이, 곡면 가장자리로 갈수록 실제 렌즈처럼 살짝 휘어 보임
// · 색 감쇠(attenuation)는 원래 두께 기준과 같게 맞춰 비즈 색·투명도는 그대로
// · strength: 0 = 기존(일정 두께) 1 = 렌즈 평면 (그 사이 섞음)
export function lensRefraction(mat, { strength = 1 } = {}) {
  const u = { uLens: { value: strength } };
  mat.userData.lens = u;
  return patch(mat, 'lens', sh => {
    Object.assign(sh.uniforms, u);
    sh.fragmentShader = sh.fragmentShader.replace('#include <transmission_pars_fragment>', '#include <transmission_pars_fragment>\nuniform float uLens;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <transmission_fragment>', THREE.ShaderChunk.transmission_fragment);
    must(sh.fragmentShader, FIND_N);
    sh.fragmentShader = sh.fragmentShader.replace(FIND_N, FIND_N + `
	{
		vec3 cW = modelMatrix[ 3 ].xyz;                       // 비즈 중심 (메시 원점)
		float ms = length( modelMatrix[ 0 ].xyz );
		vec3 d = - v;                                         // 카메라 → 표면
		vec3 rr = normalize( refract( - v, normalize( n ), 1.0 / material.ior ) );
		float t0 = material.thickness * ms;                   // 기존 일정 두께 (월드)
		float s = clamp( dot( cW - pos, d ) / max( dot( rr, d ), 0.25 ), 0.0, t0 );
		float tW = mix( t0, s, uLens );
		material.attenuationDistance *= max( tW / max( t0, 1e-4 ), 1e-3 );   // 색 진하기 유지
		material.thickness = tW / ms;
	}`);
  });
}

// 반투명 사틴 케이스: 둥근 옆벽(시선이 비스듬한 곳)은 소재를 길게 지나 안쪽이 더 흐리게,
// 윤곽의 회색 반사(어두운 테두리)는 줄여 뒤의 밝은 투과가 보이게
export function satinShell(mat, { edgeBlur = 0.32, f90 = 0.3 } = {}) {
  const u = { uEdgeBlur: { value: edgeBlur }, uF90: { value: f90 } };
  mat.userData.satin = u;
  return patch(mat, 'satinShell', sh => {
    Object.assign(sh.uniforms, u);
    sh.fragmentShader = sh.fragmentShader.replace('#include <transmission_pars_fragment>', '#include <transmission_pars_fragment>\nuniform float uEdgeBlur; uniform float uF90;');
    // 스침각 반사율(F90)만 낮춤 — 정면 하이라이트(F0)는 그대로
    sh.fragmentShader = sh.fragmentShader.replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.specularF90 *= uF90;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <transmission_fragment>', THREE.ShaderChunk.transmission_fragment);
    must(sh.fragmentShader, CALL_ROUGH);
    sh.fragmentShader = sh.fragmentShader.replace(FIND_N, FIND_N + `
	float graze = smoothstep( 0.25, 0.9, 1.0 - abs( dot( normalize( n ), v ) ) );
	float trRough = min( 1.0, material.roughness + uEdgeBlur * graze );`);
    sh.fragmentShader = sh.fragmentShader.replace(CALL_ROUGH, 'n, v, trRough, material.diffuseColor');
  });
}

// 압출 도형의 모서리 베벨만 다른 재질로 (그룹 0 = 앞뒤 면, 1 = 옆벽+베벨 → 1 옆벽 / 2 베벨)
export function splitBevel(geo, minNz = 0.15) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  const pos = g.attributes.position;
  const groups = g.groups.length ? g.groups : [{ start: 0, count: pos.count, materialIndex: 0 }];
  const order = [[], [], []];
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (const gr of groups) {
    for (let i = gr.start; i < gr.start + gr.count; i += 3) {
      let mi = gr.materialIndex;
      if (mi === 1) {
        a.fromBufferAttribute(pos, i); b.fromBufferAttribute(pos, i + 1); c.fromBufferAttribute(pos, i + 2);
        const nz = Math.abs(b.sub(a).cross(c.sub(a)).normalize().z);
        if (nz > minNz) mi = 2;
      }
      order[mi].push(i);
    }
  }
  const out = new THREE.BufferGeometry();
  for (const [name, attr] of Object.entries(g.attributes)) {
    const n = attr.itemSize, arr = new attr.array.constructor(attr.array.length);
    let k = 0;
    for (const list of order) for (const i of list) for (let j = 0; j < 3; j++) { for (let q = 0; q < n; q++) arr[k * n + q] = attr.array[(i + j) * n + q]; k++; }
    out.setAttribute(name, new THREE.BufferAttribute(arr, n));
  }
  let start = 0;
  order.forEach((list, mi) => { if (list.length) out.addGroup(start, list.length * 3, mi); start += list.length * 3; });
  return out;
}

// 세미글로시 PE + 에폭시: 환경의 넓은 회색은 그대로 비추고, 밝은 소프트박스가 비친 부분만 더 강하게
// → 정면(회색을 비추는 넓은 면)의 밝기는 그대로, 굴곡이 소프트박스를 향하는 곳에만 반사가 맺힘
// · base: 몸통 기본 반사(거칠기 0.34 → 넓고 흐린 띠) / coat: 클리어코트(로고 에폭시 0.03 → 작고 또렷)
export function softboxGloss(mat, { baseT = 1.2, base = 6, coatT = 0.6, coat = 12, direct = 1 } = {}) {
  const u = { uBaseT: { value: baseT }, uBase: { value: base }, uCoatT: { value: coatT }, uCoat: { value: coat }, uDirect: { value: direct } };
  mat.userData.gloss = u;
  return patch(mat, 'softboxGloss', sh => {
    Object.assign(sh.uniforms, u);
    sh.fragmentShader = sh.fragmentShader.replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
#if defined( USE_ENVMAP ) && defined( RE_IndirectSpecular )
	radiance += uBase * max( radiance - vec3( uBaseT ), 0.0 );
	#ifdef USE_CLEARCOAT
		clearcoatRadiance += uCoat * smoothstep( 0.12, 0.05, material.clearcoatRoughness ) * max( clearcoatRadiance - vec3( uCoatT ), 0.0 );   // 매끈한 에폭시에만
	#endif
#endif`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.directSpecular *= uDirect;');
    sh.fragmentShader = 'uniform float uBaseT, uBase, uCoatT, uCoat, uDirect;\n' + sh.fragmentShader;
  });
}

// 실버 하이라이트 어깨: 밝은 소프트박스를 정면으로 비출 때 하얗게 날아가지 않도록 아주 밝은 부분만 부드럽게 눌러 줌
// (중간 톤은 그대로) — knee 이상을 (x-knee)/(1+(x-knee)/room) 로 압축, 선형 값 기준
export function highlightShoulder(mat, { knee = 0.6, room = 0.35 } = {}) {
  const u = { uKnee: { value: knee }, uRoom: { value: room } };
  mat.userData.shoulder = u;
  return patch(mat, 'shoulder', sh => {
    Object.assign(sh.uniforms, u);
    sh.fragmentShader = 'uniform float uKnee, uRoom;\n' + sh.fragmentShader.replace('#include <opaque_fragment>', `{
	vec3 over = max( outgoingLight - vec3( uKnee ), 0.0 );
	outgoingLight = min( outgoingLight, vec3( uKnee ) ) + over / ( 1.0 + over / uRoom );
}
#include <opaque_fragment>`);
  });
}

// 금속 반사 대비 (Keyring_Ref 02): 같은 환경을 비추되 어두운 반사는 더 어둡게, 밝은 반사는 더 밝게
// → 연회색으로 평평하던 실버가 검정~흰색 띠가 오가는 연마 크롬 느낌으로 (pivot 기준 감마 곡선)
// floor: 어두운 반사가 원래의 몇 배 아래로는 내려가지 않게 (뒷면·옆면이 검게 죽지 않도록)
export function reflectionContrast(mat, { pivot = 0.55, gamma = 1.6, floor = 0.8 } = {}) {
  const u = { uPivot: { value: pivot }, uGamma: { value: gamma }, uFloor: { value: floor } };
  mat.userData.contrast = u;
  return patch(mat, 'contrast', sh => {
    Object.assign(sh.uniforms, u);
    sh.fragmentShader = 'uniform float uPivot, uGamma, uFloor;\n' + sh.fragmentShader.replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
#if defined( USE_ENVMAP ) && defined( RE_IndirectSpecular )
	radiance = max( uPivot * pow( max( radiance, vec3( 1e-4 ) ) / uPivot, vec3( uGamma ) ), radiance * uFloor );
#endif`);
  });
}

// 불투명 플라스틱 옆면 (Keyring_Ref 02): 스침각에서 환경의 회색이 덮여 하얗게 바래지 않게 F90만 낮춤
// → 돌아가는 옆벽이 같은 색의 더 진한 톤으로 남아 두께가 읽힘 (정면 반사 F0는 그대로)
export function saturatedSides(mat, { f90 = 0.45 } = {}) {
  const u = { uSideF90: { value: f90 } };
  mat.userData.sides = u;
  return patch(mat, 'sides', sh => {
    Object.assign(sh.uniforms, u);
    sh.fragmentShader = 'uniform float uSideF90;\n' + sh.fragmentShader.replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.specularF90 *= uSideF90;\n#ifdef USE_CLEARCOAT\n\tmaterial.clearcoatF90 *= uSideF90;\n#endif');
  });
}

// 라벤더 반사 (keyring_material_ref 01·02): 실버가 연보라 배경·튜브를 비추는 느낌
// 밝은 반사(소프트박스)는 흰색 그대로, 중간~어두운 반사만 같은 밝기의 연보라로 물들임
// tint: sRGB 색 (밝기는 유지하고 색조만 씀) / amount: 0~1 / lo·hi: 이 밝기(선형) 사이에서 흰색으로 돌아감
export function lavenderReflections(mat, { tint = '#ae95d0', amount = 0.8, lo = 0.25, hi = 0.9 } = {}) {
  const c = new THREE.Color(tint);   // 선형으로 변환됨
  const Y = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
  const u = { uTint: { value: new THREE.Vector3(c.r / Y, c.g / Y, c.b / Y) }, uTintAmt: { value: amount }, uTintLo: { value: lo }, uTintHi: { value: hi } };
  mat.userData.lavender = u;
  return patch(mat, 'lavender', sh => {
    Object.assign(sh.uniforms, u);
    sh.fragmentShader = 'uniform vec3 uTint; uniform float uTintAmt, uTintLo, uTintHi;\n' + sh.fragmentShader.replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
#if defined( USE_ENVMAP ) && defined( RE_IndirectSpecular )
	{
		float lumR = dot( radiance, vec3( 0.2126, 0.7152, 0.0722 ) );
		radiance = mix( radiance, lumR * uTint, uTintAmt * ( 1.0 - smoothstep( uTintLo, uTintHi, lumR ) ) );
	}
#endif`);
  });
}
