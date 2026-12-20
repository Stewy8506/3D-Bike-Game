import * as THREE from 'three';
import { clamp, fbm3, smoothstep, lerp } from '../core/math';
import { dirFromLatLon } from '../geo/frame';

// The planet's authored height field: a base sphere plus features placed by
// latitude and longitude. Heights are metres above the base radius R, which
// is also sea level. Noise only adds small irregularity; the shapes are
// placed by hand.

export const R = 130;
export const SEA = 0; // sea level, metres above R

type Shape = 'dome' | 'plateau' | 'pit' | 'cone';

interface Bump {
  lat: number;
  lon: number;
  /** angular radius in degrees */
  r: number;
  h: number;
  shape: Shape;
  /** for plateaus/pits: fraction of r that is flat */
  flat?: number;
  /** squash: stretch the footprint east-west */
  sx?: number;
}

interface Ridge {
  pts: [number, number][];
  /** half-width in degrees */
  w: number;
  h: number;
  /** cross profile sharpness: 1 rounded, 2 sharper */
  sharp?: number;
}

interface Channel {
  pts: [number, number][];
  /** bottom half-width and bank width (degrees) */
  w: number;
  bank: number;
  /** carve depth below surroundings, or absolute bed height if `bed` is set */
  depth: number;
}

// --- coast ---------------------------------------------------------------------
// Ocean to the south. The coastline latitude varies with longitude; the
// harbour bay pushes it north near the town, the lighthouse point pushes it
// south.
export function coastLat(lonDeg: number) {
  const l = (lonDeg * Math.PI) / 180;
  let c = -21 + 3.5 * Math.sin(l * 3 + 0.6) + 2.5 * Math.sin(l * 5 + 2.1);
  // harbour bay
  c += 9 * Math.exp(-(((angLon(lonDeg, 2) / 13) ** 2)));
  // lighthouse point
  c -= 8 * Math.exp(-(((angLon(lonDeg, 27) / 4.5) ** 2)));
  // plateau descent: cliffs come closer to the sea
  c += 4 * Math.exp(-(((angLon(lonDeg, 300) / 18) ** 2)));
  return c;
}
function angLon(a: number, b: number) {
  let d = ((a - b + 540) % 360) - 180;
  return d;
}

// --- features -------------------------------------------------------------------
const BUMPS: Bump[] = [
  // harbour town on a low dome; shrine knoll behind; lighthouse headland
  { lat: 3, lon: 8, r: 30, h: 7, shape: 'dome', sx: 1.45 },
  { lat: 16.7, lon: 18.2, r: 7, h: 6, shape: 'plateau', flat: 0.5 },
  { lat: -25, lon: 27, r: 6, h: 3.5, shape: 'plateau', flat: 0.5 },
  // tea hill (ghat): its crown is the tea viewpoint
  { lat: 40, lon: 75, r: 38, h: 24, shape: 'dome', sx: 1.35 },
  // the high country: a broad massif the pass climbs, peaks along its spine
  { lat: 56, lon: 116, r: 26, h: 24, shape: 'dome', sx: 1.35 },
  { lat: 52, lon: 160, r: 18, h: 20, shape: 'dome', sx: 1.2 },
  { lat: 67, lon: 98, r: 14, h: 18, shape: 'cone' },
  { lat: 69, lon: 128, r: 14, h: 20, shape: 'cone' },
  { lat: 77, lon: 168, r: 18, h: 22, shape: 'cone' },
  { lat: 63, lon: 40, r: 18, h: 16, shape: 'cone' },
  // the turquoise lake
  { lat: 49, lon: 173, r: 6.5, h: -6, shape: 'pit', flat: 0.55 },
  // pine valley hills either side of the river
  { lat: 36, lon: 206, r: 17, h: 16, shape: 'dome' },
  { lat: 30, lon: 176, r: 15, h: 12, shape: 'dome' },
  { lat: 64, lon: 220, r: 20, h: 20, shape: 'cone' },
  { lat: 24, lon: 240, r: 14, h: 8, shape: 'dome' },
  { lat: 14, lon: 229, r: 15, h: 9, shape: 'dome', sx: 1.3 },
  // dry plateau, the quarry pit, the far north
  { lat: -1, lon: 279, r: 34, h: 9, shape: 'plateau', flat: 0.62, sx: 1.25 },
  { lat: -12.5, lon: 295, r: 7, h: -6.5, shape: 'pit', flat: 0.6 },
  { lat: 74, lon: 290, r: 20, h: 20, shape: 'cone' },
  // islands
  { lat: -52, lon: 64, r: 6, h: 8, shape: 'dome' },
  { lat: -60, lon: 172, r: 10, h: 9, shape: 'dome' },
  { lat: -46, lon: 246, r: 4, h: 6, shape: 'cone' },
  { lat: -78, lon: 330, r: 9, h: 7, shape: 'dome' },
];

const RIDGES: Ridge[] = [
  // the ridge the pass road tunnels through
  { pts: [[68, 143], [57, 147], [47, 151]], w: 3.4, h: 22, sharp: 1.5 },
  // windmill ridge north of the plateau road
  { pts: [[12, 262], [15, 284], [13, 306]], w: 5, h: 5, sharp: 1.2 },
];

const CHANNELS: Channel[] = [
  // river: lake outflow to the sea
  { pts: [[46.6, 176.5], [41, 183], [34.5, 189.2], [28.4, 194.4], [22.8, 199], [15, 203.8], [5, 207], [-6, 209.8], [-19, 212], [-32, 214]], w: 1.3, bank: 3.2, depth: 7 },
  // falls stream: drops past the third hairpin, out to the sea east of the ghat
  { pts: [[37, 96.5], [30, 97.5], [24, 98], [18, 100.5], [10, 104], [0, 107], [-10, 109], [-22, 110]], w: 0.9, bank: 2.4, depth: 4 },
  // dry gully under the broken bridge: gentle banks so a short jump rides out
  { pts: [[32, 226], [22, 227.5], [13.4, 228.6], [4, 230.5], [-8, 232.5], [-22, 234]], w: 1.0, bank: 5.5, depth: 4.5 },
];

const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _c = new THREE.Vector3();

function angleBetween(a: THREE.Vector3, b: THREE.Vector3) {
  return (Math.acos(clamp(a.dot(b), -1, 1)) * 180) / Math.PI;
}

/** Angular distance (deg) from d to the chord segment a-b projected on the sphere. */
function angToSegment(d: THREE.Vector3, a: THREE.Vector3, b: THREE.Vector3) {
  _a.subVectors(b, a);
  const L = _a.lengthSq();
  let t = L > 0 ? _c.subVectors(d, a).dot(_a) / L : 0;
  t = clamp(t, 0, 1);
  _b.copy(a).addScaledVector(_a, t).normalize();
  return { dist: angleBetween(d, _b), t };
}

const bumpDirs = BUMPS.map((b) => dirFromLatLon(b.lat, b.lon));
const ridgeDirs = RIDGES.map((r) => r.pts.map(([la, lo]) => dirFromLatLon(la, lo)));
const channelDirs = CHANNELS.map((c) => c.pts.map(([la, lo]) => dirFromLatLon(la, lo)));

function shapeFn(shape: Shape, x: number, flat = 0.5) {
  // x = distance / radius (0 centre, 1 edge)
  if (x >= 1) return 0;
  switch (shape) {
    case 'dome': {
      const c = Math.cos(x * Math.PI * 0.5);
      return c * c;
    }
    case 'cone':
      return Math.pow(1 - x, 1.6);
    case 'plateau':
    case 'pit':
      return 1 - smoothstep(flat, 1, x);
  }
}

function polyDist(d: THREE.Vector3, pts: THREE.Vector3[]) {
  let best = 1e9;
  for (let i = 0; i + 1 < pts.length; i++) {
    const r = angToSegment(d, pts[i], pts[i + 1]);
    if (r.dist < best) best = r.dist;
  }
  return best;
}

const _east = new THREE.Vector3();
const _north = new THREE.Vector3();
function scaledAngle(d: THREE.Vector3, c: THREE.Vector3, sx: number) {
  if (sx === 1) return angleBetween(d, c);
  _east.set(0, 1, 0).cross(c).normalize();
  _north.crossVectors(c, _east);
  const x = d.dot(_east) / sx, y = d.dot(_north), z = d.dot(c);
  return (Math.atan2(Math.hypot(x, y), z) * 180) / Math.PI;
}

/** Height before channels are carved: what the road shapes. */
function landHeight(d: THREE.Vector3): number {
  const lat = (Math.asin(clamp(d.y, -1, 1)) * 180) / Math.PI;
  const lon = (Math.atan2(d.x, d.z) * 180) / Math.PI;
  // coast and sea floor
  const sdf = lat - coastLat(lon);
  let h = lerp(-7, 2.2, smoothstep(-7, 3.5, sdf)) + 0.05 * Math.max(sdf, 0);
  // features
  for (let i = 0; i < BUMPS.length; i++) {
    const b = BUMPS[i];
    const a = scaledAngle(d, bumpDirs[i], b.sx ?? 1);
    if (a >= b.r) continue;
    h += b.h * shapeFn(b.shape, a / b.r, b.flat);
  }
  for (let i = 0; i < RIDGES.length; i++) {
    const r = RIDGES[i];
    const dist = polyDist(d, ridgeDirs[i]);
    if (dist >= r.w * 2) continue;
    const x = dist / (r.w * 2);
    h += r.h * Math.pow(Math.cos(x * Math.PI * 0.5), 2 * (r.sharp ?? 1));
  }
  // land irregularity (small), less near the coast and in town
  const n = fbm3(d.x * 7, d.y * 7, d.z * 7, 3, 3);
  const land = smoothstep(-2, 6, sdf);
  h += n * 2.2 * land;
  return h;
}

/** Raw height (m above R) at a unit direction, without the road. */
export function rawHeight(d: THREE.Vector3): number {
  return landHeight(d) - channelCarve(d);
}

/** Both parts at once: land height and channel carve depth. */
export function heightParts(d: THREE.Vector3) {
  return { base: landHeight(d), carve: channelCarve(d) };
}

/** How deep the river, stream and gully channels cut at a direction (m). */
export function channelCarve(d: THREE.Vector3): number {
  let c = 0;
  for (let i = 0; i < CHANNELS.length; i++) {
    const ch = CHANNELS[i];
    const dist = polyDist(d, channelDirs[i]);
    if (dist >= ch.w + ch.bank) continue;
    const k = 1 - smoothstep(ch.w, ch.w + ch.bank, dist);
    c = Math.max(c, ch.depth * k);
  }
  return c;
}

/** Water level of inland water bodies (lake), or null. */
export const LAKE = { lat: 49, lon: 173, r: 4.4, level: 0 };
LAKE.level = (() => {
  const d = dirFromLatLon(LAKE.lat, LAKE.lon);
  return rawHeight(d) + 3.2;
})();

export function latLonOf(d: THREE.Vector3) {
  return {
    lat: (Math.asin(clamp(d.y, -1, 1)) * 180) / Math.PI,
    lon: (Math.atan2(d.x, d.z) * 180) / Math.PI,
  };
}

export const RIVER_PTS = CHANNELS[0].pts;
export const FALLS_PTS = CHANNELS[1].pts;
export { angleBetween, angToSegment };
