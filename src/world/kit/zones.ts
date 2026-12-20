import { GeoBuilder, type V3 } from '../../geo/builder';
import { P } from '../../render/palette';
import type { Rng } from '../../core/math';
import { FLAG_COLS } from './props';

// Landmarks of the other zones: windmill, painted truck, charpai, cairn,
// prayer flags, mountain lodge, dhaba. Local frame: y up, +z front.

export function windmill(b: GeoBuilder, r: Rng, h = 11) {
  b.newObj();
  b.setPal(P.metalDark).box(0.9, 0.5, 0.9, 0, 0, 0);
  b.setPal(P.windmill);
  b.push().translate(0, 0.3, 0).cyl(0.42, 0.18, h, 8, { smooth: true }).pop();
  b.setPal(P.windmill).push().translate(0, h + 0.2, 0.25).blob(0.38, 1, 0.03, [1, 0.9, 1.4], 2).pop();
  b.newObj();
  b.push().translate(0, h + 0.25, 0.8).rotateZ(r.range(0, 6));
  for (let k = 0; k < 3; k++) {
    b.push().rotateZ((k / 3) * Math.PI * 2);
    b.setPal(P.windmill).boxC(0.45, 4.6, 0.05, 0.1, 2.5, 0);
    b.setPal(P.flagRed).boxC(0.45, 0.8, 0.06, 0.1, 4.5, 0);
    b.pop();
  }
  b.setPal(P.metalDark).push().rotateX(Math.PI / 2).cyl(0.16, 0.16, 0.3, 6).pop();
  b.pop();
}

/** Brightly painted flatbed truck, nose toward +z. */
export function truck(b: GeoBuilder, r: Rng) {
  const body = r.pick([P.truckOrange, P.truckTeal, P.truckRed, P.truckYellow, P.truckBlue]);
  const trim = r.pick([P.chalk, P.flagYellow, P.signRed]);
  b.newObj();
  for (const z of [1.5, -2.3, -3.4]) for (const x of [-1.05, 1.05]) {
    b.push().translate(x, 0.5, z).rotateZ(Math.PI / 2);
    b.setPal(P.tyre).cyl(0.5, 0.5, 0.34, 10, { smooth: true, y0: -0.17, capPal: P.metalDark });
    b.pop();
  }
  b.setPal(P.metalDark).box(1.7, 0.3, 6.6, 0, 0.6, -1.0);
  // cab
  b.newObj();
  b.setPal(body).box(2.3, 1.9, 1.9, 0, 0.85, 1.55, { wobble: 0.015 });
  b.setPal(body).box(2.3, 0.95, 1.1, 0, 0.85, 2.55, { taper: 0.96 });
  b.setPal(P.window).box(2.0, 0.7, 0.05, 0, 1.75, 2.52);
  b.setPal(P.window).box(0.05, 0.6, 1.2, 1.17, 1.75, 1.55);
  b.setPal(P.window).box(0.05, 0.6, 1.2, -1.17, 1.75, 1.55);
  b.setPal(trim).box(2.34, 0.1, 2.0, 0, 2.2, 1.55);
  b.setPal(P.chrome).box(2.0, 0.5, 0.12, 0, 0.6, 3.1);
  b.setPal(P.headlampGlass).boxC(0.3, 0.2, 0.05, -0.8, 1.05, 3.12);
  b.setPal(P.headlampGlass).boxC(0.3, 0.2, 0.05, 0.8, 1.05, 3.12);
  // flat bed with raised sides, painted panel and a tarp
  b.newObj();
  b.setPal(P.wood).box(2.4, 0.18, 4.7, 0, 0.9, -1.7);
  b.setPal(body).box(2.4, 0.9, 0.1, 0, 1.08, -4.0);
  b.setPal(body).box(0.1, 0.9, 4.7, 1.2, 1.08, -1.7);
  b.setPal(body).box(0.1, 0.9, 4.7, -1.2, 1.08, -1.7);
  b.setPal(trim);
  for (const sx of [-1, 1]) b.boxC(0.12, 0.2, 4.7, sx * 1.2, 1.55, -1.7);
  b.setPal(r.pick([P.cloth2, P.tinRust, P.flagGreen, P.cloth5])).push().translate(0, 2.0, -1.8).scale(1, 0.55, 1).blob(1.35, 1, 0.1, [1, 1, 1.9], r.int(0, 99)).pop();
  b.setPal(P.rope).boxC(2.5, 0.04, 0.04, 0, 1.9, -1.2);
  // made-up lettering band and a mirror on the cab
  b.setPal(P.signWhite);
  for (let i = 0; i < 6; i++) b.boxC(0.16, 0.22, 0.03, -0.9 + i * 0.35, 1.18, -4.06);
  b.setPal(P.metalDark).rod([1.25, 1.9, 2.3], [1.55, 1.9, 2.4], 0.02, 3);
}

export function charpai(b: GeoBuilder, r: Rng) {
  b.newObj();
  b.setPal(P.woodDark);
  for (const [x, z] of [[-0.45, -0.9], [0.45, -0.9], [-0.45, 0.9], [0.45, 0.9]] as const) b.box(0.08, 0.42, 0.08, x, 0, z);
  b.setPal(P.wood).box(1.0, 0.07, 2.0, 0, 0.42, 0);
  b.setPal(r.pick([P.cloth1, P.cloth3, P.cloth2, P.cloth6])).box(0.84, 0.03, 1.84, 0, 0.5, 0);
  b.setPal(P.rope);
  for (let i = 0; i < 4; i++) b.boxC(0.84, 0.02, 0.03, 0, 0.53, -0.7 + i * 0.47);
}

export function cairn(b: GeoBuilder, r: Rng, s = 1) {
  b.newObj();
  b.setPal(P.rock);
  let y = 0;
  const n = r.int(4, 6);
  for (let i = 0; i < n; i++) {
    const rad = 0.38 * s * (1 - i * 0.13);
    b.push().translate(r.range(-0.03, 0.03), y + rad * 0.45, r.range(-0.03, 0.03));
    b.blob(rad, 0, 0.18, [1.2, 0.55, 1.1], r.int(0, 999));
    b.pop();
    y += rad * 0.8;
  }
}

/** Two poles with a sagging string of prayer flags along local x (length L). */
export function prayerFlags(b: GeoBuilder, r: Rng, L = 9, h = 3.6) {
  b.newObj();
  b.setPal(P.woodDark);
  for (const x of [-L / 2, L / 2]) b.rod([x, -0.2, 0], [x + (x > 0 ? 0.2 : -0.2), h + 0.5, 0], 0.045, 4);
  const pts: V3[] = [];
  const n = 14;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    pts.push([-L / 2 + t * L, h - 4 * t * (1 - t) * 0.5, 0]);
  }
  b.setPal(P.rope).tube(pts, 0.012, 3, false);
  b.newObj();
  const order = [P.flagBlue, P.flagWhite, P.flagRed, P.flagGreen, P.flagYellow];
  for (let i = 0; i < n * 2; i++) {
    const t = (i + 0.5) / (n * 2);
    const x = -L / 2 + t * L, y = h - 4 * t * (1 - t) * 0.5;
    b.setPal(order[i % 5]);
    const w = (L / (n * 2)) * 0.85, hh = 0.4 + r.range(0, 0.04);
    b.card([x - w / 2, y, 0], [x + w / 2, y, 0], [x + w / 2 + 0.02, y - hh, 0.06], [x - w / 2, y - hh * 0.95, 0.03]);
  }
}

/** Timber mountain lodge with a steep tin roof, chimney and porch. */
export function lodge(b: GeoBuilder, r: Rng) {
  const w = 9, d = 6.4, H = 3.1;
  b.newObj();
  b.setPal(P.stoneWall).box(w + 0.3, 3.2, d + 0.3, 0, -3.0, 0, { wobble: 0.04 });
  b.newObj();
  b.setPal(P.woodDark).box(w, H, d, 0, 0.1, 0, { wobble: 0.025 });
  b.setPal(P.wood);
  for (let k = 0; k < 9; k++) b.box(w + 0.12, 0.12, d + 0.12, 0, 0.3 + k * 0.33, 0, { wobble: 0.01 });
  // gabled roof
  b.newObj();
  b.setPal(P.tin);
  b.push().translate(0, H + 0.1, 0).prism([[-w / 2 - 0.7, 0], [w / 2 + 0.7, 0], [0, 2.3]], d + 1.2).pop();
  b.setPal(P.tinRust).push().translate(0, H + 0.1, 0).prism([[-w / 2 - 0.7, -0.05], [w / 2 + 0.7, -0.05], [0, 2.25]], d + 1.0, { noCaps: true }).pop();
  // chimney with stacked smoke puffs
  b.newObj();
  b.setPal(P.stoneWall).box(0.8, 2.6, 0.8, w / 2 - 1.2, H, -d / 4);
  b.newObj();
  b.setPal(P.smoke);
  for (let k = 0; k < 5; k++) b.push().translate(w / 2 - 1.2 + k * 0.35, H + 3.0 + k * 0.9, -d / 4 + k * 0.15).blob(0.35 + k * 0.17, 1, 0.12, [1, 0.8, 1], k).pop();
  // porch with posts, door, windows glowing warm
  b.newObj();
  b.setPal(P.wood).box(w + 0.6, 0.18, 2.2, 0, 0.0, d / 2 + 1.1);
  for (const x of [-w / 2 + 0.3, 0, w / 2 - 0.3]) b.box(0.18, 2.8, 0.18, x, 0.1, d / 2 + 2.0, { wobble: 0.01 });
  b.setPal(P.woodDark).box(w + 0.6, 0.2, 2.3, 0, 2.9, d / 2 + 1.1);
  b.setPal(P.door).box(1.1, 2.2, 0.08, 0, 0.1, d / 2 + 0.04);
  for (const x of [-3, -1.8, 1.8, 3]) {
    b.setPal(P.chalk).boxC(1.1, 1.0, 0.06, x, 1.6, d / 2 + 0.03);
    b.setPal(P.windowLit).boxC(0.9, 0.8, 0.08, x, 1.6, d / 2 + 0.05);
  }
  b.setPal(P.signRed).boxC(2.4, 0.5, 0.08, 0, H + 0.45, d / 2 + 2.3);
  b.setPal(P.signWhite);
  for (let i = 0; i < 7; i++) b.boxC(0.16, 0.22, 0.03, -0.95 + i * 0.32, H + 0.45, d / 2 + 2.36);
  // firewood stack
  b.newObj();
  b.setPal(P.woodLight);
  for (let k = 0; k < 4; k++) for (let j = 0; j < 5 - k; j++) b.push().translate(-w / 2 - 0.4, 0.15 + k * 0.17, -1.0 + j * 0.3 + k * 0.15).rotateZ(Math.PI / 2).cyl(0.08, 0.08, 0.7, 5).pop();
}

/** Roadside dhaba: low painted building, a tin canopy, a signboard on poles, a tank. */
export function dhaba(b: GeoBuilder, r: Rng) {
  const w = 10, d = 5.2;
  b.newObj();
  b.setPal(P.washYellow).box(w, 3.2, d, 0, 0, 0, { wobble: 0.03 });
  b.setPal(P.concrete).box(w + 0.4, 0.2, d + 0.4, 0, 3.2, 0);
  b.setPal(P.washYellow).box(w + 0.4, 0.5, 0.15, 0, 3.4, d / 2 + 0.1);
  b.setPal(P.tank).push().translate(-w / 4, 3.4, 0).cyl(0.7, 0.66, 1.3, 10, { smooth: true }).pop();
  // arched opening look: three dark bays
  for (const x of [-3.2, 0, 3.2]) {
    b.setPal(P.window).box(2.0, 2.1, 0.08, x, 0.2, d / 2 + 0.04);
    b.setPal(P.shutterRed).box(2.3, 0.18, 0.12, x, 2.35, d / 2 + 0.06);
  }
  // front canopy
  b.newObj();
  b.setPal(P.steelBlue);
  for (const x of [-w / 2 + 0.3, 0, w / 2 - 0.3]) b.box(0.12, 2.9, 0.12, x, 0, d / 2 + 3.4);
  b.setPal(P.tinRust).push().translate(0, 3.0, d / 2 + 1.8).rotateX(0.1).boxC(w + 0.6, 0.05, 3.8).pop();
  // signboard on two tall poles
  b.newObj();
  b.setPal(P.barrierPost).box(0.1, 5.4, 0.1, -w / 2 - 1.5, 0, d / 2 + 2);
  b.setPal(P.barrierPost).box(0.1, 5.4, 0.1, -w / 2 + 1.2, 0, d / 2 + 2);
  b.setPal(P.signRed).boxC(3.2, 1.3, 0.1, -w / 2 - 0.15, 5.0, d / 2 + 2);
  b.setPal(P.signWhite);
  for (let i = 0; i < 8; i++) b.boxC(0.2, r.chance(0.3) ? 0.34 : 0.5, 0.03, -w / 2 - 1.5 + i * 0.34, 5.0, d / 2 + 2.07);
  b.setPal(P.flagYellow).boxC(3.2, 0.14, 0.11, -w / 2 - 0.15, 4.2, d / 2 + 2);
  // charpais and a water pot out front
  for (let k = 0; k < 3; k++) {
    b.push().translate(-3.4 + k * 3.2, 0, d / 2 + 4.6).rotateY(r.range(-0.15, 0.15));
    charpai(b, r);
    b.pop();
  }
  b.newObj();
  b.setPal(P.terracotta).push().translate(w / 2 + 0.8, 0, 1.2).lathe([[0.15, 0], [0.32, 0.25], [0.36, 0.5], [0.2, 0.8], [0.22, 0.95], [0.01, 0.95]], 8, true).pop();
  b.setPal(P.woodDark).box(0.2, 0.05, 0.2, w / 2 + 0.8, 0, 1.2);
  for (let k = 0; k < FLAG_COLS.length; k++) b.setPal(FLAG_COLS[k]).boxC(0.04, 0.3, 0.04, -w / 2 + 0.3 + k * 0.1, 3.7, d / 2 + 0.3);
}
