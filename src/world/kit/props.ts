import * as THREE from 'three';
import { GeoBuilder, type V3 } from '../../geo/builder';
import { P } from '../../render/palette';
import type { Rng } from '../../core/math';

// Small street clutter that makes a town feel lived in: pots, tanks, drums,
// tyres, crates, benches, bollards, garlands, bunting, lamps, dishes.
// All built at the origin in a local frame (y up, z toward the street).

export const FLAG_COLS = [P.flagRed, P.flagYellow, P.flagGreen, P.flagBlue, P.flagWhite, P.marigold, P.cloth6];

/** Terracotta pot with a clump of leaves (or flowers). */
export function potPlant(b: GeoBuilder, r: Rng, s = 1) {
  b.newObj();
  b.setPal(r.chance(0.3) ? P.plasticBlue : P.terracotta);
  b.cyl(0.16 * s, 0.22 * s, 0.32 * s, 7, { phase: r.range(0, 1) });
  b.setPal(P.terracotta).push().translate(0, 0.32 * s, 0).cyl(0.24 * s, 0.24 * s, 0.05 * s, 7).pop();
  b.newObj();
  b.setPal(r.pick([P.leaf, P.leafDark, P.bougainvillea, P.leaf, P.flowerOrange]));
  b.push().translate(0, 0.5 * s, 0).blob(0.3 * s, 0, 0.25, [1, 0.85, 1], r.int(0, 999)).pop();
}

/** Window air-conditioner box, hung on a wall (back at z = 0). */
export function acUnit(b: GeoBuilder) {
  b.newObj();
  b.setPal(P.chalk).box(0.8, 0.5, 0.28, 0, 0, 0.14);
  b.setPal(P.metalDark).push().translate(0.18, 0.25, 0.29).rotateX(Math.PI / 2).cyl(0.17, 0.17, 0.02, 10).pop();
  b.setPal(P.railing).boxC(0.9, 0.04, 0.32, 0, -0.04, 0.16);
}

/** Small satellite dish on a stub mast. */
export function dish(b: GeoBuilder, r: Rng) {
  b.newObj();
  b.setPal(P.metalDark).rod([0, 0, 0], [0, 0.7, 0], 0.025, 4);
  b.push().translate(0, 0.75, 0).rotateY(r.range(-0.8, 0.8)).rotateX(-1.1);
  b.setPal(P.chalk).lathe([[0.01, 0], [0.18, 0.03], [0.3, 0.09]], 10, true);
  b.lathe([[0.3, 0.09], [0.18, 0.04], [0.01, 0.0]], 10, true);
  b.setPal(P.metalDark).rod([0, 0.05, 0], [0, 0.3, 0.02], 0.012, 3);
  b.pop();
}

export function oilDrum(b: GeoBuilder, r: Rng) {
  b.newObj();
  b.setPal(r.pick([P.plasticBlue, P.signRed, P.shutterGreen, P.tinRust]));
  b.cyl(0.29, 0.29, 0.88, 10, { smooth: true });
  b.setPal(P.metalDark);
  b.push().translate(0, 0.28, 0).cyl(0.3, 0.3, 0.04, 10).pop();
  b.push().translate(0, 0.6, 0).cyl(0.3, 0.3, 0.04, 10).pop();
}

/** A stack of old tyres. */
export function tyreStack(b: GeoBuilder, r: Rng, n = 4) {
  b.newObj();
  b.setPal(P.tyre);
  for (let i = 0; i < n; i++) {
    b.push().translate(r.range(-0.05, 0.05), i * 0.2, r.range(-0.05, 0.05));
    b.lathe([[0.18, 0], [0.33, 0.02], [0.35, 0.1], [0.33, 0.18], [0.18, 0.2], [0.18, 0]], 10, true);
    b.pop();
  }
}

/** Plastic fish crate (or a wooden one). */
export function crate(b: GeoBuilder, r: Rng, wood = false) {
  b.newObj();
  const pal = wood ? P.woodLight : r.pick([P.plasticBlue, P.plasticRed, P.plasticGreen, P.marigold]);
  b.setPal(pal).box(0.7, 0.32, 0.45, 0, 0, 0, { wobble: 0.01 });
  b.setPal(wood ? P.wood : P.metalDark);
  b.boxC(0.72, 0.04, 0.47, 0, 0.2, 0);
}

export function bench(b: GeoBuilder, L = 1.8) {
  b.newObj();
  b.setPal(P.concrete);
  b.box(0.18, 0.42, 0.42, -L / 2 + 0.2, 0, 0);
  b.box(0.18, 0.42, 0.42, L / 2 - 0.2, 0, 0);
  b.setPal(P.chalk).box(L, 0.08, 0.5, 0, 0.42, 0, { wobble: 0.01 });
}

/** Iron mooring bollard. */
export function bollard(b: GeoBuilder) {
  b.newObj();
  b.setPal(P.metalDark);
  b.lathe([[0.16, 0], [0.13, 0.08], [0.11, 0.3], [0.17, 0.38], [0.15, 0.45], [0.01, 0.47]], 8, true);
}

/** Round fishing float. */
export function buoy(b: GeoBuilder, r: Rng) {
  b.newObj();
  b.setPal(r.pick([P.marigold, P.plasticRed, P.chalk]));
  b.push().translate(0, 0.2, 0).blob(0.2, 1, 0.02, [1, 1, 1], r.int(0, 99)).pop();
}

/** A heap of fishing net. */
export function netPile(b: GeoBuilder, r: Rng, s = 1) {
  b.newObj();
  const pal = r.pick([P.flagGreen, P.cloth2, P.marigold]);
  b.setPal(pal);
  for (let i = 0; i < 3; i++) {
    b.push().translate(r.range(-0.35, 0.35) * s, 0.12 * s, r.range(-0.25, 0.25) * s);
    b.blob(r.range(0.35, 0.5) * s, 1, 0.3, [1.2, 0.45, 1], r.int(0, 999));
    b.pop();
  }
  b.setPal(P.rope);
  b.push().translate(0.4 * s, 0.05, 0.3 * s).lathe([[0.12, 0], [0.25, 0.03], [0.25, 0.1], [0.12, 0.12], [0.12, 0]], 8, true).pop();
}

/**
 * Marigold garland hanging between two local points, sagging by `sag`.
 * Strings of small orange and yellow beads with a tassel at each end.
 */
export function garland(b: GeoBuilder, r: Rng, a: V3, c: V3, sag = 0.3, bead = 0.055) {
  b.newObj();
  const len = Math.hypot(c[0] - a[0], c[1] - a[1], c[2] - a[2]);
  const n = Math.max(3, Math.round(len / (bead * 1.7)));
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const y = a[1] + (c[1] - a[1]) * t - 4 * t * (1 - t) * sag;
    b.setPal(i % 4 === 3 ? P.flagYellow : P.marigold);
    b.push().translate(a[0] + (c[0] - a[0]) * t, y, a[2] + (c[2] - a[2]) * t);
    b.blob(bead * (i % 4 === 3 ? 0.8 : 1), 0, 0.15, [1, 1, 1], i);
    b.pop();
  }
  for (const p of [a, c]) {
    for (let k = 1; k <= 4; k++) {
      b.setPal(k % 2 ? P.marigold : P.flagRed);
      b.push().translate(p[0], p[1] - k * bead * 1.6, p[2]).blob(bead * 0.85, 0, 0.1, [1, 1, 1], k).pop();
    }
  }
}

const _t = new THREE.Vector3();
const _dn = new THREE.Vector3();
const _p = new THREE.Vector3();
const _q = new THREE.Vector3();

/**
 * Festival bunting between two world points: a sagging string of small
 * triangular flags in rotating colours, hanging toward the planet centre.
 */
export function bunting(b: GeoBuilder, r: Rng, a: THREE.Vector3, c: THREE.Vector3, sag = 0.5, spacing = 0.42) {
  const len = a.distanceTo(c);
  const segs = Math.max(4, Math.round(len / 1.2));
  const pts: V3[] = [];
  const at = (t: number, out: THREE.Vector3) => {
    out.lerpVectors(a, c, t);
    _dn.copy(out).normalize();
    return out.addScaledVector(_dn, -4 * t * (1 - t) * sag);
  };
  for (let i = 0; i <= segs; i++) {
    at(i / segs, _p);
    pts.push([_p.x, _p.y, _p.z]);
  }
  b.newObj();
  b.setPal(P.rope).tube(pts, 0.012, 3, false);
  const n = Math.floor(len / spacing);
  const off = r.int(0, FLAG_COLS.length - 1);
  for (let i = 0; i < n; i++) {
    const t0 = (i + 0.15) / n, t1 = (i + 0.85) / n;
    at(t0, _p);
    at(t1, _q);
    _t.subVectors(_q, _p);
    const mid = _p.clone().add(_q).multiplyScalar(0.5);
    _dn.copy(mid).normalize();
    const tip = mid.addScaledVector(_dn, -0.34).addScaledVector(_t.normalize(), 0.02);
    b.newObj();
    b.setPal(FLAG_COLS[(i + off) % FLAG_COLS.length]);
    b.card([_p.x, _p.y, _p.z], [_q.x, _q.y, _q.z], [tip.x, tip.y, tip.z], [tip.x, tip.y, tip.z]);
  }
}

/** Concrete street lamp with a curved arm over the road (+z). */
export function streetLamp(b: GeoBuilder, h = 6.2) {
  b.newObj();
  b.setPal(P.concrete).cyl(0.12, 0.08, h, 6);
  b.setPal(P.metalDark).tube([[0, h - 0.3, 0], [0, h + 0.15, 0.35], [0, h + 0.2, 1.1]], 0.035, 4, false);
  b.setPal(P.metalDark).boxC(0.28, 0.12, 0.5, 0, h + 0.12, 1.25);
  b.setPal(P.lamp).boxC(0.22, 0.05, 0.42, 0, h + 0.04, 1.25);
}

/** Bus shelter: roof slab, back wall with a painted panel, bench. Faces +z. */
export function busShelter(b: GeoBuilder, r: Rng) {
  b.newObj();
  b.setPal(P.concrete);
  b.box(0.2, 2.5, 0.2, -1.8, 0, 0.6);
  b.box(0.2, 2.5, 0.2, 1.8, 0, 0.6);
  b.setPal(P.washYellow).box(3.8, 2.5, 0.15, 0, 0, -0.55, { wobble: 0.02 });
  b.setPal(P.concrete).box(4.4, 0.16, 1.9, 0, 2.5, 0.05, { wobble: 0.02 });
  // painted panel on the back wall
  b.newObj();
  b.setPal(r.pick([P.signBlue, P.signRed, P.signGreen])).boxC(2.4, 1.0, 0.03, 0, 1.65, -0.46);
  b.setPal(P.signWhite);
  for (let i = 0; i < 6; i++) b.boxC(0.22, 0.16, 0.02, -0.9 + i * 0.36, 1.85, -0.44);
  b.setPal(P.marigold).boxC(1.6, 0.12, 0.02, 0, 1.4, -0.44);
  b.push().translate(0, 0, 0.0);
  bench(b, 3.0);
  b.pop();
}

/** Hand pump / water tap on a little plinth. */
export function handPump(b: GeoBuilder) {
  b.newObj();
  b.setPal(P.concrete).box(0.9, 0.2, 0.9, 0, 0, 0, { wobble: 0.02 });
  b.setPal(P.shutterGreen).push().translate(0, 0.2, 0).cyl(0.07, 0.07, 1.0, 6).pop();
  b.setPal(P.shutterGreen).rod([0, 1.1, 0], [0.55, 1.25, 0], 0.035, 4);
  b.rod([0, 0.9, 0], [0, 0.85, 0.25], 0.03, 4);
}

/** Painted roadside milestone-style mini shrine: a niche with a lamp. */
export function wayShrine(b: GeoBuilder) {
  b.newObj();
  b.setPal(P.chalk).box(0.9, 1.1, 0.7, 0, 0, 0, { wobble: 0.02 });
  b.setPal(P.shrineRed).box(1.0, 0.12, 0.8, 0, 1.1, 0);
  b.push().translate(0, 1.22, 0).setPal(P.shrineRed).cyl(0.48, 0.05, 0.6, 4, { phase: 0.125 }).pop();
  b.setPal(P.shrineGold).push().translate(0, 1.8, 0).blob(0.08, 0).pop();
  b.setPal(P.metalDark).boxC(0.5, 0.55, 0.06, 0, 0.6, 0.34);
  b.setPal(P.saffron).boxC(0.2, 0.32, 0.05, 0, 0.55, 0.37);
  b.setPal(P.lamp).boxC(0.08, 0.06, 0.06, 0.15, 0.4, 0.4);
}
