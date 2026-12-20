import * as THREE from 'three';
import { G } from './globals';
import { GLSL_OCT } from './shaders';
import { depthMaterial, SHADOW_LAYER } from './inkMaterial';
import { makeGrainTexture } from './noise';
import { gradeDay, gradeGolden, gradeNight, makeLUT } from './lut';
import type { Atmos } from './atmos';

// Scene pass into two targets (colour + info), a sun shadow map, and one
// full-screen composite that draws the ink, fog, grade, vignette and grain.

const POST_VERT = /* glsl */ `
out vec2 vUv;
void main() {
  vUv = position.xy * 0.5 + 0.5;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

const POST_FRAG = /* glsl */ `
${GLSL_OCT}
layout(location = 0) out vec4 fragColor;
in vec2 vUv;
uniform sampler2D tColor;
uniform sampler2D tInfo;
uniform sampler2D tGrain;
uniform sampler3D tLut0;
uniform sampler3D tLut1;
uniform sampler3D tLut2;
uniform vec3 uLutW;
uniform vec2 uRes;
uniform vec2 uTanHalf;
uniform float uLineW;
uniform vec3 uInk;
uniform vec3 uFogNear;
uniform vec3 uFogFar;
uniform vec4 uFog;
uniform float uFogMax;
uniform float uVignette;
uniform float uGrainAmt;
uniform float uFade;
uniform vec3 uFadeCol;
uniform int uDebug;

const vec2 DIRS[8] = vec2[8](
  vec2(1.0, 0.0), vec2(-1.0, 0.0), vec2(0.0, 1.0), vec2(0.0, -1.0),
  vec2(0.7071, 0.7071), vec2(-0.7071, 0.7071), vec2(0.7071, -0.7071), vec2(-0.7071, -0.7071)
);

vec3 viewPos(vec2 uv, float d) { return vec3((uv * 2.0 - 1.0) * uTanHalf * d, -d); }

vec3 lut(sampler3D l, vec3 c) {
  const float N = 32.0;
  return texture(l, c * ((N - 1.0) / N) + 0.5 / N).rgb;
}

void main() {
  vec4 c0 = texture(tColor, vUv);
  vec4 i0 = texture(tInfo, vUv);
  float d0 = i0.z;
  bool sky = d0 > 30000.0;
  vec3 col = c0.rgb;
  vec4 gr = texture(tGrain, gl_FragCoord.xy / 256.0);

  float edge = 0.0;
  if (!sky && c0.a > 0.001) {
    vec3 n0 = octDecode(i0.xy);
    vec3 P0 = viewPos(vUv, d0);
    float w = uLineW * mix(0.72, 1.3, gr.r) * mix(1.0, 0.5, smoothstep(18.0, 150.0, d0));
    vec2 px = w / uRes;
    for (int k = 0; k < 8; k++) {
      vec2 uvk = vUv + DIRS[k] * px;
      vec4 ik = texture(tInfo, uvk);
      float dk = ik.z;
      // silhouette: the neighbour lies behind this surface's plane
      vec3 Rk = vec3((uvk * 2.0 - 1.0) * uTanHalf, -1.0);
      float den = dot(n0, Rk);
      float expd = den < -0.06 ? dot(n0, P0) / den : d0 * 1.6;
      float dEdge = smoothstep(0.03, 0.075, (dk - expd) / d0);
      // crease: normals differ on the same surface patch
      float same = 1.0 - smoothstep(0.08, 0.2, abs(dk - d0) / d0);
      vec3 nk = octDecode(ik.xy);
      float nEdge = smoothstep(0.32, 0.5, 1.0 - dot(n0, nk)) * same * 0.8;
      // material / object change, drawn on the front side only
      float idDiff = step(0.0007, abs(ik.w - i0.w));
      float front = dk > d0 * 1.004 ? 1.0 : (abs(dk - d0) <= d0 * 0.004 ? step(ik.w, i0.w) : 0.0);
      float iEdge = idDiff * front * (dk > 30000.0 ? 0.0 : 1.0);
      edge = max(edge, max(dEdge, max(nEdge, iEdge)));
    }
    edge *= c0.a;
    edge *= mix(1.0, 0.3, smoothstep(45.0, 420.0, d0));
  }
  vec3 ink = mix(uInk, col * 0.4, 0.12);
  col = mix(col, ink, edge);

  if (!sky) {
    float fd = max(d0 - uFog.x, 0.0);
    float f = 1.0 - exp(-fd * uFog.y);
    vec3 fc = mix(uFogNear, uFogFar, smoothstep(uFog.z, uFog.w, d0));
    col = mix(col, fc, f * uFogMax);
  }

  col = clamp(col, 0.0, 1.0);
  vec3 graded = lut(tLut0, col) * uLutW.x + lut(tLut1, col) * uLutW.y + lut(tLut2, col) * uLutW.z;
  col = graded / max(uLutW.x + uLutW.y + uLutW.z, 1e-3);

  vec2 q = (vUv - 0.5) * vec2(uRes.x / uRes.y, 1.0);
  float v = smoothstep(1.15, 0.3, length(q));
  col = mix(col * vec3(0.86, 0.8, 0.88), col, mix(1.0 - uVignette, 1.0, v));
  col += (gr.g - 0.5) * uGrainAmt;
  col = mix(col, uFadeCol, uFade);

  if (uDebug == 1) col = c0.rgb;
  else if (uDebug == 2) col = sky ? vec3(0.0) : octDecode(i0.xy) * 0.5 + 0.5;
  else if (uDebug == 3) col = vec3(fract(d0 / 20.0));
  else if (uDebug == 4) col = vec3(fract(i0.w * 37.0), fract(i0.w * 91.0), fract(i0.w * 13.0));
  else if (uDebug == 5) col = vec3(1.0 - edge);
  fragColor = vec4(col, 1.0);
}
`;

export interface PipelineOptions {
  maxPixelRatio?: number;
  maxPixels?: number;
  shadowSize?: number;
}

export class Pipeline {
  renderer: THREE.WebGLRenderer;
  rt: THREE.WebGLRenderTarget;
  shadowRT: THREE.WebGLRenderTarget;
  shadowCam: THREE.OrthographicCamera;
  depthMat: THREE.ShaderMaterial;
  postScene = new THREE.Scene();
  postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  post: THREE.ShaderMaterial;
  width = 1;
  height = 1;
  pixelRatio = 1;
  shadowExtent = 55;
  shadowsEnabled = true;
  private opts: Required<PipelineOptions>;
  private tmp = new THREE.Vector3();
  private tmp2 = new THREE.Vector3();
  private bias = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);

  constructor(container: HTMLElement, opts: PipelineOptions = {}) {
    this.opts = { maxPixelRatio: 1.5, maxPixels: 2.6e6, shadowSize: 2048, ...opts };
    this.renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance', alpha: false });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.autoClear = false;
    container.appendChild(this.renderer.domElement);

    this.rt = new THREE.WebGLRenderTarget(4, 4, {
      count: 2,
      type: THREE.HalfFloatType,
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
      depthBuffer: true,
    });
    this.rt.textures[0].name = 'colour';
    this.rt.textures[1].name = 'info';

    const S = this.opts.shadowSize;
    const depthTex = new THREE.DepthTexture(S, S, THREE.UnsignedIntType);
    depthTex.format = THREE.DepthFormat;
    depthTex.compareFunction = THREE.LessEqualCompare;
    depthTex.minFilter = THREE.LinearFilter;
    depthTex.magFilter = THREE.LinearFilter;
    this.shadowRT = new THREE.WebGLRenderTarget(S, S, { depthTexture: depthTex, depthBuffer: true });
    this.shadowCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 320);
    this.shadowCam.layers.set(SHADOW_LAYER);
    this.depthMat = depthMaterial();
    G.uShadowMap.value = depthTex;
    G.uShadowTexel.value = 1 / S;

    this.post = new THREE.ShaderMaterial({
      name: 'composite',
      glslVersion: THREE.GLSL3,
      vertexShader: POST_VERT,
      fragmentShader: POST_FRAG,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        tColor: { value: this.rt.textures[0] },
        tInfo: { value: this.rt.textures[1] },
        tGrain: { value: makeGrainTexture() },
        tLut0: { value: makeLUT(gradeDay) },
        tLut1: { value: makeLUT(gradeGolden) },
        tLut2: { value: makeLUT(gradeNight) },
        uLutW: { value: new THREE.Vector3(1, 0, 0) },
        uRes: { value: new THREE.Vector2(1, 1) },
        uTanHalf: { value: new THREE.Vector2(1, 1) },
        uLineW: { value: 1.6 },
        uInk: { value: new THREE.Vector3(0.23, 0.15, 0.19) },
        uFogNear: { value: new THREE.Vector3(0.9, 0.9, 0.85) },
        uFogFar: { value: new THREE.Vector3(0.85, 0.9, 0.92) },
        uFog: { value: new THREE.Vector4(18, 0.006, 40, 260) },
        uFogMax: { value: 0.85 },
        uVignette: { value: 0.22 },
        uGrainAmt: { value: 0.022 },
        uFade: { value: 0 },
        uFadeCol: { value: new THREE.Vector3(0.95, 0.9, 0.82) },
        uDebug: { value: 0 },
      },
    });
    const tri = new THREE.BufferGeometry();
    tri.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    const quad = new THREE.Mesh(tri, this.post);
    quad.frustumCulled = false;
    this.postScene.add(quad);

    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  /** Adaptive resolution scale (0.6..1), driven by measured frame time. */
  quality = 1;
  private slow = 0;
  private fast = 0;
  adapt(dt: number) {
    if (dt <= 0 || dt > 0.25) return; // paused, or a tab switch hiccup
    if (dt > 1 / 42) { this.slow += dt; this.fast = 0; }
    else if (dt < 1 / 58) { this.fast += dt; this.slow = Math.max(0, this.slow - dt); }
    if (this.slow > 1.6 && this.quality > 0.61) {
      this.quality = Math.max(0.6, this.quality - 0.1);
      this.slow = 0;
      this.resize();
    } else if (this.fast > 8 && this.quality < 1) {
      this.quality = Math.min(1, this.quality + 0.1);
      this.fast = 0;
      this.resize();
    }
  }

  resize() {
    const cssW = window.innerWidth, cssH = window.innerHeight;
    let pr = Math.min(window.devicePixelRatio || 1, this.opts.maxPixelRatio) * this.quality;
    const px = cssW * cssH * pr * pr;
    if (px > this.opts.maxPixels) pr *= Math.sqrt(this.opts.maxPixels / px);
    this.pixelRatio = pr;
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(cssW, cssH);
    this.width = Math.floor(cssW * pr);
    this.height = Math.floor(cssH * pr);
    this.rt.setSize(this.width, this.height);
    const u = this.post.uniforms;
    u.uRes.value.set(this.width, this.height);
    // ink width scales with screen height (about 1.7 px at 1080p)
    u.uLineW.value = Math.max(1.15, 1.75 * (this.height / 1080));
  }

  /** Places the sun's orthographic shadow camera around `focus`. */
  updateShadow(focus: THREE.Vector3, sunDir: THREE.Vector3, up: THREE.Vector3) {
    const cam = this.shadowCam;
    const E = this.shadowExtent;
    cam.left = -E;
    cam.right = E;
    cam.top = E;
    cam.bottom = -E;
    cam.near = 1;
    cam.far = 320;
    cam.updateProjectionMatrix();
    // build a light-space basis and snap the centre to whole texels
    const fwd = this.tmp.copy(sunDir).negate().normalize();
    const ref = Math.abs(fwd.dot(up)) > 0.95 ? this.tmp2.set(1, 0, 0) : this.tmp2.copy(up);
    const right = new THREE.Vector3().crossVectors(fwd, ref).normalize();
    const camUp = new THREE.Vector3().crossVectors(right, fwd).normalize();
    const texel = (2 * E) / this.opts.shadowSize;
    const cx = Math.round(focus.dot(right) / texel) * texel;
    const cy = Math.round(focus.dot(camUp) / texel) * texel;
    const cz = focus.dot(fwd);
    const center = new THREE.Vector3()
      .addScaledVector(right, cx)
      .addScaledVector(camUp, cy)
      .addScaledVector(fwd, cz);
    cam.position.copy(center).addScaledVector(fwd, -160);
    cam.up.copy(camUp);
    cam.lookAt(center);
    cam.updateMatrixWorld(true);
    G.uShadowMatrix.value.multiplyMatrices(this.bias, cam.projectionMatrix).multiply(cam.matrixWorldInverse);
    G.uShadowBias.value = 0.05 / (cam.far - cam.near);
    G.uShadowCenter.value.copy(focus);
  }

  applyAtmos(a: Atmos, fogScale = 1) {
    const u = this.post.uniforms;
    u.uInk.value.set(...a.ink);
    u.uFogNear.value.set(...a.fogNear);
    u.uFogFar.value.set(...a.fogFar);
    u.uFog.value.set(16, a.fogDensity * fogScale, 30, 220);
    u.uLutW.value.set(...a.lut);
  }

  render(scene: THREE.Scene, camera: THREE.PerspectiveCamera) {
    const r = this.renderer;
    // 1. sun shadow map
    if (this.shadowsEnabled) {
      G.uShadowOn.value = 1;
      scene.overrideMaterial = this.depthMat;
      r.setRenderTarget(this.shadowRT);
      r.clear(false, true, false);
      r.render(scene, this.shadowCam);
      scene.overrideMaterial = null;
    } else {
      G.uShadowOn.value = 0;
    }
    // 2. scene into colour + info
    r.setRenderTarget(this.rt);
    r.setClearColor(0x000000, 0);
    r.clear(true, true, false);
    r.render(scene, camera);
    // 3. composite to screen
    const ty = Math.tan((camera.fov * Math.PI) / 360);
    this.post.uniforms.uTanHalf.value.set(ty * camera.aspect, ty);
    r.setRenderTarget(null);
    r.render(this.postScene, this.postCam);
  }
}
