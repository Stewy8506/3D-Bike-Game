import { GeoBuilder, type V3 } from '../../geo/builder';
import { P } from '../../render/palette';
import type { Rng } from '../../core/math';

// Coastal-town concrete houses: pastel-washed walls, projecting floor slabs
// and sunshades, barred windows, flat roofs with parapets and black water
// tanks, outside stairs, balconies with laundry. Built in a local frame:
// x across the facade, z out of the front, y up, standing on y = 0.

export const WASHES = [P.washPink, P.washBlue, P.washMint, P.washYellow, P.washLilac, P.washPeach, P.washTeal, P.chalk];
export const SHUTTERS = [P.shutterBlue, P.shutterGreen, P.shutterRed, P.shutterYellow];
export const CLOTHS = [P.cloth1, P.cloth2, P.cloth3, P.cloth4, P.cloth5, P.cloth6];

export interface HouseOpts {
  w: number;
  d: number;
  floors: number;
  floorH?: number;
  wash: number;
  trim?: number;
  /** extend walls below ground for slopes */
  plinth?: number;
  balcony?: boolean;
  stairs?: 'left' | 'right' | null;
  shop?: boolean;
  tanks?: number;
  laundry?: boolean;
  /** windows on the side walls as well */
  sideWindows?: boolean;
  rooftopRoom?: boolean;
}

export function window1(b: GeoBuilder, x: number, y: number, z: number, w = 0.9, h = 1.15, r?: Rng, sunshade = true) {
  // frame, dark glass, grille, sunshade
  b.setPal(P.chalk).boxC(w + 0.16, h + 0.16, 0.06, x, y, z + 0.02);
  b.setPal(P.window).boxC(w, h, 0.08, x, y, z + 0.04);
  // a curtain now and then
  if (r && r.chance(0.35)) {
    b.setPal(r.pick([P.cloth1, P.cloth2, P.cloth3, P.cloth6, P.cloth4]));
    const cw = w * r.range(0.3, 0.5);
    const side = r.sign();
    b.boxC(cw, h * 0.92, 0.04, x + side * (w / 2 - cw / 2), y, z + 0.09);
  }
  b.setPal(P.railing);
  const bars = Math.max(2, Math.round(w / 0.22));
  for (let i = 1; i < bars; i++) {
    const bx = x - w / 2 + (i / bars) * w;
    b.boxC(0.035, h, 0.035, bx, y, z + 0.1);
  }
  b.boxC(w, 0.035, 0.035, x, y + h * 0.15, z + 0.1);
  if (sunshade) {
    b.setPal(P.concrete);
    b.push().translate(x, y + h / 2 + 0.16, z + 0.22).rotateX(0.22).boxC(w + 0.5, 0.07, 0.5).pop();
  }
}

function shutter(b: GeoBuilder, x: number, y: number, z: number, w: number, h: number, pal: number) {
  b.setPal(pal).box(w, h, 0.08, x, y, z + 0.04);
  b.setPal(P.metalDark);
  const ribs = Math.round(h / 0.16);
  for (let i = 1; i < ribs; i++) b.boxC(w, 0.03, 0.03, x, y + (i / ribs) * h, z + 0.09);
  b.setPal(P.metalDark).box(w + 0.1, 0.22, 0.3, x, y + h, z + 0.12);
}

function stairsFlight(b: GeoBuilder, x0: number, z: number, rise: number, run: number, width: number, dir: 1 | -1, pal: number) {
  const n = Math.max(4, Math.round(rise / 0.18));
  const sh = rise / n, sr = run / n;
  b.setPal(pal);
  for (let i = 0; i < n; i++) {
    const cx = x0 + dir * (i + 0.5) * sr;
    b.box(sr + 0.02, sh * (i + 1), width, cx, 0, z, { wobble: 0.01 });
  }
}

export function house(b: GeoBuilder, o: HouseOpts, r: Rng) {
  const fh = o.floorH ?? 2.9;
  const H = o.floors * fh;
  const plinth = o.plinth ?? 0;
  const trim = o.trim ?? P.concrete;
  const { w, d } = o;
  b.newObj();
  // walls (slightly uneven), sitting on a plinth that hides slopes
  b.setPal(P.concreteDark).box(w + 0.12, plinth + 0.45, d + 0.12, 0, -plinth, 0, { wobble: 0.03 });
  b.newObj();
  b.setPal(o.wash).box(w, H + 0.15, d, 0, 0.3, 0, { wobble: 0.035 });
  // floor slabs and roof slab with overhang
  b.newObj();
  for (let f = 1; f <= o.floors; f++) {
    const y = f * fh + 0.3;
    b.setPal(trim).boxC(w + 0.34, 0.2, d + 0.34, 0, y, 0, { wobble: 0.02 });
  }
  // parapet around the roof
  const py = H + 0.4, ph = 0.75, pt = 0.16;
  b.setPal(o.wash);
  b.box(w + 0.3, ph, pt, 0, py, d / 2 + 0.17 - pt / 2, { wobble: 0.02 });
  b.box(w + 0.3, ph, pt, 0, py, -d / 2 - 0.17 + pt / 2, { wobble: 0.02 });
  b.box(pt, ph, d + 0.04, w / 2 + 0.17 - pt / 2, py, 0, { wobble: 0.02 });
  b.box(pt, ph, d + 0.04, -w / 2 - 0.17 + pt / 2, py, 0, { wobble: 0.02 });
  // rebar stubs on a corner (the house is never finished)
  if (r.chance(0.5)) {
    b.setPal(P.tinRust);
    const cx = (r.sign() * w) / 2.6, cz = (r.sign() * d) / 2.6;
    for (let i = 0; i < 4; i++) b.rod([cx + (i % 2) * 0.25, py, cz + (i >> 1) * 0.25], [cx + (i % 2) * 0.25 + r.range(-0.05, 0.05), py + 0.9, cz + (i >> 1) * 0.25], 0.02, 3);
  }
  // water tanks
  const tanks = o.tanks ?? 1;
  for (let i = 0; i < tanks; i++) {
    b.newObj();
    const tx = (i - (tanks - 1) / 2) * 1.4 + r.range(-0.3, 0.3);
    const tz = -d / 4 + r.range(-0.3, 0.3);
    b.setPal(P.concrete).box(1.2, 0.5, 1.2, tx, py, tz);
    b.setPal(P.tank).push().translate(tx, py + 0.5, tz).cyl(0.52, 0.5, 1.05, 10, { smooth: true }).pop();
    b.setPal(P.tank).push().translate(tx, py + 1.55, tz).cyl(0.22, 0.22, 0.12, 8).pop();
    b.setPal(P.metalDark).rod([tx + 0.5, py + 1.0, tz], [tx + 0.5, py - 0.1, tz + 0.6], 0.03, 4);
  }
  if (o.rooftopRoom) {
    b.newObj();
    b.setPal(o.wash).box(w * 0.4, 2.2, d * 0.45, w * 0.22, py, d * 0.2, { wobble: 0.03 });
    b.setPal(P.tin).push().translate(w * 0.22, py + 2.3, d * 0.2).rotateX(0.12).boxC(w * 0.48, 0.06, d * 0.55).pop();
    b.setPal(P.door).box(0.8, 1.9, 0.06, w * 0.22 - w * 0.08, py, d * 0.2 + d * 0.225 + 0.02);
  }

  // front facade: door, windows, maybe shop
  b.newObj();
  const zf = d / 2;
  const cols = Math.max(1, Math.floor((w - 0.6) / 1.7));
  for (let f = 0; f < o.floors; f++) {
    const y0 = f * fh + 0.3;
    for (let c = 0; c < cols; c++) {
      const x = -w / 2 + (w / cols) * (c + 0.5);
      if (f === 0 && c === 0 && !o.shop) {
        b.setPal(P.door).box(0.95, 2.1, 0.08, x, y0, zf + 0.04);
        b.setPal(trim).box(1.2, 0.18, 0.5, x, y0 - 0.18, zf + 0.25);
        continue;
      }
      if (f === 0 && o.shop) continue;
      window1(b, x, y0 + 1.45, zf, 0.95, 1.15, r);
    }
  }
  if (o.shop) {
    const sw = w - 0.6;
    shutter(b, 0, 0.3, zf, sw, 2.35, r.pick(SHUTTERS));
    // painted sign board above the shutter
    b.newObj();
    b.setPal(r.pick([P.signRed, P.signBlue, P.signGreen, P.marigold])).boxC(sw + 0.2, 0.55, 0.08, 0, 0.3 + 2.75, zf + 0.12);
    b.setPal(P.signWhite);
    // blocky made-up lettering
    const n = Math.floor(sw / 0.42);
    for (let i = 0; i < n; i++) {
      if (r.chance(0.2)) continue;
      const lx = -sw / 2 + 0.3 + i * 0.42;
      b.boxC(0.26, r.range(0.18, 0.3), 0.03, lx, 0.3 + 2.75, zf + 0.17);
    }
    // awning
    b.setPal(r.pick([P.tin, P.cloth2, P.cloth1, P.tinRust]));
    b.push().translate(0, 0.3 + 3.2, zf + 0.75).rotateX(0.32).boxC(sw + 0.4, 0.05, 1.5).pop();
  }
  // side windows
  if (o.sideWindows) {
    for (let f = 0; f < o.floors; f++) {
      const y0 = f * fh + 0.3;
      const nx = Math.max(1, Math.floor((d - 0.8) / 2));
      for (let c = 0; c < nx; c++) {
        const z = -d / 2 + (d / nx) * (c + 0.5);
        for (const s of [-1, 1]) {
          if (o.stairs && ((o.stairs === 'right' && s === 1) || (o.stairs === 'left' && s === -1))) continue;
          b.push().translate((s * w) / 2, 0, z).rotateY((s * Math.PI) / 2);
          window1(b, 0, y0 + 1.45, 0, 0.8, 1.0, r);
          b.pop();
        }
      }
    }
  }
  // balcony with railing and laundry
  if (o.balcony && o.floors >= 2) {
    b.newObj();
    const bw = Math.min(w * 0.7, 4), by = fh + 0.3;
    b.setPal(trim).box(bw, 0.16, 1.1, 0, by - 0.16, zf + 0.55);
    b.setPal(P.railing);
    const rz = zf + 1.05;
    b.rod([-bw / 2, by + 0.95, rz], [bw / 2, by + 0.95, rz], 0.03, 4);
    b.rod([-bw / 2, by + 0.95, zf], [-bw / 2, by + 0.95, rz], 0.03, 4);
    b.rod([bw / 2, by + 0.95, zf], [bw / 2, by + 0.95, rz], 0.03, 4);
    const posts = Math.round(bw / 0.14);
    for (let i = 0; i <= posts; i++) {
      const x = -bw / 2 + (i / posts) * bw;
      b.boxC(0.025, 0.95, 0.025, x, by + 0.475, rz);
    }
    b.setPal(P.door).box(0.9, 2.0, 0.08, 0, by, zf + 0.04);
    if (o.laundry !== false) {
      b.newObj();
      const ly = by + 1.85;
      b.setPal(P.rope).tube([[-bw / 2, ly, rz], [0, ly - 0.12, rz], [bw / 2, ly, rz]], 0.012, 3);
      let x = -bw / 2 + 0.25;
      while (x < bw / 2 - 0.3) {
        const cw = r.range(0.35, 0.7), ch = r.range(0.45, 0.85);
        const sag = 0.12 * (1 - (x / (bw / 2)) ** 2);
        const top = ly - sag;
        b.setPal(r.pick(CLOTHS));
        b.card([x, top, rz], [x + cw, top, rz], [x + cw + 0.02, top - ch, rz + 0.03], [x - 0.01, top - ch * 0.95, rz + 0.02]);
        x += cw + r.range(0.08, 0.25);
      }
    }
  }
  // outside stairs up the side to the roof
  if (o.stairs) {
    b.newObj();
    const s = o.stairs === 'right' ? 1 : -1;
    const sx = s * (w / 2 + 0.5);
    const rise = H + 0.3;
    b.push().translate(sx, 0, 0).rotateY(s === 1 ? -Math.PI / 2 : Math.PI / 2);
    // flight along the side wall, rising toward the back
    stairsFlight(b, d / 2 - 0.2, 0, rise, d - 0.4, 0.95, -1, trim);
    b.setPal(P.railing);
    const rz = -0.45;
    b.tube([[d / 2 - 0.2, 0.95, rz], [-d / 2 + 0.2, rise + 0.95, rz]], 0.03, 4);
    for (let i = 0; i <= 5; i++) {
      const t = i / 5;
      const x = d / 2 - 0.2 - t * (d - 0.4);
      const y = t * rise;
      b.rod([x, y, rz], [x, y + 0.95, rz], 0.022, 3);
    }
    b.pop();
  }
}

/** Little shop-front kiosk or chai stall. */
export function chaiStall(b: GeoBuilder, r: Rng) {
  b.newObj();
  b.setPal(P.woodLight).box(2.6, 0.95, 1.1, 0, 0, 0, { wobble: 0.02 });
  b.setPal(P.wood).box(2.7, 0.06, 1.2, 0, 0.95, 0);
  // posts and tin roof
  b.setPal(P.woodDark);
  for (const [x, z] of [[-1.25, -0.5], [1.25, -0.5], [-1.25, 0.5], [1.25, 0.5]] as const) b.box(0.08, 2.3, 0.08, x, 0, z);
  b.setPal(P.tinRust).push().translate(0, 2.35, 0.2).rotateX(-0.12).boxC(3.2, 0.05, 2.0).pop();
  // kettle, glasses, jars
  b.setPal(P.chrome).push().translate(-0.6, 1.0, 0).cyl(0.16, 0.12, 0.28, 8, { smooth: true }).pop();
  b.setPal(P.metalDark).push().translate(-0.6, 0.98, 0).cyl(0.2, 0.2, 0.04, 8).pop();
  for (let i = 0; i < 4; i++) b.setPal(P.windowLit).push().translate(0.1 + i * 0.16, 1.0, 0.25).cyl(0.04, 0.035, 0.1, 6).pop();
  for (let i = 0; i < 3; i++) b.setPal(r.pick([P.marigold, P.plasticRed, P.cloth4])).push().translate(0.6 + i * 0.22, 1.0, -0.2).cyl(0.08, 0.08, 0.22, 7).pop();
  // hanging snack packets
  for (let i = 0; i < 7; i++) {
    b.setPal(r.pick([P.cloth1, P.cloth3, P.cloth2, P.marigold]));
    const x = -1.1 + i * 0.36;
    b.card([x, 2.2, 0.55], [x + 0.22, 2.2, 0.55], [x + 0.22, 1.85, 0.56], [x, 1.85, 0.56]);
  }
}

/** Plastic stool. */
export function stool(b: GeoBuilder, pal: number) {
  b.setPal(pal);
  b.cyl(0.17, 0.2, 0.42, 8, { caps: true });
}

export function lighthouse(b: GeoBuilder) {
  b.newObj();
  b.setPal(P.stoneWall).cyl(2.6, 2.8, 1.4, 10);
  const h = 12;
  const bands = 6;
  for (let i = 0; i < bands; i++) {
    const y0 = 1.4 + (i / bands) * h, y1 = 1.4 + ((i + 1) / bands) * h;
    const r0 = 1.7 - (i / bands) * 0.55, r1 = 1.7 - ((i + 1) / bands) * 0.55;
    b.setPal(i % 2 ? P.lighthouseRed : P.chalk).push().translate(0, y0, 0).cyl(r0, r1, y1 - y0, 12, { caps: false, smooth: true }).pop();
  }
  const top = 1.4 + h;
  b.setPal(P.metalDark).push().translate(0, top, 0).cyl(1.6, 1.6, 0.2, 12).pop();
  b.setPal(P.lamp).push().translate(0, top + 0.2, 0).cyl(0.75, 0.75, 1.1, 8).pop();
  b.setPal(P.lighthouseRed).push().translate(0, top + 1.3, 0).cyl(1.0, 0.15, 0.9, 10).pop();
  b.setPal(P.railing);
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    b.rod([Math.cos(a) * 1.5, top + 0.2, Math.sin(a) * 1.5], [Math.cos(a) * 1.5, top + 1.0, Math.sin(a) * 1.5], 0.025, 3);
  }
  const ring: V3[] = [];
  for (let i = 0; i <= 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    ring.push([Math.cos(a) * 1.5, top + 1.0, Math.sin(a) * 1.5]);
  }
  b.tube(ring, 0.035, 4);
  b.setPal(P.door).box(0.9, 1.9, 0.1, 0, 1.4, 1.62);
}

/**
 * The garage where the ride starts: a single-storey workshop open to the
 * street, a deep tin canopy on posts, a painted sign with made-up lettering
 * and a wheel emblem, tyres and drums outside. Faces +z (the road).
 */
export function garage(b: GeoBuilder, r: Rng, w = 8.5, d = 6.5) {
  const H = 3.8;
  b.newObj();
  b.setPal(P.concreteDark).box(w + 0.2, 0.5, d + 0.2, 0, -0.35, 0, { wobble: 0.03 });
  // walls: back and sides, front piers and a deep lintel over the opening
  b.newObj();
  const wash = P.washBlue;
  b.setPal(wash).box(w, H, 0.25, 0, 0.15, -d / 2 + 0.125, { wobble: 0.03 });
  b.setPal(wash).box(0.25, H, d, -w / 2 + 0.125, 0.15, 0, { wobble: 0.03 });
  b.setPal(wash).box(0.25, H, d, w / 2 - 0.125, 0.15, 0, { wobble: 0.03 });
  b.setPal(wash).box(0.9, H, 0.3, -w / 2 + 0.45, 0.15, d / 2 - 0.15);
  b.setPal(wash).box(0.9, H, 0.3, w / 2 - 0.45, 0.15, d / 2 - 0.15);
  b.setPal(wash).box(w, 0.9, 0.3, 0, H - 0.75, d / 2 - 0.15);
  // floor: oil-stained concrete
  b.setPal(P.concreteDark).box(w - 0.4, 0.06, d - 0.3, 0, 0.12, 0);
  // roof slab with parapet and a tank
  b.newObj();
  b.setPal(P.concrete).box(w + 0.3, 0.22, d + 0.3, 0, H + 0.15, 0, { wobble: 0.02 });
  b.setPal(wash).box(w + 0.3, 0.55, 0.15, 0, H + 0.37, d / 2 + 0.07);
  b.setPal(P.tank).push().translate(w / 4, H + 0.37, -d / 4).cyl(0.55, 0.52, 1.1, 10, { smooth: true }).pop();
  // rolled-up shutter at the top of the opening
  b.newObj();
  b.setPal(P.steelGrey).push().translate(-w / 2 + 0.9, H - 0.95, d / 2 - 0.45).rotateZ(-Math.PI / 2).cyl(0.18, 0.18, w - 1.8, 8, { smooth: true }).pop();
  // the sign: a long red board, white made-up lettering, a spoked wheel
  b.newObj();
  const sy = H + 0.55;
  b.setPal(P.signRed).box(w - 0.4, 1.05, 0.1, 0, sy, d / 2 + 0.2, { wobble: 0.01 });
  b.setPal(P.signWhite).box(w - 0.3, 0.06, 0.11, 0, sy - 0.02, d / 2 + 0.2);
  b.setPal(P.signWhite).box(w - 0.3, 0.06, 0.11, 0, sy + 1.03, d / 2 + 0.2);
  b.setPal(P.signWhite);
  let x = -w / 2 + 1.9;
  while (x < w / 2 - 0.6) {
    const gw = r.range(0.16, 0.34);
    if (r.chance(0.85)) b.boxC(gw, r.chance(0.3) ? 0.32 : 0.44, 0.04, x + gw / 2, sy + 0.55, d / 2 + 0.27);
    x += gw + (r.chance(0.22) ? 0.26 : 0.08);
  }
  // wheel emblem on the left of the board
  b.push().translate(-w / 2 + 0.95, sy + 0.52, d / 2 + 0.27).rotateX(Math.PI / 2);
  b.setPal(P.flagYellow).lathe([[0.3, -0.02], [0.4, -0.02], [0.4, 0.02], [0.3, 0.02], [0.3, -0.02]], 14, false);
  b.pop();
  b.setPal(P.flagYellow);
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI;
    b.push().translate(-w / 2 + 0.95, sy + 0.52, d / 2 + 0.28).rotateZ(a).boxC(0.6, 0.04, 0.02).pop();
  }
  // canopy over the forecourt on two posts
  b.newObj();
  const cz = d / 2 + 2.4;
  b.setPal(P.steelBlue);
  for (const cx of [-w / 2 + 0.5, w / 2 - 0.5]) b.box(0.12, 3.15, 0.12, cx, 0.15, cz);
  b.setPal(P.tinRust).push().translate(0, 3.3, d / 2 + 1.2).rotateX(0.1).boxC(w + 0.6, 0.05, 3.0).pop();
  b.setPal(P.tin).boxC(w + 0.6, 0.12, 0.1, 0, 3.17, cz + 0.25);
  // inside: tool board, shelves of tyres, a workbench, a stand with a wheel
  b.newObj();
  b.setPal(P.woodLight).box(3.0, 1.4, 0.06, -1.2, 1.2, -d / 2 + 0.3);
  b.setPal(P.metalDark);
  for (let i = 0; i < 9; i++) b.boxC(0.05, r.range(0.2, 0.45), 0.04, -2.5 + i * 0.32, 1.95, -d / 2 + 0.36);
  for (let i = 0; i < 7; i++) b.boxC(r.range(0.15, 0.35), 0.05, 0.04, -2.4 + i * 0.4, 1.5, -d / 2 + 0.36);
  b.setPal(P.wood).box(2.6, 0.9, 0.7, -1.2, 0.15, -d / 2 + 0.7);
  b.setPal(P.woodDark).box(2.7, 0.06, 0.8, -1.2, 1.05, -d / 2 + 0.7);
  b.setPal(P.steelGrey).box(1.4, 2.2, 0.5, w / 2 - 1.1, 0.15, -d / 2 + 0.5);
  b.setPal(P.tyre);
  for (let k = 0; k < 3; k++)
    b.push().translate(w / 2 - 1.1, 0.75 + k * 0.6, -d / 2 + 0.55).rotateX(Math.PI / 2).lathe([[0.17, -0.06], [0.28, -0.05], [0.28, 0.05], [0.17, 0.06], [0.17, -0.06]], 10, true).pop();
  // hanging bulb
  b.setPal(P.lamp).push().translate(0, H - 0.55, 0).blob(0.1, 0).pop();
  b.setPal(P.cable).rod([0, H - 0.45, 0], [0, H + 0.1, 0], 0.012, 3);
}
