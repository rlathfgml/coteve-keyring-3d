// 후처리 — MSAA 렌더 + 톤매핑 + 배경 합성(배경 픽셀은 지정한 sRGB 색 그대로) + 아주 옅은 디더(그라데이션 줄무늬 방지)
//          + Keyring_Ref 02 느낌의 은은한 빛 번짐 (밝은 반사 주변 하얀 헤일로 + 물체 전체의 아주 옅은 디퓨전 블러)
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { CopyShader } from 'three/addons/shaders/CopyShader.js';

export const GLOW = {
  on: false,        // 하얀 빛 번짐 끔 (요청으로 제거)
  strength: 0.17,   // 빛 번짐 세기
  radius: 0.6,     // 번짐 반경
  threshold: 0.85,   // 이 밝기 이상 반사에서 헤일로
  mist: 0.13,        // 물체 전체가 살짝 퍼지는 정도 (블러리한 느낌)
};

const FinishShader = {
  uniforms: { tDiffuse: { value: null }, tDepth: { value: null }, tBg: { value: null }, uSeed: { value: 0 }, uAmount: { value: 1.5 / 255 } },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform sampler2D tDepth; uniform sampler2D tBg; uniform float uSeed; uniform float uAmount; varying vec2 vUv;
    float hash(vec2 p){ p = fract(p * vec2(443.897, 441.423) + uSeed); p += dot(p, p.yx + 19.19); return fract((p.x + p.y) * p.x); }
    void main(){
      vec4 c = texture2D(tDiffuse, vUv);
      if (texture2D(tDepth, vUv).x >= 0.999999) c.rgb = texture2D(tBg, vUv).rgb;
      c.rgb += (hash(gl_FragCoord.xy) - 0.5) * uAmount;
      gl_FragColor = c;
    }`,
};

export function createPost(renderer, scene, camera, W, H, bgRaw) {
  const rt = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, samples: 4 });
  const composer = new EffectComposer(renderer, rt);
  composer.setPixelRatio(1);
  composer.setSize(W, H);
  composer.addPass(new RenderPass(scene, camera));
  composer.addPass(new OutputPass());
  const finish = new ShaderPass(FinishShader);
  composer.addPass(finish);

  // 빛 번짐: 배경은 제외하고 물체에서만 번져 나오게 (배경 위로는 번짐이 퍼짐)
  const bloom = new UnrealBloomPass(new THREE.Vector2(W, H), GLOW.strength, GLOW.radius, GLOW.threshold);
  const hp = new THREE.ShaderMaterial({
    uniforms: {
      tDiffuse: { value: null }, tDepth: { value: null },
      luminosityThreshold: { value: GLOW.threshold }, smoothWidth: { value: 0.18 }, uMist: { value: GLOW.mist },
    },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `
      uniform sampler2D tDiffuse; uniform sampler2D tDepth; uniform float luminosityThreshold; uniform float smoothWidth; uniform float uMist; varying vec2 vUv;
      void main(){
        vec3 c = texture2D(tDiffuse, vUv).rgb;
        float obj = 1.0 - step(0.999999, texture2D(tDepth, vUv).x);
        float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
        float hi = smoothstep(luminosityThreshold, luminosityThreshold + smoothWidth, l);
        gl_FragColor = vec4(c * (uMist + hi) * obj, 1.0);
      }`,
  });
  bloom.materialHighPassFilter = hp;
  bloom.highPassUniforms = hp.uniforms;
  if (GLOW.on) composer.addPass(bloom);
  composer.addPass(new ShaderPass(CopyShader));   // 마지막 출력 (색 변환 두 번 되지 않게)

  // 배경 마스크용 깊이 (물체가 없는 곳 = 배경)
  const maskRT = new THREE.WebGLRenderTarget(W, H, { depthTexture: new THREE.DepthTexture(W, H) });
  const maskMat = new THREE.MeshBasicMaterial({ colorWrite: false });
  finish.uniforms.tDepth.value = maskRT.depthTexture;
  hp.uniforms.tDepth.value = maskRT.depthTexture;
  finish.uniforms.tBg.value = bgRaw;

  function renderMask() {
    const bg = scene.background, auto = renderer.shadowMap.autoUpdate;
    scene.background = null; scene.overrideMaterial = maskMat; renderer.shadowMap.autoUpdate = false;
    renderer.setRenderTarget(maskRT);
    renderer.clear();
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);
    scene.background = bg; scene.overrideMaterial = null; renderer.shadowMap.autoUpdate = auto;
  }

  return {
    composer, bloom, glow: hp.uniforms,
    render(seed = 0) {
      renderMask();
      finish.uniforms.uSeed.value = seed % 97;
      composer.render();
    },
  };
}
