import { GeoBuilder, type V3 } from '../../geo/builder';
import { P } from '../../render/palette';
import { rng, type Rng } from '../../core/math';

// Vegetation and rocks. Built at the origin (y up) as templates that get
// instanced across the planet. Silhouettes are deliberate: chunky clumps,
// readable trunks, a slight lean.

export function broadleaf(b: GeoBuilder, r: Rng, h = 5, pal = P.leaf) {
  b.newObj();
  const lean = r.range(-0.12, 0.12);
  b.setPal(P.trunk);
  const top: V3 = [lean * h, h * 0.62, r.range(-0.1, 0.1) * h];
  b.tube([[0, 0, 0], [lean * h * 0.3, h * 0.3, 0], top], 0.16 * (h / 5), 5, false);
  // two branches
  for (let i = 0; i < 2; i++) {
    const a = r.range(0, Math.PI * 2);
    b.tube([top, [top[0] + Math.cos(a) * h * 0.22, top[1] + h * 0.16, top[2] + Math.sin(a) * h * 0.22]], 0.08 * (h / 5), 4, false);
  }
  b.newObj();
  b.setPal(pal);
  const clumps = 4 + r.int(0, 2);
  for (let i = 0; i < clumps; i++) {
    const a = (i / clumps) * Math.PI * 2 + r.range(-0.3, 0.3);
    const rad = i === 0 ? 0 : h * r.range(0.18, 0.28);
    const cy = h * (0.72 + (i === 0 ? 0.12 : r.range(-0.04, 0.08)));
    const s = h * (i === 0 ? 0.3 : r.range(0.2, 0.26));
    b.push().translate(top[0] + Math.cos(a) * rad, cy, top[2] + Math.sin(a) * rad);
    b.blob(s, 1, 0.18, [1, 0.78, 1], r.int(0, 999));
    b.pop();
  }
}

export function palm(b: GeoBuilder, r: Rng, h = 7) {
  b.newObj();
  b.setPal(P.trunkPale);
  const bend = r.range(0.6, 1.4) * r.sign();
  const pts: V3[] = [];
  for (let i = 0; i <= 6; i++) {
    const t = i / 6;
    pts.push([bend * t * t, t * h, 0]);
  }
  b.tube(pts, 0.17, 5, false);
  const top = pts[pts.length - 1];
  b.newObj();
  b.setPal(P.palm);
  const fronds = 9;
  for (let i = 0; i < fronds; i++) {
    const a = (i / fronds) * Math.PI * 2 + r.range(-0.2, 0.2);
    const L = r.range(2.4, 3.1);
    const ca = Math.cos(a), sa = Math.sin(a);
    const droop = r.range(0.9, 1.5);
    // frond: a folded strip drooping outward
    const seg = 4;
    let prev: V3 = [top[0], top[1] + 0.15, top[2]];
    for (let s = 1; s <= seg; s++) {
      const t = s / seg;
      const p: V3 = [top[0] + ca * L * t, top[1] + 0.15 + Math.sin(t * Math.PI * 0.6) * 0.6 - t * t * droop, top[2] + sa * L * t];
      const w0 = 0.45 * (1 - (s - 1) / seg) + 0.05, w1 = 0.45 * (1 - t) + 0.05;
      const px = -sa, pz = ca;
      b.card(
        [prev[0] + px * w0, prev[1], prev[2] + pz * w0],
        [p[0] + px * w1, p[1] - 0.05, p[2] + pz * w1],
        [p[0] - px * w1, p[1] - 0.05, p[2] - pz * w1],
        [prev[0] - px * w0, prev[1], prev[2] - pz * w0],
      );
      prev = p;
    }
  }
  b.setPal(P.wood).push().translate(top[0], top[1] - 0.2, top[2]).blob(0.3, 0, 0.2).pop();
}

export function silverOak(b: GeoBuilder, r: Rng, h = 11) {
  b.newObj();
  b.setPal(P.trunk);
  b.cyl(0.18, 0.1, h * 0.85, 5);
  b.newObj();
  b.setPal(P.silverOak);
  const layers = 4;
  for (let i = 0; i < layers; i++) {
    const t = i / (layers - 1);
    const y = h * (0.42 + t * 0.48);
    const s = h * (0.17 - t * 0.06);
    b.push().translate(r.range(-0.3, 0.3), y, r.range(-0.3, 0.3));
    b.blob(s, 1, 0.22, [0.9, 1.25, 0.9], r.int(0, 999));
    b.pop();
  }
}

export function pine(b: GeoBuilder, r: Rng, h = 9, pal = P.pine) {
  b.newObj();
  b.setPal(P.trunk).cyl(0.2, 0.12, h * 0.3, 5);
  b.newObj();
  b.setPal(pal);
  const tiers = 4;
  for (let i = 0; i < tiers; i++) {
    const t = i / tiers;
    const y0 = h * (0.18 + t * 0.6);
    const rad = h * (0.26 - t * 0.05) * r.range(0.9, 1.1);
    const th = h * 0.36;
    b.push().translate(0, y0, 0).rotateY(r.range(0, 3));
    b.cyl(rad, 0.02, th, 7, { phase: r.range(0, 1) });
    b.pop();
  }
}

export function shrub(b: GeoBuilder, r: Rng, s = 1, pal = P.leafDark) {
  b.newObj();
  b.setPal(pal);
  const n = 2 + r.int(0, 2);
  for (let i = 0; i < n; i++) {
    b.push().translate(r.range(-0.4, 0.4) * s, s * 0.45, r.range(-0.4, 0.4) * s);
    b.blob(s * r.range(0.45, 0.65), 1, 0.2, [1, 0.75, 1], r.int(0, 999));
    b.pop();
  }
}

export function rock(b: GeoBuilder, r: Rng, s = 1.5, pal = P.rock) {
  b.newObj();
  b.setPal(pal);
  b.push().rotateY(r.range(0, 6));
  b.blob(s, 0, 0.32, [r.range(1, 1.5), r.range(0.55, 0.9), r.range(0.8, 1.2)], r.int(0, 9999));
  b.pop();
}

/** A rounded tea bush row segment along +x of length L. */
export function teaRow(b: GeoBuilder, L: number, seed = 1) {
  const r = rng(seed);
  b.newObj();
  b.setPal(r.chance(0.5) ? P.tea : P.teaLight);
  const n = Math.max(1, Math.round(L / 1.1));
  for (let i = 0; i < n; i++) {
    const x = -L / 2 + (i + 0.5) * (L / n);
    b.push().translate(x, 0.35, r.range(-0.05, 0.05));
    b.blob(0.62, 1, 0.1, [1.0, 0.72, 0.85], r.int(0, 999));
    b.pop();
  }
}

/** Low-poly puffy cloud (orbits the planet). */
export function cloudPuff(b: GeoBuilder, r: Rng, s = 6) {
  b.newObj();
  b.setPal(P.cloud);
  const n = 4 + r.int(0, 3);
  for (let i = 0; i < n; i++) {
    const x = (i - n / 2) * s * 0.55 + r.range(-0.3, 0.3) * s;
    const rad = s * r.range(0.45, 0.8) * (1 - Math.abs(i - n / 2) / n);
    b.push().translate(x, rad * 0.3, r.range(-0.3, 0.3) * s);
    b.blob(rad + s * 0.2, 1, 0.12, [1, 0.8, 0.9], r.int(0, 999));
    b.pop();
  }
}
