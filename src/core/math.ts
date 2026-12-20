// Small, dependency-free math helpers shared by the simulation and the world
// builders. Nothing here touches three.js objects, so it can run anywhere
// (main thread, a worker, or a future server).

export type RGB = [number, number, number];

export const TAU = Math.PI * 2;
export const DEG = Math.PI / 180;

export const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const invLerp = (a: number, b: number, x: number) => clamp((x - a) / (b - a), 0, 1);
export const smoothstep = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
export const smootherstep = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * t * (t * (t * 6 - 15) + 10);
};
/** Wraps an angle to (-PI, PI]. */
export const wrapAngle = (a: number) => {
  a = (a + Math.PI) % TAU;
  if (a < 0) a += TAU;
  return a - Math.PI;
};
export const damp = (current: number, target: number, rate: number, dt: number) =>
  lerp(current, target, 1 - Math.exp(-rate * dt));

/** Deterministic PRNG (mulberry32). */
export function rng(seed: number) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    range: (a0: number, b0: number) => a0 + (b0 - a0) * next(),
    int: (a0: number, b0: number) => Math.floor(a0 + (b0 - a0 + 1) * next()),
    pick: <T>(arr: readonly T[]): T => arr[Math.floor(next() * arr.length) % arr.length],
    chance: (p: number) => next() < p,
    sign: () => (next() < 0.5 ? -1 : 1),
  };
}
export type Rng = ReturnType<typeof rng>;

/** Integer hash to [0,1). */
export function hash1(n: number) {
  let x = Math.imul((n | 0) ^ 0x9e3779b9, 0x85ebca6b);
  x ^= x >>> 13;
  x = Math.imul(x, 0xc2b2ae35);
  x ^= x >>> 16;
  return (x >>> 0) / 4294967296;
}
export function hash3(x: number, y: number, z: number) {
  return hash1(Math.imul(x | 0, 73856093) ^ Math.imul(y | 0, 19349663) ^ Math.imul(z | 0, 83492791));
}

export function hex(h: number): RGB {
  return [((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255];
}
export function mixRGB(a: RGB, b: RGB, t: number): RGB {
  return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
}

// ---------------------------------------------------------------------------
// Smooth periodic value noise on the sphere, for small irregularities in the
// authored height field. Cheap and deterministic.
// ---------------------------------------------------------------------------
function vnoiseLattice(ix: number, iy: number, iz: number, seed: number) {
  return hash3(ix + seed * 131, iy - seed * 71, iz + seed * 17) * 2 - 1;
}
export function valueNoise3(x: number, y: number, z: number, seed = 0) {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  const fx = x - ix, fy = y - iy, fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy), uz = fz * fz * (3 - 2 * fz);
  const c000 = vnoiseLattice(ix, iy, iz, seed), c100 = vnoiseLattice(ix + 1, iy, iz, seed);
  const c010 = vnoiseLattice(ix, iy + 1, iz, seed), c110 = vnoiseLattice(ix + 1, iy + 1, iz, seed);
  const c001 = vnoiseLattice(ix, iy, iz + 1, seed), c101 = vnoiseLattice(ix + 1, iy, iz + 1, seed);
  const c011 = vnoiseLattice(ix, iy + 1, iz + 1, seed), c111 = vnoiseLattice(ix + 1, iy + 1, iz + 1, seed);
  const x00 = lerp(c000, c100, ux), x10 = lerp(c010, c110, ux);
  const x01 = lerp(c001, c101, ux), x11 = lerp(c011, c111, ux);
  return lerp(lerp(x00, x10, uy), lerp(x01, x11, uy), uz);
}
export function fbm3(x: number, y: number, z: number, oct = 3, seed = 0) {
  let a = 0.5, f = 1, s = 0, n = 0;
  for (let i = 0; i < oct; i++) {
    s += a * valueNoise3(x * f, y * f, z * f, seed + i * 7);
    n += a;
    a *= 0.5;
    f *= 2.03;
  }
  return s / n;
}
