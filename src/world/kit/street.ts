import * as THREE from 'three';
import { GeoBuilder, type V3 } from '../../geo/builder';
import { P } from '../../render/palette';
import type { Rng } from '../../core/math';

// Street furniture: leaning poles, sagging cables, signboards, milestones,
// barriers, reflectors.

/** Concrete electric pole with a cross-arm; returns cable anchor points (local). */
export function pole(b: GeoBuilder, r: Rng, h = 7.5, lean = 0.04): V3[] {
  b.newObj();
  const lx = r.range(-lean, lean), lz = r.range(-lean, lean);
  b.push().rotateX(lz).rotateZ(lx);
  b.setPal(P.concrete).cyl(0.13, 0.09, h, 6, { phase: r.range(0, 1) });
  // cross-arm and insulators
  b.setPal(P.metalDark).boxC(1.5, 0.1, 0.1, 0, h - 0.4, 0);
  b.setPal(P.chalk);
  const anchors: V3[] = [];
  for (const x of [-0.65, 0, 0.65]) {
    b.push().translate(x, h - 0.35, 0).cyl(0.04, 0.04, 0.14, 5).pop();
    anchors.push([x, h - 0.25, 0]);
  }
  // transformer box or street lamp now and then
  if (r.chance(0.3)) {
    b.setPal(P.steelGrey).boxC(0.5, 0.7, 0.4, 0, h - 1.7, 0.3);
  }
  if (r.chance(0.5)) {
    b.setPal(P.metalDark).rod([0, h - 1.0, 0], [0, h - 0.8, 1.2], 0.03, 4);
    b.setPal(P.lamp).boxC(0.3, 0.1, 0.5, 0, h - 0.85, 1.25);
  }
  b.pop();
  // transform anchors by the lean (approximate)
  return anchors.map(([x, y, z]) => {
    const v = new THREE.Vector3(x, y, z).applyEuler(new THREE.Euler(lz, 0, lx, 'XYZ'));
    return [v.x, v.y, v.z] as V3;
  });
}

/** Sagging cable between two world points (catenary-ish parabola). */
export function cable(b: GeoBuilder, a: V3, c: V3, sag = 0.6, r = 0.02, segs = 10) {
  const pts: V3[] = [];
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const s = 4 * t * (1 - t) * sag;
    pts.push([a[0] + (c[0] - a[0]) * t, a[1] + (c[1] - a[1]) * t, a[2] + (c[2] - a[2]) * t]);
    pts[i] = [pts[i][0], pts[i][1], pts[i][2]];
    // sag "down" is applied by the caller's frame; here along -y of the current transform
    pts[i][1] -= s;
  }
  b.setPal(P.cable).tube(pts, r, 3, false);
}

/** Cable sagging toward the planet centre (world space points). */
export function cableWorld(b: GeoBuilder, a: THREE.Vector3, c: THREE.Vector3, sag = 0.6, r = 0.022, segs = 10) {
  const pts: V3[] = [];
  const p = new THREE.Vector3();
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    p.lerpVectors(a, c, t);
    const s = 4 * t * (1 - t) * sag;
    const up = p.clone().normalize();
    p.addScaledVector(up, -s);
    pts.push([p.x, p.y, p.z]);
  }
  b.setPal(P.cable).tube(pts, r, 3, false);
}

/** Painted signboard on two posts. */
export function signboard(b: GeoBuilder, r: Rng, w = 2.2, h = 1.1, pal = P.signBlue, postH = 1.6) {
  b.newObj();
  b.setPal(P.barrierPost);
  b.box(0.08, postH + h, 0.08, -w / 2 + 0.2, 0, -0.06);
  b.box(0.08, postH + h, 0.08, w / 2 - 0.2, 0, -0.06);
  b.setPal(pal).boxC(w, h, 0.06, 0, postH + h / 2, 0);
  b.setPal(P.signBack).boxC(w, h, 0.02, 0, postH + h / 2, -0.04);
  // made-up lettering: two lines of blocky glyph strokes
  b.setPal(P.signWhite);
  const lines = h > 0.8 ? 2 : 1;
  for (let l = 0; l < lines; l++) {
    const y = postH + h / 2 + (lines === 2 ? (l === 0 ? 0.18 : -0.18) : 0);
    let x = -w / 2 + 0.18;
    while (x < w / 2 - 0.3) {
      const gw = r.range(0.09, 0.2);
      if (r.chance(0.82)) b.boxC(gw, 0.2, 0.02, x + gw / 2, y, 0.04);
      x += gw + (r.chance(0.2) ? 0.16 : 0.06);
    }
  }
}

/** Indian highway milestone: white block with a yellow cap. */
export function milestone(b: GeoBuilder) {
  b.newObj();
  b.setPal(P.milestoneWhite).box(0.42, 0.55, 0.2, 0, 0, 0, { wobble: 0.01 });
  b.setPal(P.milestoneYellow);
  b.push().translate(0, 0.55, 0).cyl(0.21, 0.21, 0.2, 8, { phase: 0 }).pop();
  b.setPal(P.metalDark).boxC(0.22, 0.05, 0.02, 0, 0.38, 0.11);
  b.boxC(0.14, 0.05, 0.02, 0, 0.27, 0.11);
}

/** Black-and-white parapet stone (ghat roads). */
export function parapetStone(b: GeoBuilder, stripe: boolean) {
  b.setPal(stripe ? P.kerbBlack : P.kerbWhite).box(0.5, 0.55, 0.35, 0, 0, 0, { wobble: 0.015, taper: 0.9 });
}

/** Yellow chevron board pointing along +x. */
export function chevron(b: GeoBuilder, dir: 1 | -1) {
  b.newObj();
  b.setPal(P.barrierPost).box(0.07, 1.3, 0.07, 0, 0, -0.05);
  b.setPal(P.chevron).boxC(0.75, 0.6, 0.04, 0, 1.55, 0);
  b.setPal(P.kerbBlack);
  const s = dir;
  b.push().translate(0, 1.55, 0.03);
  b.prism([[-0.12 * s, 0.22], [0.16 * s, 0], [-0.12 * s, -0.22], [-0.24 * s, -0.22], [0.04 * s, 0], [-0.24 * s, 0.22]], 0.02);
  b.pop();
}

/** Metal crash barrier segment of length L along +x, face toward +z. */
export function barrier(b: GeoBuilder, L: number) {
  b.setPal(P.barrier);
  b.boxC(L, 0.32, 0.06, 0, 0.62, 0.12, { faces: { pz: P.barrier } });
  b.setPal(P.barrierPost);
  const n = Math.max(1, Math.round(L / 2));
  for (let i = 0; i <= n; i++) {
    const x = -L / 2 + (i / n) * L;
    b.box(0.1, 0.75, 0.1, x, 0, 0);
    b.setPal(P.reflectorRed).boxC(0.06, 0.08, 0.02, x, 0.62, 0.17);
    b.setPal(P.barrierPost);
  }
}
