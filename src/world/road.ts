import * as THREE from 'three';
import { clamp, lerp, smoothstep } from '../core/math';
import { dirFromLatLon } from '../geo/frame';
import { R, rawHeight } from './planet';

// The road: a closed spline through authored control points (lat, lon),
// resampled every metre. Each sample knows its position, frame, height
// profile, banking, width, zone and flags. The terrain is cut and filled to
// it (see terrainHeight below).

export const DS = 1.0;

export const RF = {
  NONE: 0,
  BRIDGE: 1,
  TUNNEL: 2,
  TOWN: 4,
  GRAVEL: 8,
  CREST: 16,
  WALLS: 32,
  CUTTING: 64,
  /** inside a tunnel, past the portal: the ground cover is kept over the bore */
  TUNNEL_IN: 128,
  /** the deck is missing here: a gap to jump */
  GAP: 256,
} as const;

type CPTag = {
  z?: number;
  hour?: number;
  name?: string;
  w?: number;
  flags?: number;
  /** road height (m above R) at this control point */
  h?: number;
  /** structure span centred here: [flag bits, half-length in metres] */
  mark?: [number, number];
  /** flat building strip beyond the shoulder: [left, right] metres (town lots, quays) */
  strip?: [number, number];
};
type CP = [number, number, CPTag?];

/** [named point, offset, rise, run, flat, fall] in samples/metres */
const JUMPS: [string, number, number, number, number, number][] = [
  ['dhaba', 14, 1.5, 9, 7, 6],
  ['quarry', 14, 1.2, 8, 0, 7],
  ['quarry', 33, 1.7, 10, 9, 7],
  ['bridge', 28, 1.1, 8, 0, 8],
];

// Zones: 0 harbour town, 1 ghat & tea, 2 high pass, 3 pine valley, 4 plateau
export const ZONE_NAMES = ['Harbour Town', 'Ghat Road', 'High Pass', 'Pine Valley', 'Dry Plateau'];

/**
 * A hairpin on the sphere: arrive along latitude `latA` travelling toward
 * `lonApex` (side +1 = eastward, -1 = westward), swing round a semicircle and
 * leave along `latB`. Radius is half the leg spacing.
 */
function pin(latA: number, latB: number, lonApex: number, side: 1 | -1, hA: number, hB: number, tag?: CPTag): CP[] {
  const r = Math.abs(latB - latA) / 2;
  const latc = (latA + latB) / 2;
  const sgn = Math.sign(latB - latA);
  const k = 1 / Math.cos((latc * Math.PI) / 180);
  const lonc = lonApex - side * r * k;
  const out: CP[] = [];
  [-90, -45, 0, 45, 90].forEach((th, j) => {
    const t = (th * Math.PI) / 180;
    out.push([latc + sgn * r * Math.sin(t), lonc + side * r * k * Math.cos(t), { h: lerp(hA, hB, j / 4) }]);
  });
  if (tag) out[2] = [out[2][0], out[2][1], { ...tag, h: lerp(hA, hB, 0.5) }];
  return out;
}

// prettier-ignore
const CPS: CP[] = [
  // 1 harbour town: out of the garage, along the harbour front, up through the
  //   streets to the square, round the headland past the lighthouse
  [-6, 335, { z: 0, hour: 6.0, name: 'garage', flags: RF.TOWN, w: 3.0, h: 2.4, strip: [15, 9.5] }],
  [-8, 343, { h: 2.2, strip: [9.5, 5] }],
  [-9.6, 352, { name: 'harbour', h: 2.0, strip: [9.5, 3.6] }],
  [-9.8, 0, { h: 2.0 }],
  [-8.2, 6.5, { h: 2.4, strip: [9.5, 5] }],
  [-4.6, 10.5, { h: 3.6, strip: [9.5, 9] }],
  [-0.8, 14.5, { h: 5.2 }],
  [1.4, 20.5, { name: 'square', h: 6.2, strip: [15, 9] }],
  [0.6, 26.5, { h: 6.0, strip: [9, 8] }],
  [-2.6, 31.5, { h: 5.0, strip: [7, 5] }],
  [-5.2, 37.5, { name: 'lighthouse-view', h: 4.4, strip: [5, 4] }],
  [-3.6, 43.5, { flags: RF.NONE, w: 3.1, h: 3.8, strip: [0, 0] }],
  [0.2, 48.5, { h: 3.6 }],
  // 2 ghat road: five legs and four hairpins up the tea hill's south face
  [3.2, 54, { z: 1, hour: 8.4, w: 2.9, h: 3.8 }],
  [4.4, 66, { h: 4.4 }],
  [3.6, 78, { h: 5.4 }],
  ...pin(4, 13, 92, 1, 6.4, 8.4),
  [13.4, 80, { h: 9.6 }],
  [12.4, 68, { h: 10.8 }],
  ...pin(13, 22, 55, -1, 11.8, 13.4),
  [22.6, 66, { h: 14.6 }],
  [21.6, 78, { h: 15.8 }],
  ...pin(22, 31, 97.5, 1, 16.8, 18.4, { name: 'falls', mark: [RF.BRIDGE, 9] }),
  [31.4, 86, { h: 19.6 }],
  [30.6, 74, { h: 20.8 }],
  ...pin(31, 40, 57, -1, 21.8, 23.4),
  [40.4, 68, { h: 24.4 }],
  [40.8, 78, { name: 'tea-view', h: 25.2 }],
  [40.2, 90, { h: 25.8 }],
  // 3 high pass: two more hairpins up the massif, the pass, a tunnel
  [41.2, 102, { z: 2, hour: 11.6, w: 2.8, h: 26.6 }],
  ...pin(42, 50, 124, 1, 27.6, 29.6),
  [50.6, 112, { h: 31 }],
  ...pin(50, 58, 96, -1, 32, 34),
  [58.6, 110, { h: 35.2 }],
  [59.2, 124, { name: 'pass', h: 36.2 }],
  [58.4, 136, { h: 35.8 }],
  [56.6, 147, { name: 'tunnel', h: 34.6, mark: [RF.TUNNEL, 15] }],
  [54.6, 156, { h: 33 }],
  [51.6, 163.5, { name: 'lake-turn', h: 30.6 }],
  // 4 pine valley: down the river's west bank, over the truss bridge, past the
  //   lodge, then the broken bridge over the dry gully
  [47, 169, { z: 3, hour: 14.4, w: 3.0, h: 28.4 }],
  [41.5, 175, { h: 26.2 }],
  [35.4, 181, { h: 24 }],
  [29.6, 186.5, { h: 21.8 }],
  [25.6, 191.5, { h: 20 }],
  [23.2, 196.8, { name: 'bridge', h: 19, mark: [RF.BRIDGE, 13] }],
  [21.2, 202, { h: 18 }],
  [18.6, 207, { h: 16.6 }],
  [16.8, 213, { name: 'lodge', h: 15 }],
  [15, 220.5, { h: 13.2 }],
  [13.4, 228.5, { name: 'gully', h: 11.8, mark: [RF.BRIDGE, 15] }],
  [11, 236, { h: 10.6 }],
  [7.6, 243, { h: 9.8 }],
  // 5 dry plateau: rollers, the dhaba, the quarry, then down to the coast
  [4.6, 251, { z: 4, hour: 17.6, w: 3.2, h: 10 }],
  [2.4, 259, { name: 'crests', h: 10.6 }],
  [1, 268, { h: 11 }],
  [0, 276, { name: 'dhaba', h: 11.2 }],
  [-1, 284, { h: 11.2 }],
  [-3.4, 292, { name: 'quarry', h: 10.8 }],
  [-7, 300.5, { hour: 22.6, h: 9.6 }],
  [-11, 308, { h: 7.4 }],
  [-12.4, 316, { h: 5.4 }],
  [-10.6, 323.5, { h: 4 }],
  [-7.6, 329.5, { hour: 29.6, h: 3, strip: [5, 3] }],
];

export interface Road {
  n: number;
  length: number;
  dir: THREE.Vector3[];
  fwd: THREE.Vector3[];
  left: THREE.Vector3[];
  h: Float32Array;
  bank: Float32Array;
  halfW: Float32Array;
  curv: Float32Array;
  zone: Uint8Array;
  flags: Uint16Array;
  hour: Float32Array;
  /** flat building strip beyond the shoulder, per side (m) */
  stripL: Float32Array;
  stripR: Float32Array;
  named: Record<string, number>;
  zoneStart: number[];
}

/** Arc-length samples of the closed spline on the unit sphere. */
function sampleSpline(): { pts: THREE.Vector3[]; cpS: number[] } {
  const ctrl = CPS.map(([la, lo]) => dirFromLatLon(la, lo));
  const curve = new THREE.CatmullRomCurve3(ctrl, true, 'centripetal', 0.5);
  const K = 60;
  const dense = curve.getPoints(ctrl.length * K);
  dense.pop(); // closed: last == first
  dense.forEach((p) => p.normalize());
  // cumulative length on the sphere (metres)
  const cum = new Float64Array(dense.length + 1);
  for (let i = 0; i < dense.length; i++) {
    const a = dense[i], b = dense[(i + 1) % dense.length];
    cum[i + 1] = cum[i] + Math.acos(clamp(a.dot(b), -1, 1)) * R;
  }
  const L = cum[dense.length];
  const n = Math.round(L / DS);
  const pts: THREE.Vector3[] = [];
  let j = 0;
  for (let i = 0; i < n; i++) {
    const s = (i / n) * L;
    while (cum[j + 1] < s) j++;
    const t = (s - cum[j]) / (cum[j + 1] - cum[j] || 1);
    const a = dense[j], b = dense[(j + 1) % dense.length];
    pts.push(a.clone().lerp(b, t).normalize());
  }
  const cpS = ctrl.map((_, k) => (cum[k * K] / L) * n);
  return { pts, cpS };
}

function circularSmooth(src: Float32Array, sigma: number) {
  const n = src.length;
  const rad = Math.ceil(sigma * 2.5);
  const w: number[] = [];
  let ws = 0;
  for (let k = -rad; k <= rad; k++) {
    const v = Math.exp(-(k * k) / (2 * sigma * sigma));
    w.push(v);
    ws += v;
  }
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let acc = 0;
    for (let k = -rad; k <= rad; k++) acc += src[(i + k + n) % n] * w[k + rad];
    out[i] = acc / ws;
  }
  return out;
}

export function buildRoad(): Road {
  const { pts, cpS } = sampleSpline();
  const n = pts.length;
  const dir = pts;
  const fwd: THREE.Vector3[] = [];
  const left: THREE.Vector3[] = [];
  for (let i = 0; i < n; i++) {
    const a = dir[(i - 1 + n) % n], b = dir[(i + 1) % n];
    const f = b.clone().sub(a);
    f.addScaledVector(dir[i], -f.dot(dir[i])).normalize();
    fwd.push(f);
    left.push(new THREE.Vector3().crossVectors(dir[i], f).normalize());
  }
  // signed curvature (+ turning left), smoothed
  const curvRaw = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const f0 = fwd[(i - 2 + n) % n], f1 = fwd[(i + 2) % n];
    const ang = Math.acos(clamp(f0.dot(f1), -1, 1));
    const s = Math.sign(f1.dot(left[i]));
    curvRaw[i] = (s * ang) / (4 * DS);
  }
  const curv = circularSmooth(curvRaw, 3);

  // tags from control points
  const zone = new Uint8Array(n);
  const flags = new Uint16Array(n);
  const halfW = new Float32Array(n).fill(3.5);
  const hour = new Float32Array(n);
  const named: Record<string, number> = {};
  const zoneStart: number[] = [];
  const hourKeys: [number, number][] = [];
  const stripL = new Float32Array(n), stripR = new Float32Array(n);
  let curZone = 0, curFlags = 0, curW = 3.5;
  let curStrip: [number, number] = [0, 0];
  const cpTags = CPS.map((c, k) => ({ i: Math.round(cpS[k]) % n, tag: c[2] }));
  for (const { i, tag } of cpTags) {
    if (!tag) continue;
    if (tag.name) named[tag.name] = i;
    if (tag.hour !== undefined) hourKeys.push([i, tag.hour]);
    if (tag.z !== undefined) zoneStart[tag.z] = i;
  }
  for (let k = 0; k < cpTags.length; k++) {
    const { i: i0, tag } = cpTags[k];
    const i1 = k + 1 < cpTags.length ? cpTags[k + 1].i : n;
    if (tag?.z !== undefined) curZone = tag.z;
    if (tag?.flags !== undefined) curFlags = tag.flags;
    if (tag?.w !== undefined) curW = tag.w;
    if (tag?.strip !== undefined) curStrip = tag.strip;
    for (let i = i0; i < i1; i++) {
      zone[i] = curZone;
      flags[i] = curFlags;
      halfW[i] = curW;
      stripL[i] = curStrip[0];
      stripR[i] = curStrip[1];
    }
  }
  // the strip state wraps: samples before the first tagged CP inherit the last
  {
    const first = cpTags.find((c) => c.tag?.strip)?.i ?? 0;
    for (let i = 0; i < first; i++) {
      stripL[i] = curStrip[0];
      stripR[i] = curStrip[1];
    }
  }
  stripL.set(circularSmooth(stripL, 5));
  stripR.set(circularSmooth(stripR, 5));
  // hours: piecewise linear along progress, wrapping to the first key + 24
  hourKeys.sort((a, b) => a[0] - b[0]);
  for (let i = 0; i < n; i++) {
    let k = hourKeys.length - 1;
    for (let j = 0; j < hourKeys.length; j++) if (hourKeys[j][0] <= i) k = j;
    const [ia, ha] = hourKeys[k];
    const [ib0, hb0] = hourKeys[(k + 1) % hourKeys.length];
    const ib = k + 1 < hourKeys.length ? ib0 : ib0 + n;
    const hb = k + 1 < hourKeys.length ? hb0 : hb0 + 24;
    const ii = i < ia ? i + n : i;
    hour[i] = lerp(ha, hb, (ii - ia) / (ib - ia));
  }
  // smooth width changes
  const hw = circularSmooth(halfW, 6);
  halfW.set(hw);

  // --- height profile ---------------------------------------------------------
  // authored keys at control points, linear between them, then smoothed and
  // grade-limited; the terrain is shaped to the road, not the other way round
  const raw = new Float32Array(n);
  for (let i = 0; i < n; i++) raw[i] = rawHeight(dir[i]);
  const keys = cpTags.filter((c) => c.tag?.h !== undefined).map((c) => [c.i, c.tag!.h!] as [number, number]);
  keys.sort((a, b) => a[0] - b[0]);
  let h = new Float32Array(n);
  for (let k = 0; k < keys.length; k++) {
    const [ia, ha] = keys[k];
    const [ib0, hb] = keys[(k + 1) % keys.length];
    const ib = ib0 <= ia ? ib0 + n : ib0;
    for (let i = ia; i < ib; i++) h[i % n] = lerp(ha, hb, (i - ia) / (ib - ia));
  }
  h = circularSmooth(h, 7);
  const maxG = (i: number) => (zone[i] === 1 ? 0.13 : 0.11) * DS;
  for (let pass = 0; pass < 3; pass++) {
    for (let i = 1; i < n * 1.2; i++) {
      const a = (i - 1) % n, b = i % n;
      h[b] = clamp(h[b], h[a] - maxG(b), h[a] + maxG(b));
    }
    for (let i = n * 2; i > 0; i--) {
      const a = i % n, b = (i - 1) % n;
      h[b] = clamp(h[b], h[a] - maxG(b), h[a] + maxG(b));
    }
    h = circularSmooth(h, 2.5);
  }
  // --- authored features on the profile ------------------------------------------
  // plateau crests: three rollers on the long straight
  const crestAt = named.crests ?? 0;
  for (const [off, amp, len] of [[0, 1.6, 26], [46, 2.0, 24], [92, 2.4, 22]] as const) {
    const c = crestAt + off;
    for (let k = -len; k <= len; k++) {
      const i = (c + k + n) % n;
      const t = k / len;
      // smooth hump with a slightly sharper top
      const bump = amp * Math.pow(Math.cos((t * Math.PI) / 2), 2) * (1 + 0.25 * (1 - Math.abs(t)));
      h[i] += bump;
      if (Math.abs(t) < 0.4) flags[i] |= RF.CREST;
    }
  }

  // jumps: ramps built into the road profile. Each rises to a lip, holds a
  // flat table, then drops back to the road on a gentle landing slope.
  for (const [name, off, rise, run, flat, fall] of JUMPS) {
    const c = (named[name] ?? 0) + off;
    for (let k = -run; k <= flat + fall; k++) {
      const i = (c + k + n) % n;
      let v: number;
      if (k < 0) v = rise * Math.pow((k + run) / run, 1.7);
      else if (k <= flat) v = rise;
      else v = rise * (1 - smoothstep(0, 1, (k - flat) / fall));
      h[i] += v;
      flags[i] |= RF.CREST;
    }
  }
  // the broken bridge: a kicker onto the lip, a gap, a slightly lower far side
  {
    const g = named.gully;
    for (let k = -2; k <= 2; k++) flags[(g + k + n) % n] |= RF.GAP;
    for (let k = -10; k < -2; k++) h[(g + k + n) % n] += 1.15 * Math.pow((k + 10) / 8, 1.7);
    for (let k = 3; k <= 12; k++) h[(g + k) % n] -= 0.45 * (1 - smoothstep(0, 1, (k - 3) / 9));
  }
  // structures: authored spans (bridges, tunnels); rock cuttings where the
  // pass road digs into the hillside
  for (const { i, tag } of cpTags) {
    if (!tag?.mark) continue;
    const [bits, half] = tag.mark;
    for (let k = -Math.round(half / DS); k <= Math.round(half / DS); k++) flags[(i + k + n) % n] |= bits;
  }
  for (let i = 0; i < n; i++) {
    const d = h[i] - raw[i];
    if (-d > 2.5 && zone[i] === 2 && !(flags[i] & RF.TUNNEL)) flags[i] |= RF.CUTTING;
  }
  // tunnel interior: 3 m in from either portal
  for (let i = 0; i < n; i++) {
    let inside = true;
    for (let k = -3; k <= 3 && inside; k++) if (!(flags[(i + k + n) % n] & RF.TUNNEL)) inside = false;
    if (inside) flags[i] |= RF.TUNNEL_IN;
  }
  // tidy the cutting flags: no flicker
  {
    const on = new Uint8Array(n);
    for (let i = 0; i < n; i++) on[i] = flags[i] & RF.CUTTING ? 1 : 0;
    for (let i = 0; i < n; i++) {
      let c = 0;
      for (let k = -6; k <= 6; k++) c += on[(i + k + n) % n];
      if (c >= 7) flags[i] |= RF.CUTTING;
      else flags[i] &= ~RF.CUTTING;
    }
  }

  // banking into corners (inner edge lower), stronger where curves are tight
  const bank = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const k = curv[i];
    const b = clamp(-k * 2.2, -0.075, 0.075);
    bank[i] = flags[i] & (RF.BRIDGE | RF.TUNNEL) ? 0 : b;
  }
  const bankS = circularSmooth(bank, 5);

  return {
    n,
    length: n * DS,
    dir,
    fwd,
    left,
    h,
    bank: bankS,
    halfW,
    curv,
    zone,
    flags,
    hour,
    stripL,
    stripR,
    named,
    zoneStart,
  };
}

// ---------------------------------------------------------------------------
// Queries
// ---------------------------------------------------------------------------

export function roadPoint(road: Road, i: number, u = 0, lift = 0, out = new THREE.Vector3()) {
  const k = ((Math.round(i) % road.n) + road.n) % road.n;
  const d = road.dir[k], l = road.left[k];
  const hh = road.h[k] + u * Math.tan(road.bank[k]) + lift;
  return out.copy(d).multiplyScalar(R).addScaledVector(l, u).normalize().multiplyScalar(R + hh);
}

/** Continuous-index version of roadPoint (interpolates between samples). */
export function roadPointF(road: Road, s: number, u = 0, lift = 0, out = new THREE.Vector3()) {
  const n = road.n;
  const f = ((s % n) + n) % n;
  const i0 = Math.floor(f), i1 = (i0 + 1) % n, t = f - i0;
  const a = roadPoint(road, i0, u, lift, new THREE.Vector3());
  const b = roadPoint(road, i1, u, lift, new THREE.Vector3());
  return out.copy(a).lerp(b, t);
}

/** Spatial hash over road samples for nearest queries. */
export class RoadIndex {
  // a coarse 3D grid over the planet shell with integer keys; cells are big
  // enough that a 40 m query touches at most 3x3x3 of them
  private cell = 22;
  private map = new Map<number, number[]>();
  private static OFF = 64;
  constructor(public road: Road) {
    for (let i = 0; i < road.n; i++) {
      const d = road.dir[i];
      const key = this.key(Math.floor((d.x * R) / this.cell), Math.floor((d.y * R) / this.cell), Math.floor((d.z * R) / this.cell));
      let arr = this.map.get(key);
      if (!arr) this.map.set(key, (arr = []));
      arr.push(i);
    }
  }
  private key(x: number, y: number, z: number) {
    const o = RoadIndex.OFF;
    return ((x + o) * 128 + (y + o)) * 128 + (z + o);
  }
  /**
   * Candidate sample indices within `radius` metres of a world point (by
   * chord distance on the sphere), in ascending index order.
   */
  candidates(p: THREE.Vector3, radius: number, out: number[] = []) {
    out.length = 0;
    const inv = 1 / Math.hypot(p.x, p.y, p.z);
    const qx = p.x * inv, qy = p.y * inv, qz = p.z * inv;
    const c = this.cell, rr = Math.ceil(radius / c);
    const cx = Math.floor((qx * R) / c), cy = Math.floor((qy * R) / c), cz = Math.floor((qz * R) / c);
    const lim = 1 - (radius * radius) / (2 * R * R);
    const dir = this.road.dir;
    for (let x = -rr; x <= rr; x++)
      for (let y = -rr; y <= rr; y++)
        for (let z = -rr; z <= rr; z++) {
          const arr = this.map.get(this.key(cx + x, cy + y, cz + z));
          if (!arr) continue;
          for (let k = 0; k < arr.length; k++) {
            const d = dir[arr[k]];
            if (d.x * qx + d.y * qy + d.z * qz >= lim) out.push(arr[k]);
          }
        }
    out.sort((a, b) => a - b);
    return out;
  }
  /** Nearest sample to a world point, searching near `hint` first. */
  nearest(p: THREE.Vector3, hint = -1, window = 40): { i: number; dist: number } {
    const road = this.road;
    const q = p.clone().normalize();
    let best = -1, bd = Infinity;
    const test = (i: number) => {
      const d = 1 - road.dir[i].dot(q);
      if (d < bd) { bd = d; best = i; }
    };
    if (hint >= 0) {
      for (let k = -window; k <= window; k++) test((hint + k + road.n) % road.n);
      const dist = Math.sqrt(2 * bd) * R;
      if (dist < 18) return { i: best, dist };
      best = -1; bd = Infinity;
    }
    const cand = this.candidates(p, 24);
    if (cand.length) for (const i of cand) test(i);
    else for (let i = 0; i < road.n; i++) test(i);
    return { i: best, dist: Math.sqrt(2 * Math.max(bd, 0)) * R };
  }
}

// ---------------------------------------------------------------------------
// Cut and fill: terrain height with the road's influence
// ---------------------------------------------------------------------------

export interface RoadInfluence {
  i: number;
  /** signed lateral offset (m, + left) */
  u: number;
  /** distance along the road between samples (fractional index) */
  s: number;
}

const _d = new THREE.Vector3();

/**
 * Find nearby road legs for a unit direction: for each contiguous run of
 * candidate samples, the closest point with its lateral offset.
 */
export function roadLegs(road: Road, d: THREE.Vector3, cand: number[], maxDist: number): RoadInfluence[] {
  if (!cand.length) return [];
  const n = road.n;
  // sort candidates and split into runs of nearby indices
  const sorted = cand; // unique and ascending (RoadIndex.candidates)
  const runs: number[][] = [];
  let run: number[] = [sorted[0]];
  for (let k = 1; k < sorted.length; k++) {
    if (sorted[k] - sorted[k - 1] > 6) {
      runs.push(run);
      run = [];
    }
    run.push(sorted[k]);
  }
  runs.push(run);
  // merge wrap-around run
  if (runs.length > 1 && runs[0][0] < 6 && runs[runs.length - 1][runs[runs.length - 1].length - 1] > n - 7) {
    const last = runs.pop()!;
    runs[0] = last.concat(runs[0]);
  }
  const out: RoadInfluence[] = [];
  for (const r of runs) {
    let best = r[0], bd = -2;
    for (const i of r) {
      const v = road.dir[i].dot(d);
      if (v > bd) { bd = v; best = i; }
    }
    // refine with neighbours: project onto the local tangent line
    const f = road.fwd[best], l = road.left[best], c = road.dir[best];
    _d.copy(d).sub(c).multiplyScalar(R);
    const along = _d.dot(f);
    const u = _d.dot(l);
    if (Math.sqrt(Math.max(0, 2 * (1 - bd))) * R > maxDist + 4) continue;
    if (Math.abs(along) > DS * 3) continue; // endpoint of a run, not a perpendicular foot
    out.push({ i: best, u, s: best + along / DS });
  }
  return out;
}

export const SHOULDER = 1.3;
/** Ground cover kept over a tunnel bore (m above the road). */
export const TUNNEL_COVER = 7.4;

/** Road surface height at a sample and lateral offset (no lift). */
export function roadSurfaceH(road: Road, i: number, u: number) {
  return road.h[i] + u * Math.tan(road.bank[i]);
}

/**
 * Terrain height after cut and fill, given raw height and nearby road legs.
 * Uses weighted blending so overlapping embankments (hairpins) stay continuous.
 */
export function cutFill(road: Road, raw: number, legs: RoadInfluence[], maxDist = 40) {
  if (!legs.length) return { h: raw, w: 0, core: 0, cut: 0 };
  let acc = 0, wsum = 0, wmax = 0, cut = 0, core = 0;
  for (const g of legs) {
    const i = g.i;
    const fl = road.flags[i];
    const au = Math.abs(g.u);
    const ws = road.halfW[i] + SHOULDER;
    // town lots and quays: a flat strip at street level beyond the shoulder
    const w0 = ws + (g.u >= 0 ? road.stripL[i] : road.stripR[i]);
    let target = roadSurfaceH(road, i, clamp(g.u, -ws, ws)) - 0.22;
    // a tunnel keeps its hill, and the ground over the bore never sags below
    // the crown (portals are where that cover meets the open cut)
    if (fl & RF.TUNNEL_IN) target += TUNNEL_COVER;
    const delta = raw - target;
    // under bridges the valley stays; in tunnels the hill stays
    if (fl & RF.BRIDGE && delta < 0) continue;
    if (fl & RF.TUNNEL_IN && delta > 0) continue;
    const isCut = delta > 0;
    const town = fl & RF.TOWN;
    // the first metre and a half is engineered (crisp verge, embankment);
    // anything beyond that becomes a long natural slope (or a wall in town)
    const ratio = isCut ? (town || fl & RF.CUTTING ? 0.35 : 0.8) : town ? 0.5 : 1.45;
    const nat = isCut ? (town ? 0.45 : fl & RF.CUTTING ? 0.9 : 2.3) : town ? 0.6 : 2.7;
    const ad = Math.abs(delta);
    const eng = Math.min(ad, 1.5);
    const engLen = 1.2 + eng * ratio;
    // never let a slope reach past the search radius (that leaves a seam)
    const slopeLen = Math.min(engLen + (ad - eng) * nat, maxDist - w0 - 2);
    const out = Math.max(0, au - w0);
    const t = out / slopeLen;
    if (t >= 1) continue;
    const k = 1 - smoothstep(0, 1, t);
    core = Math.max(core, 1 - smoothstep(0, 1, out / engLen));
    const w = k / (t * t + 1e-4);
    acc += w * target;
    wsum += w;
    wmax = Math.max(wmax, k);
    if (isCut) cut = Math.max(cut, k * Math.min(1, delta / 3));
  }
  if (wsum <= 0) return { h: raw, w: 0, core: 0, cut: 0 };
  const blend = wmax; // 1 on the road, fading out over the embankment
  const hRoad = acc / wsum;
  return { h: lerp(raw, hRoad, blend), w: blend, core, cut };
}
