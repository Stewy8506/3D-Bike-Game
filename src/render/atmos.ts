import { clamp, DEG, hex, lerp, mixRGB, type RGB } from '../core/math';

// Time of day. One lap of the road is one day; the game maps road progress
// to an hour and this module turns the hour into every colour the renderer
// needs. Keyframes are hand-picked, not physical.

export interface Atmos {
  hour: number;
  /** main light elevation/azimuth in the local sky (degrees) */
  lightEl: number;
  lightAz: number;
  /** sun disc elevation/azimuth (can be below the horizon) */
  sunEl: number;
  sunAz: number;
  sunVis: number;
  sunTint: RGB;
  shadeTint: RGB;
  highlight: number;
  zenith: RGB;
  horizon: RGB;
  lower: RGB;
  sunDisc: RGB;
  sunGlow: RGB;
  glowAmt: number;
  cloudLit: RGB;
  cloudShade: RGB;
  cloudLine: RGB;
  cloudCover: number;
  fogNear: RGB;
  fogFar: RGB;
  fogDensity: number;
  ink: RGB;
  lut: RGB; // weights: day, golden, night
  night: number;
  stars: number;
  headlight: number;
}

type Key = Omit<Atmos, 'hour' | 'lightEl' | 'lightAz' | 'sunEl' | 'sunAz'> & { h: number };

const K = (h: number, o: Omit<Key, 'h'>): Key => ({ h, ...o });

const KEYS: Key[] = [
  K(1.0, {
    sunVis: 0.42, sunTint: [0.55, 0.66, 0.98], shadeTint: [0.32, 0.38, 0.64], highlight: 1.0,
    zenith: hex(0x161d48), horizon: hex(0x39457d), lower: hex(0x2a3266), sunDisc: hex(0xfff0c8), sunGlow: hex(0x4d4f8a), glowAmt: 0.0,
    cloudLit: hex(0x5a6194), cloudShade: hex(0x2f3466), cloudLine: hex(0x1d1a3c), cloudCover: 0.6,
    fogNear: hex(0x2d335e), fogFar: hex(0x384177), fogDensity: 0.012, ink: hex(0x1a142e),
    lut: [0, 0, 1], night: 1, stars: 1, headlight: 1,
  }),
  K(4.6, {
    sunVis: 0.35, sunTint: [0.62, 0.66, 0.95], shadeTint: [0.4, 0.42, 0.68], highlight: 1.0,
    zenith: hex(0x26306a), horizon: hex(0x7d6d9c), lower: hex(0x5b5788), sunDisc: hex(0xfff0c8), sunGlow: hex(0xc0809a), glowAmt: 0.25,
    cloudLit: hex(0x8c7fa8), cloudShade: hex(0x4b4878), cloudLine: hex(0x2a2246), cloudCover: 0.58,
    fogNear: hex(0x5a5688), fogFar: hex(0x8a7aa4), fogDensity: 0.011, ink: hex(0x221a38),
    lut: [0, 0.2, 0.8], night: 0.85, stars: 0.6, headlight: 1,
  }),
  K(5.7, {
    sunVis: 0.55, sunTint: [0.98, 0.8, 0.78], shadeTint: [0.66, 0.6, 0.82], highlight: 1.02,
    zenith: hex(0x5e77ad), horizon: hex(0xf2b294), lower: hex(0xd7a2a6), sunDisc: hex(0xfff2d0), sunGlow: hex(0xf6b28a), glowAmt: 0.55,
    cloudLit: hex(0xf6c2a6), cloudShade: hex(0x9686ac), cloudLine: hex(0x5b4766), cloudCover: 0.57,
    fogNear: hex(0xc9a3ac), fogFar: hex(0xe9b5a0), fogDensity: 0.009, ink: hex(0x33233a),
    lut: [0.1, 0.6, 0.3], night: 0.35, stars: 0.1, headlight: 0.6,
  }),
  K(6.8, {
    sunVis: 0.95, sunTint: [1.08, 0.95, 0.82], shadeTint: [0.82, 0.8, 0.98], highlight: 1.06,
    zenith: hex(0x74a9da), horizon: hex(0xf6d9b2), lower: hex(0xf0dcc6), sunDisc: hex(0xfff6dc), sunGlow: hex(0xfbd09c), glowAmt: 0.45,
    cloudLit: hex(0xfff0dc), cloudShade: hex(0xc4aebe), cloudLine: hex(0x7a5f6c), cloudCover: 0.57,
    fogNear: hex(0xead3bc), fogFar: hex(0xf2dcc2), fogDensity: 0.0048, ink: hex(0x3b2630),
    lut: [0.45, 0.55, 0], night: 0, stars: 0, headlight: 0,
  }),
  K(9.0, {
    sunVis: 1.0, sunTint: [1.03, 1.0, 0.95], shadeTint: [0.9, 0.92, 1.0], highlight: 1.07,
    zenith: hex(0x55a2de), horizon: hex(0xd6eae6), lower: hex(0xe4ece0), sunDisc: hex(0xfffbea), sunGlow: hex(0xfff0cc), glowAmt: 0.3,
    cloudLit: hex(0xfffaf0), cloudShade: hex(0xc9c3d8), cloudLine: hex(0x7d7388), cloudCover: 0.56,
    fogNear: hex(0xdfe6da), fogFar: hex(0xd0e6e6), fogDensity: 0.004, ink: hex(0x3b2630),
    lut: [1, 0, 0], night: 0, stars: 0, headlight: 0,
  }),
  K(12.5, {
    sunVis: 1.0, sunTint: [1.0, 1.0, 0.98], shadeTint: [0.9, 0.94, 1.02], highlight: 1.08,
    zenith: hex(0x4a9bdc), horizon: hex(0xc8e4ea), lower: hex(0xdde8e2), sunDisc: hex(0xffffff), sunGlow: hex(0xfffbe6), glowAmt: 0.25,
    cloudLit: hex(0xffffff), cloudShade: hex(0xc7c9dc), cloudLine: hex(0x7a7a92), cloudCover: 0.55,
    fogNear: hex(0xd8e2da), fogFar: hex(0xc6e0e8), fogDensity: 0.0038, ink: hex(0x3a2630),
    lut: [1, 0, 0], night: 0, stars: 0, headlight: 0,
  }),
  K(15.8, {
    sunVis: 1.0, sunTint: [1.05, 0.99, 0.9], shadeTint: [0.88, 0.88, 1.0], highlight: 1.07,
    zenith: hex(0x5a9ed6), horizon: hex(0xe8e6cc), lower: hex(0xece2cc), sunDisc: hex(0xfff8e0), sunGlow: hex(0xfde6b8), glowAmt: 0.3,
    cloudLit: hex(0xfff5e2), cloudShade: hex(0xc8bdd2), cloudLine: hex(0x7c6c80), cloudCover: 0.56,
    fogNear: hex(0xe6dfcc), fogFar: hex(0xdfe2d4), fogDensity: 0.0042, ink: hex(0x3b2630),
    lut: [0.7, 0.3, 0], night: 0, stars: 0, headlight: 0,
  }),
  K(17.6, {
    sunVis: 1.0, sunTint: [1.14, 0.92, 0.72], shadeTint: [0.78, 0.7, 0.92], highlight: 1.1,
    zenith: hex(0x6f8fcf), horizon: hex(0xf9c890), lower: hex(0xf4cfa4), sunDisc: hex(0xfff0c0), sunGlow: hex(0xffb36a), glowAmt: 0.7,
    cloudLit: hex(0xffd6a4), cloudShade: hex(0xb08aa8), cloudLine: hex(0x6e4a62), cloudCover: 0.57,
    fogNear: hex(0xe8bfa4), fogFar: hex(0xf3cba6), fogDensity: 0.0038, ink: hex(0x3b2430),
    lut: [0, 1, 0], night: 0, stars: 0, headlight: 0,
  }),
  K(18.6, {
    sunVis: 0.45, sunTint: [1.02, 0.72, 0.64], shadeTint: [0.6, 0.55, 0.82], highlight: 1.04,
    zenith: hex(0x55649f), horizon: hex(0xf29a78), lower: hex(0xc98c9c), sunDisc: hex(0xffd6a0), sunGlow: hex(0xf58a6a), glowAmt: 0.8,
    cloudLit: hex(0xf6a184), cloudShade: hex(0x7e6496), cloudLine: hex(0x4a3256), cloudCover: 0.58,
    fogNear: hex(0xb98aa2), fogFar: hex(0xe3a08e), fogDensity: 0.0085, ink: hex(0x30203a),
    lut: [0, 0.6, 0.4], night: 0.45, stars: 0.15, headlight: 1,
  }),
  K(19.7, {
    sunVis: 0.48, sunTint: [0.64, 0.7, 0.98], shadeTint: [0.4, 0.44, 0.72], highlight: 1.0,
    zenith: hex(0x2c376c), horizon: hex(0x76679a), lower: hex(0x555284), sunDisc: hex(0xfff0c8), sunGlow: hex(0x8a6aa0), glowAmt: 0.25,
    cloudLit: hex(0x7d75a6), cloudShade: hex(0x3f4074), cloudLine: hex(0x241e40), cloudCover: 0.59,
    fogNear: hex(0x484a78), fogFar: hex(0x686698), fogDensity: 0.011, ink: hex(0x221a38),
    lut: [0, 0.15, 0.85], night: 1, stars: 0.6, headlight: 1,
  }),
];

function sunAngles(h: number) {
  // sunrise ~6.0, sunset ~18.6, noon elevation 62 degrees
  const day = (h - 6.0) / 12.6;
  const el = Math.sin(day * Math.PI) * 68 - 6;
  const az = 90 + day * 180;
  return { el, az };
}

const wrapHour = (h: number) => ((h % 24) + 24) % 24;

export function atmosAt(hourIn: number): Atmos {
  const h = wrapHour(hourIn);
  // find keyframes around h (cyclic)
  let a = KEYS[KEYS.length - 1], b = KEYS[0];
  for (let i = 0; i < KEYS.length; i++) {
    const k0 = KEYS[i], k1 = KEYS[(i + 1) % KEYS.length];
    const h0 = k0.h, h1 = i + 1 < KEYS.length ? k1.h : k1.h + 24;
    const hh = h < h0 ? h + 24 : h;
    if (hh >= h0 && hh <= h1) {
      a = k0;
      b = k1;
      break;
    }
  }
  const h0 = a.h, h1 = b.h > a.h ? b.h : b.h + 24;
  const hh = h < h0 ? h + 24 : h;
  let t = clamp((hh - h0) / (h1 - h0), 0, 1);
  t = t * t * (3 - 2 * t);
  const L = (x: number, y: number) => lerp(x, y, t);
  const C = (x: RGB, y: RGB) => mixRGB(x, y, t);
  const sun = sunAngles(h);
  const night = L(a.night, b.night);
  // main light: sun by day, moon by night (switch happens while sunVis is low)
  const moon = { el: 48, az: 215 };
  const useMoon = sun.el < -3;
  return {
    hour: h,
    lightEl: useMoon ? moon.el : Math.max(sun.el, 4),
    lightAz: useMoon ? moon.az : sun.az,
    sunEl: sun.el,
    sunAz: sun.az,
    sunVis: L(a.sunVis, b.sunVis),
    sunTint: C(a.sunTint, b.sunTint),
    shadeTint: C(a.shadeTint, b.shadeTint),
    highlight: L(a.highlight, b.highlight),
    zenith: C(a.zenith, b.zenith),
    horizon: C(a.horizon, b.horizon),
    lower: C(a.lower, b.lower),
    sunDisc: C(a.sunDisc, b.sunDisc),
    sunGlow: C(a.sunGlow, b.sunGlow),
    glowAmt: L(a.glowAmt, b.glowAmt),
    cloudLit: C(a.cloudLit, b.cloudLit),
    cloudShade: C(a.cloudShade, b.cloudShade),
    cloudLine: C(a.cloudLine, b.cloudLine),
    cloudCover: L(a.cloudCover, b.cloudCover),
    fogNear: C(a.fogNear, b.fogNear),
    fogFar: C(a.fogFar, b.fogFar),
    fogDensity: L(a.fogDensity, b.fogDensity),
    ink: C(a.ink, b.ink),
    lut: C(a.lut, b.lut),
    night,
    stars: L(a.stars, b.stars),
    headlight: L(a.headlight, b.headlight),
  };
}

/** Direction to a body at (elevation, azimuth) in a local frame (up, north, east). */
export function localDir(
  elDeg: number,
  azDeg: number,
  up: { x: number; y: number; z: number },
  north: { x: number; y: number; z: number },
  east: { x: number; y: number; z: number },
) {
  const el = elDeg * DEG, az = azDeg * DEG;
  const ce = Math.cos(el), se = Math.sin(el), ca = Math.cos(az), sa = Math.sin(az);
  return {
    x: up.x * se + (north.x * ca + east.x * sa) * ce,
    y: up.y * se + (north.y * ca + east.y * sa) * ce,
    z: up.z * se + (north.z * ca + east.z * sa) * ce,
  };
}
