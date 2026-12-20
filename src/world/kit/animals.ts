import { GeoBuilder } from '../../geo/builder';
import { P } from '../../render/palette';
import type { Rng } from '../../core/math';

// Chunky low-poly animals for the roadside: humped cattle (standing or lying
// down chewing), dogs asleep in the dust, goats. Built along +z (head), on y = 0.

function leg(b: GeoBuilder, x: number, z: number, h: number, w: number, hoof = P.metalDark) {
  b.box(w, h, w * 1.1, x, 0.06, z, { taper: 0.8 });
  b.setPal(hoof).box(w * 0.85, 0.07, w * 0.95, x, 0, z);
}

/** Zebu cow with a hump, dewlap and lyre horns. `lying` folds the legs. */
export function cow(b: GeoBuilder, r: Rng, lying = false) {
  const coat = r.chance(0.7) ? P.cowWhite : P.cowBrown;
  b.newObj();
  const y0 = lying ? 0.05 : 0.72;
  b.setPal(coat);
  if (!lying) {
    for (const [x, z] of [[-0.2, 0.52], [0.2, 0.52], [-0.2, -0.55], [0.2, -0.55]] as const) {
      b.setPal(coat);
      leg(b, x, z, 0.7, 0.13);
    }
  } else {
    // folded legs tucked at the sides
    b.setPal(coat);
    b.box(0.16, 0.12, 0.5, -0.33, 0, 0.35);
    b.box(0.16, 0.12, 0.5, 0.3, 0, -0.35);
  }
  // barrel body
  b.setPal(coat).push().translate(0, y0 + 0.32, 0).blob(0.46, 1, 0.05, [0.78, 0.74, 1.6], r.int(0, 99)).pop();
  // hump and dewlap
  b.setPal(coat).push().translate(0, y0 + 0.66, 0.42).blob(0.2, 1, 0.1, [0.9, 1.0, 1.1], 3).pop();
  b.setPal(coat).push().translate(0, y0 + 0.08, 0.62).blob(0.16, 0, 0.1, [0.5, 1.4, 1.0], 4).pop();
  // neck and head
  const hy = y0 + (lying ? 0.62 : 0.55), hz = 0.95;
  b.setPal(coat).push().translate(0, hy, hz).rotateX(lying ? 0.2 : 0.55);
  b.box(0.3, 0.3, 0.52, 0, -0.15, 0, { taper: 0.82 });
  b.setPal(P.horn).box(0.22, 0.14, 0.12, 0, -0.13, 0.27);
  b.setPal(P.metalDark).boxC(0.05, 0.05, 0.02, -0.16, 0.02, 0.05);
  b.setPal(P.metalDark).boxC(0.05, 0.05, 0.02, 0.16, 0.02, 0.05);
  // ears and horns
  b.setPal(coat).boxC(0.22, 0.07, 0.1, -0.24, 0.06, -0.1);
  b.setPal(coat).boxC(0.22, 0.07, 0.1, 0.24, 0.06, -0.1);
  b.setPal(P.horn);
  b.tube([[-0.1, 0.12, -0.12], [-0.2, 0.3, -0.12], [-0.14, 0.44, -0.08]], 0.03, 4, false);
  b.tube([[0.1, 0.12, -0.12], [0.2, 0.3, -0.12], [0.14, 0.44, -0.08]], 0.03, 4, false);
  b.pop();
  // tail
  b.setPal(coat).tube([[0, y0 + 0.5, -0.72], [0.02, y0 + 0.1, -0.8], [0.05, y0 - (lying ? 0 : 0.35), -0.78]], 0.025, 3, false);
  b.setPal(P.woodDark).push().translate(0.05, y0 - (lying ? 0 : 0.42), -0.78).blob(0.05, 0).pop();
  // a marigold garland on the horns now and then
  if (r.chance(0.3)) {
    b.setPal(P.marigold).push().translate(0, hy - 0.2, hz - 0.15).rotateX(0.5).lathe([[0.2, 0], [0.24, 0.04], [0.2, 0.08], [0.2, 0]], 8, true).pop();
  }
}

/** Street dog, asleep curled or standing. */
export function dog(b: GeoBuilder, r: Rng, asleep = true) {
  b.newObj();
  const coat = r.chance(0.6) ? P.dog : r.pick([P.cowWhite, P.woodDark]);
  b.setPal(coat);
  if (asleep) {
    b.push().translate(0, 0.14, 0).blob(0.26, 1, 0.06, [1.0, 0.55, 1.25], r.int(0, 99)).pop();
    b.push().translate(0.12, 0.14, 0.24).rotateY(0.6).box(0.16, 0.13, 0.22, 0, -0.06, 0).pop();
    b.setPal(coat).boxC(0.06, 0.1, 0.06, 0.06, 0.24, 0.28);
    b.setPal(coat).tube([[-0.2, 0.08, -0.2], [-0.05, 0.05, -0.36], [0.16, 0.05, -0.3]], 0.035, 3, false);
    return;
  }
  for (const [x, z] of [[-0.09, 0.22], [0.09, 0.22], [-0.09, -0.2], [0.09, -0.2]] as const) {
    b.setPal(coat);
    leg(b, x, z, 0.36, 0.06, coat);
  }
  b.setPal(coat).box(0.22, 0.2, 0.62, 0, 0.36, 0, { taper: 0.9 });
  b.setPal(coat).push().translate(0, 0.62, 0.36).rotateX(-0.2).box(0.16, 0.16, 0.26, 0, -0.08, 0, { taper: 0.8 }).pop();
  b.setPal(coat).boxC(0.04, 0.1, 0.04, -0.06, 0.68, 0.34);
  b.setPal(coat).boxC(0.04, 0.1, 0.04, 0.06, 0.68, 0.34);
  b.setPal(coat).tube([[0, 0.5, -0.3], [0, 0.66, -0.42], [0, 0.7, -0.36]], 0.025, 3, false);
}

/** Goat with little horns and a beard. */
export function goat(b: GeoBuilder, r: Rng) {
  b.newObj();
  const coat = r.pick([P.goat, P.cowWhite, P.kerbBlack, P.goat]);
  for (const [x, z] of [[-0.1, 0.25], [0.1, 0.25], [-0.1, -0.22], [0.1, -0.22]] as const) {
    b.setPal(coat);
    leg(b, x, z, 0.45, 0.06);
  }
  b.setPal(coat).push().translate(0, 0.66, 0).blob(0.24, 1, 0.08, [0.75, 0.75, 1.45], r.int(0, 99)).pop();
  b.setPal(coat).push().translate(0, 0.82, 0.38).rotateX(0.5).box(0.14, 0.14, 0.28, 0, -0.07, 0, { taper: 0.75 }).pop();
  b.setPal(P.horn);
  b.tube([[-0.05, 0.92, 0.33], [-0.08, 1.04, 0.24], [-0.06, 1.06, 0.16]], 0.018, 3, false);
  b.tube([[0.05, 0.92, 0.33], [0.08, 1.04, 0.24], [0.06, 1.06, 0.16]], 0.018, 3, false);
  b.setPal(coat).boxC(0.12, 0.04, 0.08, -0.11, 0.86, 0.32);
  b.setPal(coat).boxC(0.12, 0.04, 0.08, 0.11, 0.86, 0.32);
  b.setPal(coat).boxC(0.04, 0.1, 0.04, 0, 0.62, 0.55);
}
