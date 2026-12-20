import * as THREE from 'three';
import { G } from '../render/globals';
import { GLSL_GLOBALS, GLSL_LIGHTING, GLSL_OCT } from '../render/shaders';
import { P } from '../render/palette';
import { R } from './planet';
import { RF, SHOULDER, type Road } from './road';

// The road ribbon: asphalt, shoulders and a skirt that dips into the terrain
// to hide seams. Markings are drawn in the shader from (lateral, along)
// coordinates, so they stay crisp at any distance.

const SKIRT = 1.6;

export function buildRoadGeometry(road: Road, skirt = true): THREE.BufferGeometry {
  const n = road.n;
  // lateral stations: skirt, shoulder edge, asphalt edge, centre, ...
  // (the collision copy has no skirts: only the drivable surface)
  const cols = skirt ? 9 : 7;
  const pos = new Float32Array(n * cols * 3);
  const nor = new Float32Array(n * cols * 3);
  const uvs = new Float32Array(n * cols * 2);
  const style = new Float32Array(n * cols);
  const halfw = new Float32Array(n * cols);
  const p = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    const hw = road.halfW[i];
    const fl = road.flags[i];
    const bridge = (fl & RF.BRIDGE) !== 0;
    const usAll = [-(hw + SHOULDER + SKIRT), -(hw + SHOULDER), -hw, -hw * 0.5, 0, hw * 0.5, hw, hw + SHOULDER, hw + SHOULDER + SKIRT];
    const us = skirt ? usAll : usAll.slice(1, 8);
    const d = road.dir[i], l = road.left[i];
    const tb = Math.tan(road.bank[i]);
    let st = 0;
    const z = road.zone[i];
    if (fl & RF.TOWN) st = 2;
    else if (z === 1) st = 1;
    else if (z === 2) st = 3;
    else if (z === 4) st = 4;
    for (let c = 0; c < cols; c++) {
      const u = us[c];
      const au = Math.abs(u);
      let hh = road.h[i] + Math.max(-hw - SHOULDER, Math.min(hw + SHOULDER, u)) * tb;
      if (au > hw + 0.01) hh -= 0.05 + (au - hw) * 0.03;
      if (au > hw + SHOULDER + 0.01) hh -= bridge ? 0.6 : 1.1;
      p.copy(d).multiplyScalar(R).addScaledVector(l, bridge && au > hw + SHOULDER + 0.01 ? Math.sign(u) * (hw + SHOULDER) : u).normalize().multiplyScalar(R + hh);
      const o = (i * cols + c) * 3;
      pos[o] = p.x;
      pos[o + 1] = p.y;
      pos[o + 2] = p.z;
      uvs[(i * cols + c) * 2] = u;
      uvs[(i * cols + c) * 2 + 1] = i * (road.length / n);
      style[i * cols + c] = st;
      halfw[i * cols + c] = hw;
    }
  }
  const idx: number[] = [];
  for (let i = 0; i < n; i++) {
    const i1 = (i + 1) % n;
    if (road.flags[i] & RF.GAP || road.flags[i1] & RF.GAP) continue;
    for (let c = 0; c + 1 < cols; c++) {
      const a = i * cols + c, b = i * cols + c + 1, cc = i1 * cols + c + 1, dd = i1 * cols + c;
      idx.push(a, cc, b, a, dd, cc);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aRoad', new THREE.BufferAttribute(uvs, 2));
  geo.setAttribute('aStyle', new THREE.BufferAttribute(style, 1));
  geo.setAttribute('aHalfW', new THREE.BufferAttribute(halfw, 1));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  // orient: normals must point away from the centre
  const nrm = geo.getAttribute('normal') as THREE.BufferAttribute;
  const q = new THREE.Vector3(), m = new THREE.Vector3();
  q.fromBufferAttribute(geo.getAttribute('position') as THREE.BufferAttribute, 4);
  m.fromBufferAttribute(nrm, 4);
  if (m.dot(q) < 0) {
    const arr = geo.getIndex()!.array as Uint32Array;
    for (let k = 0; k < arr.length; k += 3) {
      const t = arr[k + 1];
      arr[k + 1] = arr[k + 2];
      arr[k + 2] = t;
    }
    geo.computeVertexNormals();
  }
  void nor;
  geo.computeBoundingSphere();
  return geo;
}

const ROAD_VERT = /* glsl */ `
${GLSL_GLOBALS}
in vec2 aRoad;
in float aStyle;
in float aHalfW;
out vec3 vWorldPos;
out vec3 vNormalW;
out float vDepth;
out vec2 vRoad;
out float vStyle;
out float vHalfW;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldPos = wp.xyz;
  vNormalW = normalize(mat3(modelMatrix) * normal);
  vec4 mv = viewMatrix * wp;
  vDepth = -mv.z;
  vRoad = aRoad;
  vStyle = aStyle;
  vHalfW = aHalfW;
  gl_Position = projectionMatrix * mv;
}
`;

const ROAD_FRAG = /* glsl */ `
${GLSL_GLOBALS}
${GLSL_OCT}
${GLSL_LIGHTING}
layout(location = 0) out vec4 gColor;
layout(location = 1) out vec4 gInfo;
in vec3 vWorldPos;
in vec3 vNormalW;
in float vDepth;
in vec2 vRoad;
in float vStyle;
in float vHalfW;
uniform float uShoulder;

vec3 palLit(int i) { return texelFetch(uPalette, ivec2(i, 0), 0).rgb; }
vec3 palShade(int i) { return texelFetch(uPalette, ivec2(i, 1), 0).rgb; }

float band(float x, float c, float hw) {
  float aa = fwidth(x) * 0.75 + 1e-4;
  return smoothstep(c - hw - aa, c - hw + aa, x) * (1.0 - smoothstep(c + hw - aa, c + hw + aa, x));
}

void main() {
  vec3 N = normalize(vNormalW);
  float u = vRoad.x, s = vRoad.y, au = abs(u);
  float hw = vHalfW;
  int st = int(vStyle + 0.5);
  vec4 nz = texture(uNoise, vWorldPos * 0.08);
  vec4 nz2 = texture(uNoise, vWorldPos * 0.21 + 0.5);
  vec3 lit, sh;
  float noiseAmt = 0.5;
  float ink = 1.0;
  if (au <= hw) {
    lit = palLit(${P.asphalt});
    sh = palShade(${P.asphalt});
    // repaired patches: crisp blotches
    // (sparse, in clusters, and close to the asphalt tone)
    float patchv = 1.0 - smoothstep(0.17, 0.18, nz.b);
    patchv *= smoothstep(0.52, 0.56, texture(uNoise, vWorldPos * 0.017 + 0.31).r);
    vec3 pl = palLit(${P.asphaltPatch}), ps = palShade(${P.asphaltPatch});
    lit = mix(lit, pl, patchv * 0.55);
    sh = mix(sh, ps, patchv * 0.55);
    // worn wheel tracks, lighter
    float track = 1.0 - smoothstep(0.25, 0.75, abs(au - hw * 0.5));
    lit *= 1.0 + 0.05 * track * step(0.45, nz2.r);
    // markings
    float wear = smoothstep(0.32, 0.36, nz2.g + nz.r * 0.3);
    float paint = 0.0;
    vec3 paintCol = palLit(${P.paintWhite});
    if (st == 0 || st == 4) {
      paint += band(au, hw - 0.32, 0.075);
      paint += band(au, 0.0, 0.07) * step(fract(s / 9.0), 0.42);
    } else if (st == 1) {
      paint += band(au, hw - 0.3, 0.07);
      float yl = band(au, 0.13, 0.055);
      lit = mix(lit, palLit(${P.paintYellow}), yl * wear);
      sh = mix(sh, palShade(${P.paintYellow}), yl * wear);
    } else if (st == 3) {
      paint += band(au, 0.0, 0.06) * step(fract(s / 6.0), 0.35) * 0.85;
    } else if (st == 2) {
      paint += band(au, hw - 0.25, 0.06) * 0.6 * step(0.5, nz.g);
    }
    paint *= wear;
    lit = mix(lit, paintCol, paint);
    sh = mix(sh, palShade(${P.paintWhite}), paint);
    noiseAmt = 0.45;
  } else if (au <= hw + uShoulder) {
    if (st == 2) {
      // town: a concrete gutter under the kerb
      lit = palLit(${P.concreteDark});
      sh = palShade(${P.concreteDark});
      noiseAmt = 0.8;
    } else {
      lit = palLit(${P.shoulder});
      sh = palShade(${P.shoulder});
      // gravel speckle
      float g = step(0.72, nz2.b);
      lit *= 1.0 - g * 0.08;
      noiseAmt = 0.9;
    }
  } else {
    lit = palLit(${P.dirt});
    sh = palShade(${P.dirt});
    noiseAmt = 1.0;
  }
  vec4 params = vec4(0.0, noiseAmt, ink, 0.0);
  vec3 col = inkShade(N, vWorldPos, lit, sh, params, lit);
  gColor = vec4(col, ink);
  vec3 nV = normalize((viewMatrix * vec4(N, 0.0)).xyz);
  gInfo = vec4(octEncode(nV), vDepth, 0.73);
}
`;

export function roadMaterial() {
  return new THREE.ShaderMaterial({
    name: 'road',
    glslVersion: THREE.GLSL3,
    vertexShader: ROAD_VERT,
    fragmentShader: ROAD_FRAG,
    uniforms: { ...G, uShoulder: { value: SHOULDER }, uObjSalt: { value: 0.73 } },
  });
}
