import * as THREE from 'three';
import { G } from './globals';
import { GLSL_OCT } from './shaders';

// The sky is a full-screen triangle drawn first. It writes the far depth into
// the info buffer so the planet's silhouette gets an ink line, and paints a
// gradient around the local up, a posterised sun glow, flat sun and moon
// discs, stars, and a shell of posterised, outlined clouds that you ride under.

const VERT = /* glsl */ `
out vec2 vNdc;
void main() {
  vNdc = position.xy;
  gl_Position = vec4(position.xy, 1.0, 1.0);
}
`;

const FRAG = /* glsl */ `
${GLSL_OCT}
layout(location = 0) out vec4 gColor;
layout(location = 1) out vec4 gInfo;
in vec2 vNdc;
uniform mat4 uCamMatrix;
uniform vec2 uTanHalf;
uniform vec3 uCamPos;
uniform vec3 uZenith;
uniform vec3 uHorizon;
uniform vec3 uLower;
uniform vec3 uSunSky;
uniform vec3 uMoonSky;
uniform vec3 uSunDisc;
uniform vec3 uSunGlow;
uniform float uGlowAmt;
uniform float uSunUp;
uniform float uStars;
uniform float uNightSky;
uniform vec3 uCloudLit;
uniform vec3 uCloudShade;
uniform vec3 uCloudLine;
uniform float uCloudAmt;
uniform float uBankAmt;
uniform float uHorizonDip;
uniform float uCloudCover2;
uniform vec3 uCloudDrift;
uniform sampler3D uNoise;
uniform float uTime;
uniform float uPlanetR;

float hash13(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.zyx + 31.32);
  return fract((p.x + p.y) * p.z);
}

void main() {
  vec3 rd = normalize(mat3(uCamMatrix) * vec3(vNdc * uTanHalf, -1.0));
  vec3 up = normalize(uCamPos);
  float e0 = dot(rd, up);
  // on a planet this small the land horizon sits a little below horizontal:
  // measure elevation from there so the haze and cloud bank rest on it
  // (nearby hills usually hold it well above the sea-level dip)
  float e = (e0 + uHorizonDip) / (1.0 + uHorizonDip);

  // painted gradient: cream horizon to blue zenith, a slightly different
  // lower sky below the planet's limb
  float t = clamp(e, 0.0, 1.0);
  vec3 col = mix(uHorizon, uZenith, smoothstep(0.0, 0.45, pow(t, 0.85)));
  // a thin, brighter haze band hugging the horizon
  col = mix(col, mix(uHorizon, vec3(1.0, 0.97, 0.9), 0.4), (1.0 - smoothstep(0.0, 0.035, abs(e - 0.004))) * 0.55);
  col = mix(col, uLower, smoothstep(0.0, -0.45, e));

  // posterised sun glow: three soft rings
  float sd = dot(rd, uSunSky);
  float g = smoothstep(0.55, 1.0, sd);
  float rings = smoothstep(0.2, 0.24, g) * 0.35 + smoothstep(0.5, 0.54, g) * 0.35 + smoothstep(0.8, 0.83, g) * 0.3;
  col = mix(col, uSunGlow, rings * uGlowAmt * smoothstep(-0.35, 0.05, e + 0.1));

  // stars
  if (uStars > 0.001) {
    vec3 p = rd * 95.0;
    vec3 cell = floor(p);
    float h = hash13(cell);
    if (h > 0.9) {
      vec3 off = vec3(hash13(cell + 1.7), hash13(cell + 3.1), hash13(cell + 5.3)) - 0.5;
      float d = length(fract(p) - 0.5 - off * 0.55);
      float size = mix(0.05, 0.14, hash13(cell + 9.2));
      float tw = 0.65 + 0.35 * sin(uTime * (1.5 + h * 4.0) + h * 61.0);
      float s = smoothstep(size, size * 0.35, d) * tw;
      col = mix(col, vec3(1.0, 0.96, 0.84), s * uStars * smoothstep(-0.02, 0.12, e));
    }
  }

  // sun disc with a darker ring, moon with a crescent
  float sunR = 0.9986;
  float sunMask = smoothstep(sunR - 0.00025, sunR + 0.00025, sd);
  float sunRing = smoothstep(sunR - 0.0012, sunR - 0.0009, sd) * (1.0 - sunMask);
  float horizonCut = smoothstep(-0.02, 0.0, e);
  col = mix(col, uSunGlow * 0.9 + uSunDisc * 0.1, sunRing * 0.6 * horizonCut);
  col = mix(col, uSunDisc, sunMask * horizonCut);

  float md = dot(rd, uMoonSky);
  float moonR = 0.99905;
  float moonMask = smoothstep(moonR - 0.0002, moonR + 0.0002, md);
  if (moonMask > 0.0) {
    vec3 side = normalize(uSunSky - uMoonSky * dot(uSunSky, uMoonSky) + vec3(1e-4));
    vec3 q = rd - uMoonSky * md;
    float lit = smoothstep(-0.012, -0.006, dot(q, side) - 0.004);
    vec3 mcol = mix(vec3(0.45, 0.48, 0.66), vec3(1.0, 0.97, 0.88), lit);
    col = mix(col, mcol, moonMask * uNightSky * horizonCut);
  }

  // painted cumulus bank around the horizon: a union of discs in
  // (azimuth, elevation), lit on the sun side, with a crisp ink outline
  {
    vec3 E = cross(vec3(0.0, 1.0, 0.0), up);
    if (dot(E, E) < 1e-4) E = vec3(1.0, 0.0, 0.0);
    E = normalize(E);
    vec3 Nn = cross(up, E);
    float az = atan(dot(rd, Nn), dot(rd, E));
    float x = az * 5.5704; // cell space: exactly 35 cells round the horizon
    float cell = floor(x);
    float best = 1e3;
    vec2 bestC = vec2(0.0);
    float bestR = 1.0;
    for (int k = -2; k <= 2; k++) {
      float c = cell + float(k);
      float cw = mod(c, 35.0);
      float h1 = hash13(vec3(cw, 1.3, 7.1));
      float h2 = hash13(vec3(cw, 4.7, 2.9));
      float h3 = hash13(vec3(cw, 8.1, 5.3));
      // banks come and go round the horizon
      float bank = smoothstep(0.25, 0.6, hash13(vec3(floor(cw / 4.0), 2.2, 9.9)));
      float r = mix(0.35, 0.95, h1) * bank;
      vec2 ctr = vec2(c + 0.5 + (h2 - 0.5) * 0.6, (mix(-0.2, 0.35, h3) * bank) );
      vec2 p = vec2(x, e * 5.5 * 2.2) - ctr;
      float d = length(p) - r;
      if (d < best) { best = d; bestC = ctr; bestR = r; }
    }
    // flat base just above the horizon
    float base = e * 5.5 * 2.2 + 0.05;
    float body = max(best, -base);
    float aa = max(fwidth(body), 1e-4) * 0.9;
    float inside = 1.0 - smoothstep(-aa, aa, body);
    if (inside > 0.001) {
      vec2 sun2 = normalize(vec2(atan(dot(uSunSky, Nn), dot(uSunSky, E)) * 5.5704 - x, max(dot(uSunSky, up), -0.2) * 12.0) + vec2(1e-4));
      // lit where a copy of the disc nudged toward the sun still covers:
      // a crescent of shade on the far side, not a straight cut
      vec2 q = vec2(x, e * 5.5 * 2.2) - bestC;
      float dl = length(q - sun2 * bestR * 0.32) - bestR * 0.98;
      float la = max(fwidth(dl), 1e-4);
      float litK = 1.0 - smoothstep(-la, la, dl);
      vec3 cc = mix(uCloudShade, uCloudLit, litK);
      // sits back in the haze a little
      cc = mix(cc, uHorizon, 0.22);
      float line = 1.0 - smoothstep(aa * 0.8, aa * 2.2, abs(body));
      col = mix(col, cc, inside * uBankAmt);
      col = mix(col, uCloudLine, line * 0.7 * uBankAmt * smoothstep(-0.01, 0.0, e));
    }
  }

  // cloud shell around the planet
  if (uCloudAmt > 0.001) {
    float Rc = uPlanetR + 250.0;
    float b = dot(uCamPos, rd);
    float c = dot(uCamPos, uCamPos) - Rc * Rc;
    float disc = b * b - c;
    if (disc > 0.0) {
      float tt = -b + sqrt(disc);
      if (tt > 0.0) {
        vec3 H = uCamPos + rd * tt;
        vec3 q = H * 0.0042 + uCloudDrift;
        float n = texture(uNoise, q).a;
        n += (texture(uNoise, q * 3.1 + 0.27).r - 0.5) * 0.16;
        float aa = max(fwidth(n), 1e-4);
        float body = smoothstep(uCloudCover2 - aa * 0.6, uCloudCover2 + aa * 0.6, n);
        // lit side faces the sun: compare with a sample shifted toward it
        float n2 = texture(uNoise, q + uSunSky * 0.035).a;
        float ls = n - n2 + 0.01;
        float la = max(fwidth(ls), 1e-4);
        float litSide = smoothstep(-la, la, ls);
        // thick cores get a third, brighter tone
        float core = smoothstep(uCloudCover2 + 0.09 - aa, uCloudCover2 + 0.09 + aa, n);
        vec3 cc = mix(uCloudShade, uCloudLit, litSide);
        cc = mix(cc, mix(uCloudLit, vec3(1.0), 0.25), core * litSide * 0.5);
        float line = 1.0 - smoothstep(aa * 0.6, aa * 1.5, abs(n - uCloudCover2));
        float fadeH = smoothstep(0.0, 0.16, e) * uCloudAmt;
        col = mix(col, cc, body * fadeH);
        col = mix(col, uCloudLine, line * fadeH * 0.75);
      }
    }
  }

  gColor = vec4(col, 0.0);
  gInfo = vec4(0.0, 0.0, 60000.0, 0.0);
}
`;

export class Sky {
  mesh: THREE.Mesh;
  mat: THREE.ShaderMaterial;
  constructor() {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    this.mat = new THREE.ShaderMaterial({
      name: 'sky',
      glslVersion: THREE.GLSL3,
      vertexShader: VERT,
      fragmentShader: FRAG,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        uCamMatrix: { value: new THREE.Matrix4() },
        uTanHalf: { value: new THREE.Vector2(1, 1) },
        uCamPos: { value: new THREE.Vector3() },
        uZenith: { value: new THREE.Vector3() },
        uHorizon: { value: new THREE.Vector3() },
        uLower: { value: new THREE.Vector3() },
        uSunSky: { value: new THREE.Vector3(0, 1, 0) },
        uMoonSky: { value: new THREE.Vector3(0, 1, 0) },
        uSunDisc: { value: new THREE.Vector3(1, 1, 1) },
        uSunGlow: { value: new THREE.Vector3(1, 1, 1) },
        uGlowAmt: { value: 0.3 },
        uSunUp: { value: 1 },
        uStars: { value: 0 },
        uNightSky: { value: 0 },
        uCloudLit: { value: new THREE.Vector3(1, 1, 1) },
        uCloudShade: { value: new THREE.Vector3(0.8, 0.8, 0.9) },
        uCloudLine: { value: new THREE.Vector3(0.4, 0.4, 0.5) },
        uCloudAmt: { value: 1 },
        uBankAmt: { value: 1 },
        uHorizonDip: { value: 0.07 },
        uCloudCover2: { value: 0.58 },
        uCloudDrift: { value: new THREE.Vector3() },
        uNoise: G.uNoise,
        uTime: G.uTime,
        uPlanetR: G.uPlanetR,
      },
    });
    this.mesh = new THREE.Mesh(geo, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -1000;
    this.mesh.name = 'sky';
  }

  update(camera: THREE.PerspectiveCamera) {
    const u = this.mat.uniforms;
    u.uCamMatrix.value.copy(camera.matrixWorld);
    const ty = Math.tan((camera.fov * Math.PI) / 360);
    u.uTanHalf.value.set(ty * camera.aspect, ty);
    camera.getWorldPosition(u.uCamPos.value);
  }
}
