import * as THREE from 'three';
import { clamp, smoothstep } from '../core/math';
import { R, rawHeight, heightParts, latLonOf } from './planet';
import { cutFill, roadLegs, type Road, type RoadIndex } from './road';
import { applyEarthworks } from './earthworks';

// The planet surface as a chunked cube-sphere. Each face is split into
// CHUNKS×CHUNKS meshes for frustum and horizon culling. Heights come from the
// authored height field with the road cut and filled in. Each vertex carries
// eight biome weights; the terrain shader picks the dominant one per fragment
// with a noise-perturbed vote, so biome edges are crisp painted shapes rather
// than gradients.

export const FACE_RES = 128;
export const CHUNKS = 4;

const FACES = [
  { n: [1, 0, 0], u: [0, 0, -1], v: [0, 1, 0] },
  { n: [-1, 0, 0], u: [0, 0, 1], v: [0, 1, 0] },
  { n: [0, 1, 0], u: [1, 0, 0], v: [0, 0, -1] },
  { n: [0, -1, 0], u: [1, 0, 0], v: [0, 0, 1] },
  { n: [0, 0, 1], u: [1, 0, 0], v: [0, 1, 0] },
  { n: [0, 0, -1], u: [-1, 0, 0], v: [0, 1, 0] },
];

export function cubeDir(face: number, a: number, b: number, out = new THREE.Vector3()) {
  const f = FACES[face];
  const ta = Math.tan((a * Math.PI) / 4), tb = Math.tan((b * Math.PI) / 4);
  return out
    .set(f.n[0] + f.u[0] * ta + f.v[0] * tb, f.n[1] + f.u[1] * ta + f.v[1] * tb, f.n[2] + f.u[2] * ta + f.v[2] * tb)
    .normalize();
}

export interface TerrainSample {
  h: number;
  raw: number;
  roadW: number;
  cut: number;
}

const _cand: number[] = [];

/** Height (above R) of the finished terrain at a unit direction. */
const _noLegs: ReturnType<typeof roadLegs> = [];
export function terrainAt(road: Road, index: RoadIndex, d: THREE.Vector3, maxDist = 40): TerrainSample {
  const parts = heightParts(d);
  const base = parts.base;
  index.candidates(d, maxDist + 2, _cand);
  const legs = _cand.length ? roadLegs(road, d, _cand, maxDist) : _noLegs;
  const cf = cutFill(road, base, legs, maxDist);
  // channels cut after the road has shaped the ground, but not into its verge
  const carve = parts.carve * (1 - cf.core * cf.core);
  const raw = base - parts.carve;
  return { h: applyEarthworks(d, cf.h - carve), raw, roadW: cf.w, cut: cf.cut };
}

function zoneWeights(lat: number, lon: number) {
  // smooth zone membership by longitude: town, ghat, pass, valley, plateau
  const L = ((lon % 360) + 360) % 360;
  const band = (a: number, b: number, f = 8) => {
    let x = L;
    if (b > 360 && x < a - 180) x += 360;
    return smoothstep(a - f, a + f, x) * (1 - smoothstep(b - f, b + f, x));
  };
  // the pass wraps over the top of the tea hill: high ground north of 45 deg
  const north = smoothstep(42, 48, lat);
  return {
    town: Math.max(band(330, 410), band(-30, 50)),
    ghat: band(50, 102) * (1 - north),
    pass: Math.max(band(102, 176), band(80, 176) * north),
    valley: band(176, 250),
    plateau: band(250, 330),
  };
}

export function biomeWeights(d: THREE.Vector3, h: number, slope: number, roadW: number, cut: number) {
  const { lat, lon } = latLonOf(d);
  const z = zoneWeights(lat, lon);
  const polar = smoothstep(52, 68, lat);
  const high = Math.max(z.pass, polar);
  const w = new Float32Array(8);
  // 0 grass, 1 lush, 2 dry, 3 soil, 4 rock, 5 scree, 6 snow, 7 sand
  w[0] = 0.8 * z.town + 0.45 * z.valley + 0.15;
  w[1] = 0.8 * z.ghat + 0.45 * z.valley + 0.2 * z.town;
  w[2] = 0.85 * z.plateau + 0.4 * high * smoothstep(18, 8, h);
  w[3] = 0.35 * z.plateau + 0.12 * z.town + (cut * (1 - high) * 1.1 + roadW * 0.25) * (1 - 0.9 * z.town);
  w[4] = smoothstep(0.62, 0.85, slope) * 1.2 + high * smoothstep(10, 19, h) * 0.75 + cut * high * 1.2;
  w[5] = high * smoothstep(6, 13, h) * 0.6;
  w[6] = high * smoothstep(19, 25, h) * 1.5 * (1 - smoothstep(0.7, 0.9, slope)) + polar * smoothstep(14, 20, h);
  w[7] = smoothstep(1.6, 0.4, h) * 1.4;
  void clamp;
  return w;
}

export interface TerrainChunk {
  mesh: THREE.Mesh;
  center: THREE.Vector3;
  /** max radius of any vertex (for horizon culling) */
  maxR: number;
  /** angular radius of the chunk footprint (radians) */
  ang: number;
}

/** Builds all terrain chunks. */
export function buildTerrain(road: Road, index: RoadIndex, material: THREE.Material): TerrainChunk[] {
  const chunks: TerrainChunk[] = [];
  const S = FACE_RES, CS = S / CHUNKS;
  const d = new THREE.Vector3();
  for (let face = 0; face < 6; face++) {
    for (let cy = 0; cy < CHUNKS; cy++) {
      for (let cx = 0; cx < CHUNKS; cx++) {
        const W = CS + 3; // one-vertex border for seamless normals
        const pos = new Float32Array(W * W * 3);
        const hs = new Float32Array(W * W);
        const rw = new Float32Array(W * W);
        const cuts = new Float32Array(W * W);
        for (let j = 0; j < W; j++) {
          for (let i = 0; i < W; i++) {
            const gi = cx * CS + i - 1, gj = cy * CS + j - 1;
            cubeDir(face, (gi / S) * 2 - 1, (gj / S) * 2 - 1, d);
            const t = terrainAt(road, index, d);
            const k = j * W + i;
            hs[k] = t.h;
            rw[k] = t.roadW;
            cuts[k] = t.cut;
            const rr = R + t.h;
            pos[k * 3] = d.x * rr;
            pos[k * 3 + 1] = d.y * rr;
            pos[k * 3 + 2] = d.z * rr;
          }
        }
        // inner grid (CS+1)^2 with normals from the bordered grid
        const V = CS + 1;
        const P = new Float32Array(V * V * 3);
        const N = new Float32Array(V * V * 3);
        const B0 = new Float32Array(V * V * 4);
        const B1 = new Float32Array(V * V * 4);
        const pal = new Float32Array(V * V);
        const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), e = new THREE.Vector3(), nn = new THREE.Vector3();
        let maxR = 0;
        const center = new THREE.Vector3();
        for (let j = 0; j < V; j++) {
          for (let i = 0; i < V; i++) {
            const k = (j + 1) * W + (i + 1);
            const o = j * V + i;
            P[o * 3] = pos[k * 3];
            P[o * 3 + 1] = pos[k * 3 + 1];
            P[o * 3 + 2] = pos[k * 3 + 2];
            a.fromArray(pos, (k - 1) * 3);
            b.fromArray(pos, (k + 1) * 3);
            c.fromArray(pos, (k - W) * 3);
            e.fromArray(pos, (k + W) * 3);
            nn.crossVectors(b.sub(a), e.sub(c)).normalize();
            const up = d.fromArray(pos, k * 3).normalize();
            if (nn.dot(up) < 0) nn.negate();
            N[o * 3] = nn.x;
            N[o * 3 + 1] = nn.y;
            N[o * 3 + 2] = nn.z;
            const slope = 1 - nn.dot(up);
            const w = biomeWeights(up, hs[k], Math.min(1, slope * 4), rw[k], cuts[k]);
            B0.set(w.subarray(0, 4), o * 4);
            B1.set(w.subarray(4, 8), o * 4);
            const rr = Math.hypot(P[o * 3], P[o * 3 + 1], P[o * 3 + 2]);
            maxR = Math.max(maxR, rr);
            center.x += P[o * 3]; center.y += P[o * 3 + 1]; center.z += P[o * 3 + 2];
          }
        }
        center.divideScalar(V * V);
        const idx: number[] = [];
        for (let j = 0; j < CS; j++)
          for (let i = 0; i < CS; i++) {
            const o = j * V + i;
            const A = o, Bq = o + 1, C = o + V, D = o + V + 1;
            // alternate the diagonal for a less regular look
            if ((i + j) % 2 === 0) idx.push(A, Bq, D, A, D, C);
            else idx.push(A, Bq, C, Bq, D, C);
          }
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(P, 3));
        geo.setAttribute('normal', new THREE.BufferAttribute(N, 3));
        geo.setAttribute('aB0', new THREE.BufferAttribute(B0, 4));
        geo.setAttribute('aB1', new THREE.BufferAttribute(B1, 4));
        geo.setAttribute('aPal', new THREE.BufferAttribute(pal, 1));
        geo.setIndex(idx);
        // make sure triangles face outward
        fixWinding(geo);
        geo.computeBoundingSphere();
        const mesh = new THREE.Mesh(geo, material);
        mesh.name = `terrain-${face}-${cx}-${cy}`;
        const cn = center.clone().normalize();
        let ang = 0;
        for (let o = 0; o < V * V; o += 7) {
          a.fromArray(P, o * 3).normalize();
          ang = Math.max(ang, Math.acos(clamp(a.dot(cn), -1, 1)));
        }
        chunks.push({ mesh, center: cn, maxR, ang });
      }
    }
  }
  return chunks;
}

function fixWinding(geo: THREE.BufferGeometry) {
  const idx = geo.getIndex()!;
  const p = geo.getAttribute('position') as THREE.BufferAttribute;
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  // test the first triangle; all share orientation within a face
  a.fromBufferAttribute(p, idx.getX(0));
  b.fromBufferAttribute(p, idx.getX(1));
  c.fromBufferAttribute(p, idx.getX(2));
  const n = b.clone().sub(a).cross(c.clone().sub(a));
  if (n.dot(a) < 0) {
    const arr = idx.array as unknown as number[];
    for (let i = 0; i < arr.length; i += 3) {
      const t = arr[i + 1];
      arr[i + 1] = arr[i + 2];
      arr[i + 2] = t;
    }
    idx.needsUpdate = true;
  }
}
