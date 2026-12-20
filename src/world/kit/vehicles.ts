import { GeoBuilder } from '../../geo/builder';
import { P } from '../../render/palette';
import type { Rng } from '../../core/math';

// Parked vehicles: step-through scooters, a three-wheeler, a fruit cart.
// Built along +z (front), standing on y = 0.

/** Small wheel with its axle along x, centred at (x, r, z). */
function wheel(b: GeoBuilder, x: number, z: number, r: number, w: number) {
  b.push().translate(x - w / 2, r, z).rotateZ(-Math.PI / 2);
  b.setPal(P.tyre).cyl(r, r, w, 10, { smooth: true, capPal: P.metalDark });
  b.pop();
  b.setPal(P.chrome).push().translate(x - w / 2 - 0.01, r, z).rotateZ(-Math.PI / 2).cyl(r * 0.45, r * 0.45, w + 0.02, 8).pop();
}

export const SCOOTER_COLS = [P.washTeal, P.plasticRed, P.cloth2, P.washYellow, P.chalk, P.shutterGreen, P.cloth6];

/** Step-through scooter on its side stand. */
export function scooter(b: GeoBuilder, r: Rng) {
  const col = r.pick(SCOOTER_COLS);
  b.newObj();
  b.push().rotateZ(0.08); // leaning on the stand
  wheel(b, 0, -0.62, 0.21, 0.1);
  wheel(b, 0, 0.6, 0.21, 0.1);
  // rear cowl (engine cover) and seat
  b.newObj();
  b.setPal(col).box(0.5, 0.42, 0.78, 0, 0.3, -0.45, { taper: 0.85 });
  b.setPal(P.seat).box(0.36, 0.1, 0.62, 0, 0.72, -0.42);
  b.setPal(P.tailLamp).boxC(0.16, 0.06, 0.04, 0, 0.6, -0.85);
  // floorboard and leg shield
  b.setPal(P.metalDark).box(0.34, 0.08, 0.5, 0, 0.24, 0.12);
  b.setPal(col).push().translate(0, 0.28, 0.42).rotateX(-0.18).box(0.48, 0.62, 0.09).pop();
  // steering column, handlebar with headlamp
  b.setPal(col).push().translate(0, 0.25, 0.55).rotateX(-0.3).cyl(0.06, 0.05, 0.75, 6).pop();
  b.setPal(P.metalDark).rod([-0.33, 1.0, 0.36], [0.33, 1.0, 0.36], 0.018, 4);
  b.setPal(col).boxC(0.3, 0.16, 0.2, 0, 1.0, 0.4);
  b.setPal(P.headlampGlass).boxC(0.13, 0.1, 0.03, 0, 1.0, 0.51);
  b.setPal(P.chrome);
  b.rod([-0.3, 1.0, 0.36], [-0.34, 1.16, 0.33], 0.01, 3);
  b.rod([0.3, 1.0, 0.36], [0.34, 1.16, 0.33], 0.01, 3);
  // front fender
  b.setPal(col).box(0.18, 0.08, 0.36, 0, 0.42, 0.6);
  b.pop();
}

/** Three-wheeler taxi: green body, yellow canvas roof. */
export function autoRickshaw(b: GeoBuilder, r: Rng) {
  const body = r.chance(0.5) ? P.plasticGreen : P.kerbBlack;
  b.newObj();
  wheel(b, 0, 1.05, 0.22, 0.14);
  wheel(b, -0.58, -0.55, 0.22, 0.14);
  wheel(b, 0.72, -0.55, 0.22, 0.14);
  b.newObj();
  // floor pan and rear body
  b.setPal(body).box(1.3, 0.2, 1.75, 0, 0.3, -0.25, { wobble: 0.01 });
  b.setPal(body).box(1.32, 0.55, 0.85, 0, 0.5, -0.7, { taper: 0.96 });
  // nose: narrow front cowl with the headlamp
  b.setPal(body).push().translate(0, 0.3, 0.75).box(0.6, 0.72, 0.5, 0, 0, 0, { taper: 0.75 }).pop();
  b.setPal(P.headlampGlass).push().translate(0, 0.82, 1.0).rotateX(Math.PI / 2).cyl(0.08, 0.08, 0.04, 8).pop();
  // windscreen frame
  b.setPal(P.metalDark);
  b.rod([-0.55, 0.95, 0.55], [-0.5, 1.6, 0.42], 0.025, 4);
  b.rod([0.55, 0.95, 0.55], [0.5, 1.6, 0.42], 0.025, 4);
  b.setPal(P.window).push().translate(0, 1.3, 0.5).rotateX(-0.18).boxC(1.0, 0.55, 0.02).pop();
  // seats
  b.setPal(P.seat).box(1.1, 0.14, 0.42, 0, 0.78, -0.75);
  b.setPal(P.seat).box(1.1, 0.5, 0.1, 0, 0.9, -1.02);
  b.setPal(P.seat).box(0.36, 0.1, 0.34, 0, 0.85, 0.2);
  // handlebar
  b.setPal(P.metalDark).rod([-0.28, 1.05, 0.45], [0.28, 1.05, 0.45], 0.02, 4);
  // canvas roof: a rounded hood on thin posts
  b.newObj();
  b.setPal(P.truckYellow);
  b.push().translate(0, 1.62, -0.18);
  b.box(1.36, 0.12, 1.62, 0, 0, 0, { wobble: 0.01 });
  b.box(1.2, 0.08, 1.5, 0, 0.12, 0);
  b.pop();
  b.setPal(P.truckYellow).box(1.34, 0.72, 0.06, 0, 0.92, -1.08);
  b.setPal(P.metalDark);
  for (const x of [-0.64, 0.64]) b.rod([x, 0.75, -1.0], [x, 1.62, -1.0], 0.02, 3);
  b.setPal(P.tailLamp).boxC(0.1, 0.06, 0.02, -0.5, 0.65, -1.13);
  b.setPal(P.tailLamp).boxC(0.1, 0.06, 0.02, 0.5, 0.65, -1.13);
}

/** Fruit cart: a flat wooden bed on two cycle wheels, piled with fruit. */
export function fruitCart(b: GeoBuilder, r: Rng) {
  b.newObj();
  b.setPal(P.metalDark);
  for (const x of [-0.75, 0.75]) {
    b.push().translate(x, 0.38, 0).rotateZ(Math.PI / 2);
    b.lathe([[0.32, -0.03], [0.38, 0], [0.32, 0.03], [0.32, -0.03]], 12, true);
    b.pop();
    b.rod([x, 0.38, 0], [x * 0.9, 0.72, 0], 0.025, 3);
  }
  b.setPal(P.wood).box(1.5, 0.1, 1.0, 0, 0.72, 0, { wobble: 0.01 });
  b.setPal(P.woodDark).rod([0, 0.75, -0.5], [0, 0.6, -1.4], 0.03, 4);
  b.setPal(P.woodDark).rod([0, 0.75, 0.5], [0, 0.0, 0.5], 0.03, 4);
  // fruit heaps
  const fruit = [P.marigold, P.flagYellow, P.flagGreen, P.flowerOrange, P.flagRed];
  for (let i = 0; i < 4; i++) {
    b.newObj();
    const pal = fruit[(i + r.int(0, 4)) % fruit.length];
    b.setPal(pal);
    const x = -0.5 + (i % 2) * 1.0 - 0.0, z = -0.22 + Math.floor(i / 2) * 0.44;
    for (let k = 0; k < 6; k++) {
      b.push().translate(x + r.range(-0.2, 0.2), 0.86 + (k > 3 ? 0.11 : 0), z + r.range(-0.12, 0.12));
      b.blob(0.075, 0, 0.1, [1, 1, 1], k + i * 7);
      b.pop();
    }
  }
  // big umbrella
  b.newObj();
  b.setPal(P.metalDark).rod([0.6, 0.75, 0.3], [0.6, 2.3, 0.3], 0.02, 3);
  b.push().translate(0.6, 2.25, 0.3);
  b.setPal(r.pick([P.flagBlue, P.flagRed, P.marigold])).cyl(1.05, 0.02, 0.38, 8, { caps: false });
  b.lathe([[0.02, 0.38], [1.05, 0.0]], 8, false);
  b.pop();
}
