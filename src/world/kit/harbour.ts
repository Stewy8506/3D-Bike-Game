import * as THREE from 'three';
import { GeoBuilder, type V3 } from '../../geo/builder';
import { P } from '../../render/palette';
import type { Rng } from '../../core/math';
import { crate, netPile, buoy } from './props';

// Harbour pieces: painted wooden fishing boats with a high prow, the jetty,
// an open fish-market shed. Built in a local frame (y up).

export const HULLS = [P.boatHull1, P.boatHull2, P.boatHull3];

const _n = new THREE.Vector3();
const _e1 = new THREE.Vector3();
const _e2 = new THREE.Vector3();

/** Quad whose winding is chosen so its normal points along `out`. */
function quadFacing(b: GeoBuilder, a: V3, c: V3, d: V3, e: V3, out: V3, pal: number) {
  _e1.set(c[0] - a[0], c[1] - a[1], c[2] - a[2]);
  _e2.set(d[0] - a[0], d[1] - a[1], d[2] - a[2]);
  _n.crossVectors(_e1, _e2);
  if (_n.x * out[0] + _n.y * out[1] + _n.z * out[2] >= 0) b.quad(a, c, d, e, pal);
  else b.quad(a, e, d, c, pal);
}

/**
 * Open fishing boat, bow along +z: lofted planked hull with a red bottom, a
 * painted body, a white rubbing strake, a high upswept prow, thwarts, a short
 * mast with a pennant and an outboard on the transom. Waterline at y = 0.
 */
export function fishingBoat(b: GeoBuilder, r: Rng, L = 6.4, B = 0.92, hullPal = P.boatHull1) {
  const N = 12;
  type Sec = { z: number; b: number; d: number; s: number };
  const secs: Sec[] = [];
  for (let k = 0; k <= N; k++) {
    const t = k / N; // stern -> bow
    const z = -L / 2 + t * L;
    const beam = t < 0.55 ? 0.8 + 0.2 * Math.sin((t / 0.55) * (Math.PI / 2)) : Math.pow(Math.cos(((t - 0.55) / 0.45) * (Math.PI / 2)), 0.75);
    const depth = 0.5 * (t > 0.8 ? 1 - ((t - 0.8) / 0.2) * 0.55 : 1);
    const sheer = 0.42 + 1.05 * Math.pow(t, 3.4) + 0.12 * (1 - t) * (1 - t);
    secs.push({ z, b: Math.max(0.025, B * beam), d: depth, s: sheer });
  }
  // half-section from keel to gunwale (x >= 0): keel, bilge, boot top, strake, gunwale
  const prof = (q: Sec, inset = 0): [number, number][] => [
    [0, -q.d + inset],
    [Math.max(0, q.b * 0.62 - inset), -q.d * 0.72 + inset],
    [Math.max(0, q.b * 0.94 - inset), -0.04],
    [Math.max(0, q.b * 0.99 - inset), q.s - 0.17],
    [Math.max(0, q.b - inset), q.s],
  ];
  const bandPal = [P.laterite, P.laterite, hullPal, P.boatTrim];
  b.newObj();
  for (let k = 0; k < N; k++) {
    const A = prof(secs[k]), Bq = prof(secs[k + 1]);
    const Ai = prof(secs[k], 0.055), Bi = prof(secs[k + 1], 0.055);
    const za = secs[k].z, zb = secs[k + 1].z;
    for (const sx of [1, -1]) {
      for (let j = 0; j < 4; j++) {
        const a: V3 = [sx * A[j][0], A[j][1], za], c: V3 = [sx * A[j + 1][0], A[j + 1][1], za];
        const d: V3 = [sx * Bq[j + 1][0], Bq[j + 1][1], zb], e: V3 = [sx * Bq[j][0], Bq[j][1], zb];
        const mx = (a[0] + d[0]) / 2, my = (a[1] + d[1]) / 2;
        quadFacing(b, a, c, d, e, [mx, my + 0.25, 0], bandPal[j]);
        // inside skin, facing inward
        const ai: V3 = [sx * Ai[j][0], Ai[j][1], za], ci: V3 = [sx * Ai[j + 1][0], Ai[j + 1][1], za];
        const di: V3 = [sx * Bi[j + 1][0], Bi[j + 1][1], zb], ei: V3 = [sx * Bi[j][0], Bi[j][1], zb];
        quadFacing(b, ai, ci, di, ei, [-mx, -(my + 0.25), 0], j < 2 ? P.woodDark : P.wood);
      }
      // gunwale cap
      const g0: V3 = [sx * A[4][0], A[4][1], za], g1: V3 = [sx * Bq[4][0], Bq[4][1], zb];
      const g2: V3 = [sx * Bi[4][0], Bi[4][1], zb], g3: V3 = [sx * Ai[4][0], Ai[4][1], za];
      quadFacing(b, g0, g1, g2, g3, [0, 1, 0], P.boatTrim);
    }
  }
  // transom
  const st = prof(secs[0]);
  const ring: V3[] = [];
  for (let j = 4; j >= 0; j--) ring.push([-st[j][0], st[j][1], secs[0].z]);
  for (let j = 1; j <= 4; j++) ring.push([st[j][0], st[j][1], secs[0].z]);
  for (let i = 1; i + 1 < ring.length; i++) {
    const a = ring[0], c = ring[i], d = ring[i + 1];
    _e1.set(c[0] - a[0], c[1] - a[1], 0);
    _e2.set(d[0] - a[0], d[1] - a[1], 0);
    const nz = _e1.x * _e2.y - _e1.y * _e2.x;
    if (nz < 0) b.tri(a, c, d, hullPal);
    else b.tri(a, d, c, hullPal);
  }
  // floorboards, thwarts
  b.newObj();
  b.setPal(P.wood).box(B * 1.0, 0.05, L * 0.62, 0, -0.32, -L * 0.06);
  b.setPal(P.woodLight);
  for (const z of [-L * 0.3, -L * 0.02, L * 0.24]) {
    const k = Math.round(((z + L / 2) / L) * N);
    const w = secs[Math.min(N, Math.max(0, k))].b * 1.9;
    b.box(w, 0.06, 0.28, 0, secs[Math.min(N, Math.max(0, k))].s - 0.28, z);
  }
  // mast and pennant
  b.newObj();
  const mz = L * 0.18;
  b.setPal(P.woodDark).rod([0, -0.3, mz], [0, 2.3, mz], 0.045, 5);
  b.setPal(r.pick([P.flagRed, P.saffron, P.flagYellow, P.flagWhite]));
  b.card([0, 2.3, mz], [0, 2.0, mz], [0, 2.16, mz - 0.75], [0, 2.16, mz - 0.75]);
  // outboard motor on the transom
  b.newObj();
  b.setPal(P.metalDark).box(0.3, 0.42, 0.36, 0, secs[0].s - 0.1, -L / 2 - 0.15);
  b.setPal(P.metalDark).rod([0, secs[0].s - 0.1, -L / 2 - 0.15], [0, -0.55, -L / 2 - 0.2], 0.04, 4);
  // painted eye on each side of the prow, a sign of these boats
  b.newObj();
  for (const sx of [1, -1]) {
    const k = N - 2;
    const q = secs[k];
    b.setPal(P.chalk).push().translate(sx * (q.b * 0.97 + 0.012), q.s - 0.38, q.z).rotateY((sx * Math.PI) / 2).boxC(0.22, 0.13, 0.01).pop();
    b.setPal(P.kerbBlack).push().translate(sx * (q.b * 0.97 + 0.022), q.s - 0.38, q.z).rotateY((sx * Math.PI) / 2).boxC(0.08, 0.1, 0.01).pop();
  }
  // a little cargo: crates, a net, floats
  if (r.chance(0.7)) {
    b.push().translate(0, -0.3, -L * 0.18).rotateY(r.range(-0.3, 0.3));
    netPile(b, r, 0.7);
    b.pop();
  }
  if (r.chance(0.6)) {
    b.push().translate(r.range(-0.2, 0.2), -0.3, L * 0.05).rotateY(r.range(-0.4, 0.4));
    crate(b, r);
    b.pop();
  }
}

/**
 * Concrete jetty running along +z from the quay (z = 0) for L metres, deck
 * top at y = 0, standing on posts in the water.
 */
export function jetty(b: GeoBuilder, r: Rng, L = 22, W = 2.6, depth = 3.5) {
  b.newObj();
  // deck slabs (separate ids so the joints draw)
  const slab = 3;
  for (let z = 0; z < L - 0.01; z += slab) {
    b.newObj();
    const len = Math.min(slab, L - z);
    b.setPal(P.concrete).box(W, 0.32, len - 0.04, 0, -0.32, z + len / 2, { wobble: 0.015 });
  }
  // posts and cross beams
  b.newObj();
  b.setPal(P.concreteDark);
  for (let z = 2.5; z < L; z += 4) {
    for (const x of [-W / 2 + 0.25, W / 2 - 0.25]) b.box(0.32, depth, 0.32, x, -0.32 - depth, z);
    b.box(W - 0.2, 0.3, 0.28, 0, -1.1, z);
  }
  // kerb along both edges with bollards
  for (const sx of [-1, 1]) {
    b.newObj();
    b.setPal(P.concreteDark).box(0.2, 0.14, L, sx * (W / 2 - 0.1), 0, L / 2);
    for (let z = 3; z < L; z += 6) {
      b.push().translate(sx * (W / 2 - 0.3), 0.0, z);
      b.setPal(P.metalDark).lathe([[0.13, 0], [0.1, 0.08], [0.09, 0.26], [0.14, 0.32], [0.12, 0.38], [0.01, 0.4]], 8, true);
      b.pop();
    }
    // old tyres as fenders
    for (let z = 4.5; z < L; z += 5) {
      b.push().translate(sx * (W / 2 + 0.06), -0.45, z).rotateZ(Math.PI / 2);
      b.setPal(P.tyre).lathe([[0.15, -0.08], [0.3, -0.07], [0.3, 0.07], [0.15, 0.08], [0.15, -0.08]], 10, true);
      b.pop();
    }
  }
  // lamp at the end, a ladder, a few floats and crates
  b.newObj();
  b.setPal(P.concrete).push().translate(W / 2 - 0.35, 0, L - 0.5).cyl(0.08, 0.06, 3.4, 6).pop();
  b.setPal(P.metalDark).tube([[W / 2 - 0.35, 3.3, L - 0.5], [W / 2 - 0.55, 3.55, L - 0.5], [W / 2 - 1.0, 3.55, L - 0.5]], 0.03, 4, false);
  b.setPal(P.lamp).boxC(0.3, 0.1, 0.24, W / 2 - 1.05, 3.48, L - 0.5);
  b.setPal(P.metalDark);
  for (const x of [-0.25, 0.25]) b.rod([-W / 2 + 0.6 + x, 0.4, L + 0.05], [-W / 2 + 0.6 + x, -2.2, L + 0.05], 0.025, 3);
  for (let k = 0; k < 6; k++) b.rod([-W / 2 + 0.35, -0.2 - k * 0.35, L + 0.05], [-W / 2 + 0.85, -0.2 - k * 0.35, L + 0.05], 0.02, 3);
  for (let k = 0; k < 3; k++) {
    b.push().translate(r.range(-0.6, 0.6), 0, r.range(2, L - 3)).rotateY(r.range(0, 3));
    if (k === 0) netPile(b, r, 0.8);
    else crate(b, r);
    b.pop();
  }
  b.push().translate(-W / 2 + 0.5, 0, L - 2).rotateY(0.4);
  buoy(b, r);
  b.pop();
}

/** Open-sided fish-market shed: posts, a tin roof, slab tables. Faces +z. */
export function fishShed(b: GeoBuilder, r: Rng, w = 8, d = 4.6) {
  b.newObj();
  b.setPal(P.concrete).box(w + 0.4, 0.18, d + 0.4, 0, 0, 0, { wobble: 0.02 });
  b.setPal(P.steelBlue);
  const cols = 4;
  for (let i = 0; i < cols; i++) {
    const x = -w / 2 + (i / (cols - 1)) * w;
    for (const z of [-d / 2, d / 2]) b.box(0.14, 3.2 + (z > 0 ? 0.25 : 0), 0.14, x, 0.18, z);
  }
  // pitched tin roof
  b.newObj();
  b.setPal(P.tin);
  b.push().translate(0, 3.55, d / 4 + 0.05).rotateX(0.16).boxC(w + 1.0, 0.05, d / 2 + 0.7).pop();
  b.push().translate(0, 3.55, -d / 4 - 0.05).rotateX(-0.16).boxC(w + 1.0, 0.05, d / 2 + 0.7).pop();
  b.setPal(P.tinRust).boxC(w + 1.0, 0.1, 0.16, 0, 3.62, 0);
  // tables with crates and fish baskets
  for (let i = 0; i < 2; i++) {
    b.newObj();
    const x = -w / 4 + i * (w / 2);
    b.setPal(P.concreteDark).box(2.6, 0.82, 1.1, x, 0.18, 0.2);
    b.setPal(P.chalk).box(2.7, 0.06, 1.2, x, 1.0, 0.2);
    for (let k = 0; k < 3; k++) {
      b.push().translate(x - 0.9 + k * 0.9, 1.06, 0.2).rotateY(r.range(-0.2, 0.2));
      crate(b, r);
      b.pop();
      // silver fish in the crate
      b.setPal(P.chrome);
      for (let f = 0; f < 3; f++) b.push().translate(x - 0.9 + k * 0.9 + r.range(-0.2, 0.2), 1.36, 0.2 + r.range(-0.1, 0.1)).rotateY(r.range(0, 3)).boxC(0.3, 0.05, 0.08).pop();
    }
  }
  // hanging bulbs
  b.setPal(P.lamp);
  for (let i = 0; i < 3; i++) b.push().translate(-w / 3 + i * (w / 3), 2.9, 0).blob(0.09, 0).pop();
  b.setPal(P.cable);
  for (let i = 0; i < 3; i++) b.rod([-w / 3 + i * (w / 3), 3.0, 0], [-w / 3 + i * (w / 3), 3.5, 0], 0.01, 3);
}
