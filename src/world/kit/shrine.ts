import { GeoBuilder, type V3 } from '../../geo/builder';
import { P } from '../../render/palette';
import type { Rng } from '../../core/math';
import { garland } from './props';

// The hilltop shrine: a whitewashed sanctum under a stepped saffron tower,
// a pillared porch hung with bells and marigolds, a lamp pillar and a tall
// flag. Faces +z, standing on y = 0 (top of its own plinth).

/** Temple bell (lathe), hanging from y = 0 downward. */
export function bell(b: GeoBuilder, s = 1) {
  b.setPal(P.metalDark).rod([0, 0, 0], [0, -0.12 * s, 0], 0.012 * s, 3);
  b.setPal(P.bell);
  b.push().translate(0, -0.12 * s, 0);
  b.lathe([[0.02 * s, 0], [0.07 * s, -0.03 * s], [0.1 * s, -0.12 * s], [0.13 * s, -0.24 * s], [0.15 * s, -0.27 * s], [0.12 * s, -0.27 * s]], 10, true);
  b.pop();
}

export function temple(b: GeoBuilder, r: Rng) {
  // stepped stone plinth
  b.newObj();
  b.setPal(P.stoneWall).box(7.4, 0.5, 7.0, 0, -0.5, -0.4, { wobble: 0.04 });
  b.setPal(P.stoneWall).box(8.2, 0.25, 7.8, 0, -0.75, -0.4, { wobble: 0.04 });
  b.setPal(P.chalk).box(3.0, 0.25, 0.6, 0, -0.75, 3.35);
  // sanctum
  b.newObj();
  const sw = 3.0;
  b.setPal(P.chalk).box(sw, 2.7, sw, 0, 0, -1.4, { wobble: 0.02 });
  b.setPal(P.shrineRed).box(sw + 0.2, 0.22, sw + 0.2, 0, 2.7, -1.4);
  // doorway: dark opening with a painted frame and a glowing lamp inside
  b.setPal(P.shrineGold).box(1.25, 1.95, 0.08, 0, 0, 0.12);
  b.setPal(P.window).box(0.95, 1.75, 0.1, 0, 0, 0.13);
  b.setPal(P.lamp).boxC(0.12, 0.12, 0.06, 0, 0.55, 0.2);
  // stepped tower (shikhara): tiers alternating saffron and white
  b.newObj();
  let y = 2.92, w = sw * 0.95;
  for (let i = 0; i < 6; i++) {
    const h = 0.62 - i * 0.04;
    b.setPal(i % 2 ? P.chalk : P.saffron).box(w, h, w, 0, y, -1.4, { taper: 0.86, wobble: 0.015 });
    // little niches on each face
    if (i % 2 === 0 && i < 4) {
      b.setPal(P.shrineRed);
      for (const [x, z, ry] of [[0, -1.4 + w / 2, 0], [0, -1.4 - w / 2, Math.PI], [w / 2, -1.4, Math.PI / 2], [-w / 2, -1.4, -Math.PI / 2]] as const)
        b.push().translate(x, y + h * 0.25, z).rotateY(ry).boxC(0.3, 0.32, 0.06).pop();
    }
    y += h;
    w *= 0.8;
  }
  // amalaka disc, golden pot finial
  b.setPal(P.chalk).push().translate(0, y, -1.4).cyl(w * 0.75, w * 0.6, 0.22, 10).pop();
  b.setPal(P.shrineGold).push().translate(0, y + 0.22, -1.4).lathe([[0.01, 0], [0.18, 0.05], [0.22, 0.18], [0.12, 0.32], [0.16, 0.4], [0.05, 0.62], [0.01, 0.7]], 10, true).pop();
  const top = y + 0.9;
  // flag pole off the tower with a long saffron pennant
  b.newObj();
  b.setPal(P.woodDark).rod([0.3, y - 0.2, -1.4], [0.3, top + 1.6, -1.4], 0.03, 4);
  b.setPal(P.saffron).card([0.3, top + 1.6, -1.4], [0.3, top + 1.2, -1.4], [1.7, top + 1.25, -1.45], [1.7, top + 1.25, -1.45]);

  // porch (mandapa) with painted pillars
  b.newObj();
  const pz0 = 0.15, pz1 = 2.85;
  b.setPal(P.chalk).box(3.8, 0.12, pz1 - pz0, 0, 0, (pz0 + pz1) / 2);
  for (const x of [-1.6, 1.6])
    for (const z of [pz0 + 0.3, pz1 - 0.15]) {
      b.setPal(P.chalk).box(0.26, 2.35, 0.26, x, 0.12, z, { wobble: 0.01 });
      b.setPal(P.shrineRed).box(0.3, 0.25, 0.3, x, 0.12, z);
      b.setPal(P.shrineRed).box(0.3, 0.2, 0.3, x, 1.3, z);
      b.setPal(P.shrineGold).box(0.34, 0.2, 0.34, x, 2.3, z);
    }
  b.setPal(P.chalk).box(4.0, 0.3, pz1 - pz0 + 0.5, 0, 2.5, (pz0 + pz1) / 2, { wobble: 0.02 });
  b.setPal(P.shrineRed).box(4.1, 0.12, pz1 - pz0 + 0.6, 0, 2.8, (pz0 + pz1) / 2);
  // a low dome on the porch roof
  b.setPal(P.saffron).push().translate(0, 2.92, (pz0 + pz1) / 2).lathe([[0.9, 0], [0.85, 0.3], [0.55, 0.62], [0.05, 0.78]], 10, true).pop();
  // bells: one big at the entrance, a row along the front beam
  b.newObj();
  b.push().translate(0, 2.45, pz1 - 0.3);
  bell(b, 1.5);
  b.pop();
  for (let i = 0; i < 7; i++) {
    b.push().translate(-1.35 + i * 0.45, 2.48, pz1 + 0.05);
    bell(b, 0.6);
    b.pop();
  }
  // marigold garlands between the front pillars
  const gz = pz1 - 0.1;
  garland(b, r, [-1.5, 2.35, gz], [0, 2.35, gz], 0.35);
  garland(b, r, [0, 2.35, gz], [1.5, 2.35, gz], 0.35);
  garland(b, r, [-1.5, 2.2, gz + 0.04], [1.5, 2.2, gz + 0.04], 0.6);
  // lamp pillar (deepastambha) and a basil planter
  b.newObj();
  const lx = 2.9, lz = 2.4;
  b.setPal(P.stoneWall).box(0.7, 0.3, 0.7, lx, 0, lz);
  b.setPal(P.stoneWall).push().translate(lx, 0.3, lz).cyl(0.18, 0.14, 2.6, 8).pop();
  for (let k = 0; k < 5; k++) {
    const yy = 0.9 + k * 0.42;
    b.setPal(P.stoneWall).push().translate(lx, yy, lz).cyl(0.32, 0.32, 0.05, 8).pop();
    b.setPal(P.lamp);
    for (let a = 0; a < 4; a++) {
      const ang = a * (Math.PI / 2) + k * 0.4;
      b.push().translate(lx + Math.cos(ang) * 0.28, yy + 0.06, lz + Math.sin(ang) * 0.28).blob(0.04, 0).pop();
    }
  }
  b.newObj();
  b.setPal(P.shrineRed).box(0.7, 0.7, 0.7, -2.9, 0, 2.3, { taper: 0.9 });
  b.setPal(P.leafDark).push().translate(-2.9, 0.95, 2.3).blob(0.32, 0, 0.3, [1, 0.8, 1], 5).pop();
}

/** Gateway arch at the foot of the stairs, spanning x = ±w/2, facing +z. */
export function gateway(b: GeoBuilder, r: Rng, w = 3.2) {
  b.newObj();
  const h = 3.4;
  for (const sx of [-1, 1]) {
    b.setPal(P.chalk).box(0.5, h, 0.5, sx * (w / 2 + 0.25), 0, 0, { wobble: 0.015 });
    b.setPal(P.shrineRed).box(0.56, 0.3, 0.56, sx * (w / 2 + 0.25), 0, 0);
    b.setPal(P.shrineGold).box(0.6, 0.18, 0.6, sx * (w / 2 + 0.25), h, 0);
  }
  b.setPal(P.saffron).box(w + 1.5, 0.5, 0.6, 0, h + 0.18, 0, { wobble: 0.01 });
  b.setPal(P.chalk).box(w + 1.2, 0.35, 0.5, 0, h + 0.68, 0, { taper: 0.8 });
  b.setPal(P.shrineGold).push().translate(0, h + 1.03, 0).lathe([[0.01, 0], [0.16, 0.06], [0.18, 0.18], [0.06, 0.38], [0.01, 0.45]], 8, true).pop();
  // painted panel on the lintel (made-up lettering in a cartouche)
  b.setPal(P.chalk).boxC(w * 0.7, 0.3, 0.04, 0, h + 0.43, 0.31);
  b.setPal(P.shrineRed);
  for (let i = 0; i < 6; i++) b.boxC(0.18, 0.14, 0.03, -w * 0.28 + i * (w * 0.112), h + 0.43, 0.34);
  // bells and a garland under the lintel
  for (let i = 0; i < 5; i++) {
    b.push().translate(-w / 2 + 0.4 + i * ((w - 0.8) / 4), h + 0.12, 0.2);
    bell(b, 0.55);
    b.pop();
  }
  const pts: V3[] = [[-w / 2, h - 0.1, 0.32], [w / 2, h - 0.1, 0.32]];
  garland(b, r, pts[0], pts[1], 0.45);
}
