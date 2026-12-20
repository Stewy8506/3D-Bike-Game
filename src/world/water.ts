import * as THREE from 'three';
import { G } from '../render/globals';
import { GLSL_GLOBALS, GLSL_LIGHTING, GLSL_OCT } from '../render/shaders';
import { R, SEA, LAKE, rawHeight, RIVER_PTS } from './planet';
import { cubeDir } from './terrain';
import { dirFromLatLon } from '../geo/frame';
import { hex } from '../core/math';

// Water: the southern sea, the pass lake and the river. Its own noise shader:
// posterised depth bands (shallow turquoise to deep teal), a crisp animated
// foam line at the shore, drifting ripple glints, flow streaks on the river.

const WATER_VERT = /* glsl */ `
${GLSL_GLOBALS}
in float aDepth;
in vec2 aFlow;
out vec3 vWorldPos;
out vec3 vNormalW;
out float vDepth;
out float vWDepth;
out vec2 vFlow;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldPos = wp.xyz;
  vNormalW = normalize(wp.xyz);
  vec4 mv = viewMatrix * wp;
  vDepth = -mv.z;
  vWDepth = aDepth;
  vFlow = aFlow;
  gl_Position = projectionMatrix * mv;
}
`;

const WATER_FRAG = /* glsl */ `
${GLSL_GLOBALS}
${GLSL_OCT}
${GLSL_LIGHTING}
layout(location = 0) out vec4 gColor;
layout(location = 1) out vec4 gInfo;
in vec3 vWorldPos;
in vec3 vNormalW;
in float vDepth;
in float vWDepth;
in vec2 vFlow;
uniform vec3 uDeep;
uniform vec3 uMid;
uniform vec3 uShallow;
uniform vec3 uFoam;
uniform float uRiver;
uniform float uId;

void main() {
  vec3 N = normalize(vNormalW);
  vec3 p = vWorldPos;
  float t = uTime;
  vec4 n1 = texture(uNoise, p * 0.05 + vec3(t * 0.012, 0.0, t * 0.009));
  vec4 n2 = texture(uNoise, p * 0.13 - vec3(t * 0.02, t * 0.01, 0.0));
  float d = vWDepth + (n1.r - 0.5) * 0.9;
  // flowing water: streaks along the flow direction
  float streak = 0.0;
  if (uRiver > 0.5) {
    vec4 nf = texture(uNoise, vec3(vFlow.x * 0.25, vFlow.y * 0.05 - t * 0.35, 0.3));
    streak = smoothstep(0.62, 0.66, nf.g);
  }
  float aaD = fwidth(d) + 1e-3;
  vec3 col = uDeep;
  col = mix(col, uMid, smoothstep(2.6 - aaD, 2.6 + aaD, -d + 5.0));
  col = mix(col, uShallow, smoothstep(1.3 - aaD, 1.3 + aaD, -d + 2.6));
  // shore foam: a crisp line that breathes
  float foamEdge = 0.45 + 0.25 * sin(t * 1.3 + n1.g * 6.0);
  float foam = 1.0 - smoothstep(foamEdge - aaD, foamEdge + aaD, d);
  float foam2 = band2(d, foamEdge + 0.55, 0.08 + 0.05 * n2.r, aaD) * step(0.45, n2.g);
  // ripple glints facing the sun
  vec3 V = normalize(cameraPosition - p);
  vec3 H = normalize(V + uSunDir);
  float spec = pow(max(dot(N, H), 0.0), 60.0);
  float glint = step(0.7, n2.b + spec * 1.6) * step(0.25, spec) * uSunVis;
  float lit = cloudShadow(p) * sampleShadow(p, N, dot(N, uSunDir));
  vec3 shade = col * uShadeTint * 0.82;
  vec3 c = mix(shade, col * uSunTint, mix(0.45, 1.0, lit) * uSunVis + (1.0 - uSunVis) * 0.35);
  c = mix(c, uFoam * mix(vec3(0.8, 0.85, 0.95), uSunTint, uSunVis), max(foam, foam2 * 0.8));
  c = mix(c, uFoam, streak * 0.55);
  c = mix(c, vec3(1.0, 0.97, 0.9) * uSunTint, glint * 0.85);
  c += headlight(p, N) * 0.6 * col;
  gColor = vec4(c, 0.35);
  vec3 nV = normalize((viewMatrix * vec4(N, 0.0)).xyz);
  gInfo = vec4(octEncode(nV), vDepth, uId);
}
`;

// small helper injected before main (band with soft AA)
const WATER_FRAG_FULL = WATER_FRAG.replace(
  'void main() {',
  `float band2(float x, float c, float hw, float aa) {
  return smoothstep(c - hw - aa, c - hw + aa, x) * (1.0 - smoothstep(c + hw - aa, c + hw + aa, x));
}
void main() {`,
);

export function waterMaterial(kind: 'sea' | 'lake' | 'river') {
  const v = (h: number) => new THREE.Vector3(...hex(h));
  return new THREE.ShaderMaterial({
    name: 'water-' + kind,
    glslVersion: THREE.GLSL3,
    vertexShader: WATER_VERT,
    fragmentShader: WATER_FRAG_FULL,
    uniforms: {
      ...G,
      uDeep: { value: v(kind === 'sea' ? 0x1f7f8f : 0x2a8c8c) },
      uMid: { value: v(kind === 'lake' ? 0x2fb3b0 : 0x34a9ad) },
      uShallow: { value: v(kind === 'lake' ? 0x6ad8c6 : 0x7fd3c2) },
      uFoam: { value: v(0xfbf7ee) },
      uRiver: { value: kind === 'river' ? 1 : 0 },
      uId: { value: kind === 'sea' ? 0.91 : kind === 'lake' ? 0.92 : 0.93 },
      uObjSalt: { value: 0 },
    },
  });
}

/** The sea: a low-res sphere at sea level with depth per vertex. */
export function buildSea(heightAt: (d: THREE.Vector3) => number): THREE.Mesh {
  const S = 56;
  const pos: number[] = [], depth: number[] = [], flow: number[] = [], idx: number[] = [];
  const d = new THREE.Vector3();
  for (let face = 0; face < 6; face++) {
    const base = pos.length / 3;
    const keep: boolean[] = [];
    for (let j = 0; j <= S; j++)
      for (let i = 0; i <= S; i++) {
        cubeDir(face, (i / S) * 2 - 1, (j / S) * 2 - 1, d);
        const h = heightAt(d);
        pos.push(d.x * (R + SEA), d.y * (R + SEA), d.z * (R + SEA));
        depth.push(SEA - h);
        flow.push(0, 0);
        keep.push(h < SEA + 2.5);
      }
    for (let j = 0; j < S; j++)
      for (let i = 0; i < S; i++) {
        const a = base + j * (S + 1) + i;
        const ka = j * (S + 1) + i;
        if (!(keep[ka] || keep[ka + 1] || keep[ka + S + 1] || keep[ka + S + 2])) continue;
        idx.push(a, a + 1, a + S + 2, a, a + S + 2, a + S + 1);
      }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('aDepth', new THREE.Float32BufferAttribute(depth, 1));
  geo.setAttribute('aFlow', new THREE.Float32BufferAttribute(flow, 2));
  geo.setIndex(idx);
  orientOutward(geo);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  const m = new THREE.Mesh(geo, waterMaterial('sea'));
  m.name = 'sea';
  return m;
}

export function buildLake(heightAt: (d: THREE.Vector3) => number): THREE.Mesh {
  const c = dirFromLatLon(LAKE.lat, LAKE.lon);
  const up = c.clone();
  const east = new THREE.Vector3(0, 1, 0).cross(up).normalize();
  const north = up.clone().cross(east).normalize();
  const rings = 14, segs = 40;
  const rad = (LAKE.r * 1.25 * Math.PI) / 180;
  const pos: number[] = [], depth: number[] = [], flow: number[] = [], idx: number[] = [];
  const d = new THREE.Vector3();
  for (let r = 0; r <= rings; r++) {
    for (let s = 0; s < segs; s++) {
      const a = (s / segs) * Math.PI * 2;
      const rr = (r / rings) * rad;
      d.copy(up).multiplyScalar(Math.cos(rr)).addScaledVector(east, Math.sin(rr) * Math.cos(a)).addScaledVector(north, Math.sin(rr) * Math.sin(a)).normalize();
      pos.push(d.x * (R + LAKE.level), d.y * (R + LAKE.level), d.z * (R + LAKE.level));
      depth.push(LAKE.level - heightAt(d));
      flow.push(0, 0);
    }
  }
  for (let r = 0; r < rings; r++)
    for (let s = 0; s < segs; s++) {
      const a = r * segs + s, b = r * segs + ((s + 1) % segs);
      idx.push(a, b, b + segs, a, b + segs, a + segs);
    }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('aDepth', new THREE.Float32BufferAttribute(depth, 1));
  geo.setAttribute('aFlow', new THREE.Float32BufferAttribute(flow, 2));
  geo.setIndex(idx);
  orientOutward(geo);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  const m = new THREE.Mesh(geo, waterMaterial('lake'));
  m.name = 'lake';
  return m;
}

/** River ribbon following the channel bed downhill. */
export function buildRiver(heightAt: (d: THREE.Vector3) => number): THREE.Mesh {
  const ctrl = RIVER_PTS.map(([la, lo]) => dirFromLatLon(la, lo));
  const curve = new THREE.CatmullRomCurve3(ctrl, false, 'centripetal');
  const N = 220;
  const pts = curve.getPoints(N).map((p) => p.normalize());
  const pos: number[] = [], depth: number[] = [], flow: number[] = [], idx: number[] = [];
  const halfW = 4.2;
  let s = 0;
  let prevLevel = Infinity;
  const levels: number[] = [];
  for (let i = 0; i <= N; i++) {
    const bed = heightAt(pts[i]);
    let level = bed + 1.1;
    level = Math.min(level, prevLevel); // water only flows downhill
    if (i === 0) level = Math.min(level, LAKE.level);
    levels.push(level);
    prevLevel = level;
  }
  for (let i = 0; i <= N; i++) {
    const p = pts[i];
    const nx = pts[Math.min(N, i + 1)], pv = pts[Math.max(0, i - 1)];
    const f = nx.clone().sub(pv).normalize();
    const l = p.clone().cross(f).normalize();
    if (i > 0) s += pts[i].distanceTo(pts[i - 1]) * R;
    for (const side of [-1, 0, 1]) {
      const q = p.clone().multiplyScalar(R).addScaledVector(l, side * halfW).normalize();
      const lv = levels[i] - 0.1 * Math.abs(side);
      pos.push(q.x * (R + lv), q.y * (R + lv), q.z * (R + lv));
      depth.push(lv - heightAt(q) + (side === 0 ? 0.6 : 0));
      flow.push(side * halfW, s);
    }
  }
  for (let i = 0; i < N; i++)
    for (let k = 0; k < 2; k++) {
      const a = i * 3 + k, b = a + 1, c = a + 3, dd = a + 4;
      idx.push(a, c, b, b, c, dd);
    }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('aDepth', new THREE.Float32BufferAttribute(depth, 1));
  geo.setAttribute('aFlow', new THREE.Float32BufferAttribute(flow, 2));
  geo.setIndex(idx);
  orientOutward(geo);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  const m = new THREE.Mesh(geo, waterMaterial('river'));
  m.name = 'river';
  return m;
}

function orientOutward(geo: THREE.BufferGeometry) {
  const idx = geo.getIndex()!;
  const p = geo.getAttribute('position') as THREE.BufferAttribute;
  const arr = idx.array as Uint16Array | Uint32Array;
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (let i = 0; i < arr.length; i += 3) {
    a.fromBufferAttribute(p, arr[i]);
    b.fromBufferAttribute(p, arr[i + 1]);
    c.fromBufferAttribute(p, arr[i + 2]);
    const n = b.sub(a).cross(c.sub(a));
    if (n.dot(a) < 0) {
      const t = arr[i + 1];
      arr[i + 1] = arr[i + 2];
      arr[i + 2] = t;
    }
  }
  idx.needsUpdate = true;
}

export { rawHeight };
