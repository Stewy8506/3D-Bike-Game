import * as THREE from 'three';
import { GeoBuilder, type V2, type V3 } from '../geo/builder';
import { inkMaterial, castShadow } from '../render/inkMaterial';
import { P } from '../render/palette';

// A classic single-cylinder cruiser in the Meteor-350 mould: low stepped
// seat, teardrop tank, round headlamp in a chrome bucket, round speedo, wide
// pulled-back bars, long chrome exhaust, alloy wheels, fat fenders. No logos.
// Local frame: +z forward, +y up, +x the rider's left. Origin on the ground
// midway between the contact patches.

const AXLE_R = { z: -0.7, y: 0.31, r: 0.31 };
const AXLE_F = { z: 0.7, y: 0.33, r: 0.33 };
const HEAD = { z: 0.42, y: 0.94 };
const RAKE = Math.atan2(AXLE_F.z - HEAD.z, HEAD.y - AXLE_F.y); // fork angle from vertical

/** Lofts elliptic sections (z, halfWidth, top, bottom) into a closed solid. */
function loft(b: GeoBuilder, sections: [number, number, number, number][], seg = 12, xOff = 0) {
  const rings: V3[][] = sections.map(([z, hw, top, bot]) => {
    const cy = (top + bot) / 2, hh = (top - bot) / 2;
    const ring: V3[] = [];
    for (let k = 0; k < seg; k++) {
      const a = (k / seg) * Math.PI * 2;
      // superellipse for a fuller, hand-shaped section
      const c = Math.cos(a), s = Math.sin(a);
      const ex = Math.sign(c) * Math.pow(Math.abs(c), 0.8), ey = Math.sign(s) * Math.pow(Math.abs(s), 0.8);
      ring.push([xOff + ex * hw, cy + ey * hh, z]);
    }
    return ring;
  });
  for (let i = 0; i + 1 < rings.length; i++) {
    for (let k = 0; k < seg; k++) {
      const a = rings[i][k], bb = rings[i][(k + 1) % seg], c = rings[i + 1][(k + 1) % seg], d = rings[i + 1][k];
      b.quad(a, d, c, bb);
    }
  }
  // caps
  const first = rings[0], last = rings[rings.length - 1];
  const cf: V3 = [xOff, (sections[0][2] + sections[0][3]) / 2, sections[0][0]];
  const cl: V3 = [xOff, (sections[sections.length - 1][2] + sections[sections.length - 1][3]) / 2, sections[sections.length - 1][0]];
  for (let k = 0; k < seg; k++) {
    b.tri(cf, first[k], first[(k + 1) % seg]);
    b.tri(cl, last[(k + 1) % seg], last[k]);
  }
}

function wheel(b: GeoBuilder, r: number, width: number, disc: boolean) {
  b.push().rotateZ(Math.PI / 2); // lathe axis y -> x
  const tyre: V2[] = [
    [r - 0.085, -width * 0.7],
    [r - 0.045, -width],
    [r - 0.008, -width * 0.62],
    [r, 0],
    [r - 0.008, width * 0.62],
    [r - 0.045, width],
    [r - 0.085, width * 0.7],
  ];
  b.newObj();
  b.setPal(P.tyre).lathe(tyre, 18, true);
  // inner tyre wall closing the torus
  b.lathe([[r - 0.085, width * 0.7], [r - 0.09, 0], [r - 0.085, -width * 0.7]], 18, true);
  b.newObj();
  b.setPal(P.bikeBlack).lathe([[r - 0.095, -width * 0.6], [r - 0.088, -width * 0.62], [r - 0.088, width * 0.62], [r - 0.095, width * 0.6]], 18, true);
  b.setPal(P.chrome).lathe([[r - 0.1, -width * 0.66], [r - 0.093, -width * 0.66]], 18, true);
  // alloy spokes: 7 twin spokes
  b.setPal(P.bikeEngine);
  for (let k = 0; k < 7; k++) {
    const a = (k / 7) * Math.PI * 2;
    for (const off of [-0.08, 0.08]) {
      const aa = a + off;
      b.rod([Math.cos(a) * 0.05, -width * 0.25, Math.sin(a) * 0.05], [Math.cos(aa) * (r - 0.095), 0, Math.sin(aa) * (r - 0.095)], 0.011, 4);
    }
  }
  b.setPal(P.bikeEngine).cyl(0.055, 0.055, width * 1.6, 10, { y0: -width * 0.8, smooth: true });
  if (disc) {
    b.setPal(P.steelGrey).cyl(0.14, 0.14, 0.012, 16, { y0: -width * 0.9 });
    b.setPal(P.bikeBlack).push().translate(Math.cos(2.2) * 0.13, -width * 0.95, Math.sin(2.2) * 0.13).boxC(0.07, 0.05, 0.1).pop();
  }
  b.pop();
}

export class BikeModel {
  root = new THREE.Group();
  lean = new THREE.Group();
  body: THREE.Mesh;
  front = new THREE.Group();
  frontWheel: THREE.Mesh;
  rearWheel: THREE.Mesh;
  rider: THREE.Mesh;
  scarf: THREE.Mesh;
  headlamp = new THREE.Object3D();
  private wheelAngle = 0;

  constructor() {
    const mat = inkMaterial({ salt: 0.61 });
    const matDS = inkMaterial({ salt: 0.62, doubleSided: true });
    const sway = inkMaterial({ salt: 0.63, doubleSided: true, sway: 0.09 });

    // ---- body -------------------------------------------------------------
    const b = new GeoBuilder();
    // frame: backbone, down tubes, seat rails
    b.newObj();
    b.setPal(P.bikeBlack);
    b.tube([[0, HEAD.y - 0.02, HEAD.z - 0.02], [0, 0.86, 0.12], [0, 0.8, -0.2], [0, 0.78, -0.55]], 0.03, 5, false);
    for (const x of [0.07, -0.07]) {
      b.tube([[x * 0.4, HEAD.y - 0.1, HEAD.z - 0.04], [x, 0.36, 0.3], [x, 0.17, 0.12], [x, 0.18, -0.22], [x, 0.5, -0.4], [x, 0.76, -0.55]], 0.024, 5, false);
      // swingarm
      b.setPal(P.bikeBlack).tube([[x * 1.6, 0.32, -0.22], [x * 1.7, AXLE_R.y + 0.01, AXLE_R.z]], 0.03, 5, false);
      // rear shocks: chrome springs on black bodies
      b.setPal(P.chrome).rod([x * 1.8, AXLE_R.y + 0.05, AXLE_R.z + 0.08], [x * 1.8, 0.74, -0.47], 0.028, 6, true);
      b.setPal(P.bikeBlack).rod([x * 1.8, 0.62, -0.5], [x * 1.8, 0.75, -0.47], 0.034, 6);
    }
    // engine: crankcase, finned cylinder, head, round covers
    b.newObj();
    b.setPal(P.bikeEngine);
    b.boxC(0.26, 0.24, 0.42, 0, 0.36, 0.0, { wobble: 0.004 });
    b.setPal(P.bikeBlack).boxC(0.2, 0.08, 0.34, 0, 0.21, 0.0);
    b.push().translate(0.0, 0.47, 0.13).rotateX(-0.18);
    for (let k = 0; k < 8; k++) {
      const s = 0.21 - k * 0.006;
      b.setPal(k % 2 ? P.bikeEngine : P.steelGrey).boxC(s * 0.95, 0.022, s, 0, 0.02 + k * 0.034, 0);
    }
    b.setPal(P.bikeEngine).boxC(0.12, 0.3, 0.12, 0, 0.14, 0);
    b.setPal(P.steelGrey).boxC(0.2, 0.08, 0.2, 0, 0.32, 0);
    b.setPal(P.bikeEngine).boxC(0.14, 0.05, 0.15, 0, 0.38, 0);
    b.pop();
    // round chrome engine covers either side
    for (const x of [0.135, -0.135]) {
      b.setPal(P.chrome).push().translate(x, 0.36, -0.02).rotateZ(Math.PI / 2).cyl(0.105, 0.09, 0.03, 14, { y0: x > 0 ? 0 : -0.03, smooth: true }).pop();
    }
    b.setPal(P.chrome).push().translate(-0.14, 0.42, 0.14).rotateZ(Math.PI / 2).cyl(0.055, 0.05, 0.03, 12, { y0: -0.03 }).pop();
    // exhaust (rider's right, -x): header sweeping down and a long silencer
    b.newObj();
    b.setPal(P.chrome);
    b.tube([[-0.04, 0.72, 0.26], [-0.08, 0.6, 0.38], [-0.12, 0.36, 0.38], [-0.15, 0.24, 0.22], [-0.17, 0.25, -0.05], [-0.19, 0.3, -0.3]], 0.026, 6, true);
    b.push().translate(-0.2, 0.31, -0.32).rotateX(-Math.PI / 2 + 0.17);
    b.cyl(0.05, 0.042, 0.62, 10, { smooth: true });
    b.setPal(P.metalDark).cyl(0.036, 0.036, 0.02, 8, { y0: 0.62 });
    b.pop();
    // fuel tank: the teardrop
    b.newObj();
    b.setPal(P.bikePaint);
    loft(b, [
      [-0.02, 0.05, 0.84, 0.78],
      [0.04, 0.115, 0.9, 0.74],
      [0.14, 0.155, 0.95, 0.72],
      [0.26, 0.165, 0.975, 0.73],
      [0.37, 0.15, 0.975, 0.76],
      [0.45, 0.11, 0.955, 0.8],
      [0.5, 0.05, 0.93, 0.85],
    ], 14);
    // knee pads and a chrome cap
    b.setPal(P.seat);
    for (const x of [0.15, -0.15]) b.push().translate(x, 0.84, 0.12).rotateZ(x > 0 ? -0.3 : 0.3).boxC(0.025, 0.08, 0.12).pop();
    b.setPal(P.chrome).push().translate(0, 0.97, 0.3).cyl(0.035, 0.035, 0.02, 10).pop();
    // a thin painted coachline along the tank (cream) - no badges
    b.setPal(P.bikePaint2);
    for (const x of [0.158, -0.158]) b.push().translate(x, 0.875, 0.24).rotateZ(x > 0 ? -0.1 : 0.1).boxC(0.004, 0.012, 0.3).pop();
    // seat: low scooped rider seat and a higher pillion step
    b.newObj();
    b.setPal(P.seat);
    loft(b, [
      [-0.47, 0.1, 0.8, 0.72],
      [-0.38, 0.17, 0.79, 0.7],
      [-0.2, 0.18, 0.77, 0.69],
      [-0.06, 0.13, 0.79, 0.72],
      [0.0, 0.07, 0.81, 0.76],
    ], 12);
    loft(b, [
      [-0.78, 0.08, 0.86, 0.8],
      [-0.7, 0.11, 0.88, 0.79],
      [-0.55, 0.12, 0.88, 0.78],
      [-0.47, 0.1, 0.85, 0.76],
    ], 10);
    // side panel and battery box
    b.newObj();
    b.setPal(P.bikePaint);
    for (const x of [0.12, -0.12]) b.boxC(0.04, 0.16, 0.2, x, 0.6, -0.3, { wobble: 0.003 });
    b.setPal(P.bikeBlack).boxC(0.2, 0.18, 0.18, 0, 0.58, -0.28);
    // rear fender with tail lamp and plate holder
    b.newObj();
    b.setPal(P.bikePaint);
    const fr = AXLE_R.r + 0.06;
    for (let k = 0; k < 9; k++) {
      const a0 = 0.35 + (k / 9) * 1.75, a1 = 0.35 + ((k + 1) / 9) * 1.75;
      const p = (a: number, x: number, rr: number): V3 => [x, AXLE_R.y + Math.sin(a) * rr, AXLE_R.z - Math.cos(a) * rr * 1.0 + 0.0];
      b.quad(p(a0, 0.1, fr), p(a1, 0.1, fr), p(a1, -0.1, fr), p(a0, -0.1, fr));
      b.quad(p(a0, 0.1, fr - 0.01), p(a0, -0.1, fr - 0.01), p(a1, -0.1, fr - 0.01), p(a1, 0.1, fr - 0.01));
      for (const x of [0.1, -0.1]) b.quad(p(a0, x, fr), p(a0, x, fr - 0.03), p(a1, x, fr - 0.03), p(a1, x, fr));
    }
    b.setPal(P.tailLamp).boxC(0.12, 0.06, 0.05, 0, 0.72, -1.02);
    b.setPal(P.chrome).boxC(0.13, 0.015, 0.06, 0, 0.755, -1.02);
    b.setPal(P.metalDark).boxC(0.2, 0.12, 0.012, 0, 0.6, -1.03);
    b.setPal(P.chrome);
    for (const x of [0.13, -0.13]) b.rod([x * 0.6, 0.7, -0.97], [x * 1.5, 0.7, -0.99], 0.01, 4);
    for (const x of [0.2, -0.2]) b.setPal(P.marigold).push().translate(x, 0.7, -0.99).cyl(0.025, 0.02, 0.05, 6).pop();
    // footpegs forward (cruiser) and the rear pegs
    b.setPal(P.bikeBlack);
    for (const x of [0.22, -0.22]) {
      b.rod([x * 0.4, 0.28, 0.27], [x, 0.3, 0.29], 0.018, 5);
      b.rod([x * 0.5, 0.45, -0.5], [x * 1.1, 0.45, -0.52], 0.014, 4);
    }
    // a rolled canvas duffel strapped across the pillion seat
    b.newObj();
    b.setPal(P.jacket);
    b.push().translate(0, 0.98, -0.62).rotateZ(Math.PI / 2).cyl(0.11, 0.11, 0.44, 10, { y0: -0.22, smooth: true }).pop();
    b.setPal(P.seat);
    for (const z of [-0.66, -0.58]) b.push().translate(0, 0.98, z).rotateZ(Math.PI / 2).cyl(0.116, 0.116, 0.02, 10, { y0: -0.01 }).pop();
    this.body = new THREE.Mesh(b.toGeometry(), mat);

    // ---- front assembly (steers about the rake axis) -----------------------
    const f = new GeoBuilder();
    const ax = AXLE_F.z - HEAD.z, ay = AXLE_F.y - HEAD.y; // fork vector, head -> axle
    f.newObj();
    for (const x of [0.085, -0.085]) {
      f.setPal(P.chrome).rod([x, 0, 0], [x, ay * 0.55, ax * 0.55], 0.024, 8, true);
      f.setPal(P.bikeBlack).rod([x, ay * 0.55, ax * 0.55], [x, ay, ax], 0.032, 8, true);
    }
    // yokes
    f.setPal(P.bikeEngine).boxC(0.24, 0.04, 0.08, 0, 0.0, 0.0);
    f.setPal(P.bikeEngine).boxC(0.22, 0.035, 0.07, 0, -0.12, 0.04);
    // headlamp: chrome bucket, cream glass, bezel ring
    f.newObj();
    const hl = { y: -0.05, z: 0.13 };
    f.push().translate(0, hl.y, hl.z).rotateX(Math.PI / 2);
    f.setPal(P.chrome).lathe([[0.03, -0.07], [0.075, -0.06], [0.098, -0.02], [0.1, 0.02], [0.1, 0.03]], 14, true);
    f.setPal(P.chrome).lathe([[0.1, 0.03], [0.108, 0.035], [0.108, 0.045], [0.095, 0.05]], 14, true);
    f.setPal(P.headlampGlass).cyl(0.094, 0.094, 0.012, 14, { y0: 0.04 });
    f.pop();
    // headlamp ears
    f.setPal(P.bikeBlack);
    for (const x of [0.09, -0.09]) f.rod([x, -0.04, 0.02], [x * 1.15, hl.y, hl.z - 0.04], 0.012, 4);
    // speedo pod (round, cream face, facing the rider)
    f.newObj();
    f.push().translate(0, 0.12, -0.02).rotateX(-0.9);
    f.setPal(P.chrome).cyl(0.062, 0.058, 0.05, 12, { smooth: true });
    f.setPal(P.speedoFace).cyl(0.052, 0.052, 0.008, 12, { y0: 0.05 });
    f.setPal(P.saffron).boxC(0.004, 0.003, 0.04, 0.0, 0.06, 0.012);
    f.pop();
    // wide pulled-back bars, grips, levers, mirrors
    f.newObj();
    f.setPal(P.chrome);
    const bar: V3[] = [[0.38, 0.13, -0.24], [0.33, 0.13, -0.2], [0.24, 0.12, -0.06], [0.12, 0.09, 0.0], [0, 0.085, 0.01], [-0.12, 0.09, 0.0], [-0.24, 0.12, -0.06], [-0.33, 0.13, -0.2], [-0.38, 0.13, -0.24]];
    f.tube(bar, 0.012, 6, true);
    f.setPal(P.bikeBlack);
    for (const x of [1, -1]) {
      f.rod([x * 0.34, 0.13, -0.21], [x * 0.43, 0.135, -0.27], 0.018, 6, true);
      f.rod([x * 0.27, 0.13, -0.11], [x * 0.4, 0.12, -0.18], 0.007, 3);
      f.setPal(P.chrome).rod([x * 0.24, 0.12, -0.08], [x * 0.3, 0.38, -0.09], 0.007, 4);
      f.push().translate(x * 0.31, 0.42, -0.1).rotateX(Math.PI / 2 - 0.2);
      f.setPal(P.chrome).cyl(0.045, 0.045, 0.02, 10);
      f.setPal(P.visor).cyl(0.038, 0.038, 0.005, 10, { y0: -0.004 });
      f.pop();
      f.setPal(P.bikeBlack);
    }
    // front indicators
    for (const x of [0.17, -0.17]) {
      f.setPal(P.chrome).rod([x * 0.5, -0.12, 0.05], [x, -0.12, 0.06], 0.008, 4);
      f.setPal(P.marigold).push().translate(x, -0.12, 0.06).rotateX(Math.PI / 2).cyl(0.022, 0.018, 0.05, 6).pop();
    }
    // front fender (rotates with steering, not with the wheel)
    f.newObj();
    f.setPal(P.bikePaint);
    const ffr = AXLE_F.r + 0.045;
    for (let k = 0; k < 8; k++) {
      const a0 = -0.45 + (k / 8) * 2.4, a1 = -0.45 + ((k + 1) / 8) * 2.4;
      const p = (a: number, x: number, rr: number): V3 => [x, ay + Math.sin(a) * rr, ax + Math.cos(a) * rr];
      f.quad(p(a0, 0.075, ffr), p(a0, -0.075, ffr), p(a1, -0.075, ffr), p(a1, 0.075, ffr));
      f.quad(p(a0, 0.075, ffr - 0.01), p(a1, 0.075, ffr - 0.01), p(a1, -0.075, ffr - 0.01), p(a0, -0.075, ffr - 0.01));
      for (const x of [0.075, -0.075]) f.quad(p(a0, x, ffr), p(a1, x, ffr), p(a1, x, ffr - 0.03), p(a0, x, ffr - 0.03));
    }
    const frontMesh = new THREE.Mesh(f.toGeometry(), mat);
    this.front.add(frontMesh);
    this.front.position.set(0, HEAD.y, HEAD.z);
    this.headlamp.position.set(0, hl.y, hl.z + 0.06);
    this.front.add(this.headlamp);

    // wheels
    const fw = new GeoBuilder();
    wheel(fw, AXLE_F.r, 0.055, true);
    this.frontWheel = new THREE.Mesh(fw.toGeometry(), mat);
    this.frontWheel.position.set(0, ay, ax);
    this.front.add(this.frontWheel);
    const rw = new GeoBuilder();
    wheel(rw, AXLE_R.r, 0.07, false);
    this.rearWheel = new THREE.Mesh(rw.toGeometry(), mat);
    this.rearWheel.position.set(0, AXLE_R.y, AXLE_R.z);

    // ---- rider -------------------------------------------------------------
    const r = new GeoBuilder();
    r.newObj();
    // legs: jeans, forward-set boots
    for (const x of [1, -1]) {
      r.setPal(P.jeans);
      r.tube([[x * 0.1, 0.86, -0.2], [x * 0.17, 0.9, -0.02], [x * 0.2, 0.88, 0.13]], 0.078, 7, true);
      r.tube([[x * 0.2, 0.88, 0.13], [x * 0.21, 0.6, 0.22], [x * 0.215, 0.38, 0.27]], 0.062, 7, true);
      r.setPal(P.boots);
      r.push().translate(x * 0.215, 0.33, 0.3).boxC(0.1, 0.12, 0.22, 0, 0, 0, { taper: 0.85 }).pop();
      r.boxC(0.1, 0.05, 0.24, x * 0.215, 0.27, 0.31);
    }
    // torso in a waxed jacket, slightly reclined
    r.newObj();
    r.setPal(P.jacket);
    loft(r, [
      [-0.31, 0.05, 1.42, 1.0],
      [-0.27, 0.17, 1.48, 0.86],
      [-0.2, 0.19, 1.45, 0.84],
      [-0.12, 0.17, 1.38, 0.86],
      [-0.07, 0.1, 1.3, 0.92],
    ], 12);
    // collar and a marigold scarf knot
    r.setPal(P.scarf).push().translate(0, 1.46, -0.19).cyl(0.085, 0.075, 0.07, 10, { smooth: true }).pop();
    // arms reaching to the wide bars
    for (const x of [1, -1]) {
      const grip: V3 = [x * 0.4, HEAD.y + 0.135, HEAD.z - 0.255];
      r.setPal(P.jacket).tube([[x * 0.2, 1.4, -0.22], [x * 0.29, 1.22, -0.12], [x * 0.33, 1.16, -0.02]], 0.058, 7, true);
      r.setPal(P.jacket).tube([[x * 0.33, 1.16, -0.02], [x * 0.37, 1.11, 0.08], grip], 0.05, 7, true);
      r.setPal(P.gloves).push().translate(grip[0], grip[1], grip[2]).blob(0.045, 1, 0.1).pop();
    }
    // head: open-face helmet, goggles, face
    r.newObj();
    r.setPal(P.skin).push().translate(0, 1.58, -0.18).blob(0.085, 1, 0.05, [0.9, 1.05, 0.95]).pop();
    r.setPal(P.helmet).push().translate(0, 1.63, -0.21).blob(0.14, 2, 0.0, [0.95, 0.92, 1.05]).pop();
    r.setPal(P.helmet).push().translate(0, 1.6, -0.08).rotateX(0.3).boxC(0.22, 0.03, 0.06).pop();
    r.setPal(P.visor).push().translate(0, 1.66, -0.08).rotateX(-0.1).boxC(0.2, 0.06, 0.04).pop();
    r.setPal(P.seat).push().translate(0, 1.66, -0.2).cyl(0.142, 0.142, 0.025, 14, { caps: false }).pop();
    this.rider = new THREE.Mesh(r.toGeometry(), matDS);

    // scarf tail streaming back (sways)
    const sc = new GeoBuilder();
    sc.newObj();
    sc.setPal(P.scarf);
    sc.card([0.03, 0.0, 0], [0.06, -0.02, -0.18], [0.04, -0.09, -0.36], [0.0, -0.05, 0.0]);
    sc.card([-0.02, 0.0, 0], [0.0, -0.04, -0.14], [-0.03, -0.1, -0.28], [-0.05, -0.04, 0.0]);
    this.scarf = new THREE.Mesh(sc.toGeometry(), sway);
    this.scarf.position.set(0.04, 1.45, -0.28);
    this.scarf.rotation.y = 0.15;

    this.lean.add(this.body, this.front, this.rearWheel, this.rider, this.scarf);
    this.root.add(this.lean);
    castShadow(this.root);
    void matDS;
  }

  private _m = new THREE.Matrix4();
  private _q = new THREE.Quaternion();
  private _q2 = new THREE.Quaternion();
  private _up = new THREE.Vector3();
  private _f = new THREE.Vector3();
  private _l = new THREE.Vector3();

  /**
   * Places the model. `up` and `fwd` define the chassis orientation (ground
   * normal or flight attitude); lean/roll rotate about the forward axis at
   * the ground line, `pitch` about the left axis.
   */
  update(pos: THREE.Vector3, fwd: THREE.Vector3, up: THREE.Vector3, lean: number, steer: number, speed: number, dt: number, roll = 0) {
    this._up.copy(up).normalize();
    this._f.copy(fwd).addScaledVector(this._up, -fwd.dot(this._up)).normalize();
    this._l.crossVectors(this._up, this._f).normalize();
    this._m.makeBasis(this._l, this._up, this._f);
    this.root.quaternion.setFromRotationMatrix(this._m);
    this.root.position.copy(pos);
    // lean (+ = toward the rider's left) plus any trick roll
    this.lean.rotation.set(0, 0, 0);
    this._q.setFromAxisAngle(new THREE.Vector3(0, 0, 1), -lean + roll);
    // roll about the centre of mass rather than the contact line
    const pivot = new THREE.Vector3(0, roll !== 0 ? 0.6 : 0, 0);
    this.lean.quaternion.copy(this._q);
    this.lean.position.copy(pivot).sub(pivot.clone().applyQuaternion(this._q));
    // steering about the rake axis
    const axis = new THREE.Vector3(0, Math.cos(RAKE), -Math.sin(RAKE)).normalize();
    this._q2.setFromAxisAngle(axis, steer);
    this.front.quaternion.copy(this._q2);
    // wheels
    this.wheelAngle += (speed / 0.32) * dt;
    this.frontWheel.rotation.set(this.wheelAngle, 0, 0);
    this.rearWheel.rotation.set(this.wheelAngle * (AXLE_F.r / AXLE_R.r), 0, 0);
    // rider: slight bob and a lean into the turn
    this.rider.position.y = Math.sin(this.wheelAngle * 0.05) * 0.004;
    this.rider.rotation.z = -lean * 0.15;
    this.root.updateMatrixWorld(true);
  }

  headlampWorld(out: THREE.Vector3) {
    return this.headlamp.getWorldPosition(out);
  }
}
