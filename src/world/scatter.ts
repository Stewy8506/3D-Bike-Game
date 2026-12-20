import * as THREE from 'three';
import { GeoBuilder } from '../geo/builder';
import { dirFromLatLon } from '../geo/frame';
import { inkMaterial } from '../render/inkMaterial';
import { P } from '../render/palette';
import { rng, clamp, type Rng } from '../core/math';
import { R } from './planet';
import { RF, SHOULDER, type Road, type RoadIndex } from './road';
import { addPad } from './earthworks';
import type { Obstacles } from './collision';
import { Merger } from './merge';
import { Layout } from './layout';
import { broadleaf, palm, silverOak, pine, shrub, rock } from './kit/nature';
import { milestone, signboard, barrier, chevron, parapetStone } from './kit/street';
import { cow, dog, goat } from './kit/animals';
import { windmill, truck, cairn, prayerFlags, lodge, dhaba } from './kit/zones';
import { potPlant } from './kit/props';

// Everything between the town and the horizon: trees, rocks, tea rows, crash
// barriers, parapet stones, chevrons, milestones, animals, and the landmarks
// of the other four zones. Placed from authored rules along the road, with a
// seeded random generator so the world is identical every run.

function pointAt(road: Road, i: number, u: number, h: number) {
  return road.dir[i].clone().multiplyScalar(R).addScaledVector(road.left[i], u).normalize().multiplyScalar(R + h);
}

/** Registers level pads for the lodge, dhaba and quarry before the terrain is built. */
export function planZones(road: Road) {
  const lo = road.named.lodge, dh = road.named.dhaba;
  addPad(pointAt(road, lo, -17, road.h[lo] - 0.3), 9.5, road.h[lo] - 0.3, 6, 'level');
  addPad(pointAt(road, dh, 17, road.h[dh] - 0.3), 15, road.h[dh] - 0.3, 6, 'level');
  const q = road.named.quarry;
  addPad(pointAt(road, q, 22, road.h[q] - 1.2), 11, road.h[q] - 1.2, 8, 'level');
}

export interface ScatterCtx {
  road: Road;
  index: RoadIndex;
  heightAt: (d: THREE.Vector3) => number;
  obstacles: Obstacles;
  group: THREE.Group;
}

export function buildScatter(ctx: ScatterCtx) {
  const { road, obstacles, group } = ctx;
  const n = road.n;
  const L = new Layout(road, ctx.heightAt);
  const r = rng(77);
  const solid = new Merger(56);
  const veg = new Merger(56);
  const m4 = new THREE.Matrix4();
  const pos = new THREE.Vector3(), hint = new THREE.Vector3(), tmp = new THREE.Vector3();
  const ws = (i: number) => road.halfW[L.idx(i)] + SHOULDER;
  const BAD = RF.BRIDGE | RF.TUNNEL | RF.TUNNEL_IN;

  const put = (mg: Merger, p: THREE.Vector3, h: THREE.Vector3, yaw: number, fn: (b: GeoBuilder) => void) => {
    const b = mg.at(p);
    b.push().setMatrix(L.frame(p, h, yaw, m4));
    fn(b);
    b.pop();
  };
  const randomHint = () => hint.set(r.range(-1, 1), r.range(-1, 1), r.range(-1, 1));
  const free = (p: THREE.Vector3, rad: number) => !obstacles.overlaps(p, rad);
  const dry = (p: THREE.Vector3, min = 0.6) => p.length() - R > min;

  // --- trees, shrubs and rocks by zone ------------------------------------------
  type Spawn = { w: number; fn: ((p: THREE.Vector3) => void) & { big?: boolean } };
  const tree = (kind: 'broad' | 'palm' | 'oak' | 'pine' | 'shrub' | 'rock' | 'bigrock' | 'dry' | 'flower', size = 1): Spawn['fn'] => {
    const f: Spawn['fn'] = (p) => {
    randomHint();
    switch (kind) {
      case 'broad': put(veg, p, hint, 0, (b) => broadleaf(b, r, r.range(4.5, 7) * size, r.chance(0.2) ? P.leafYellow : P.leaf)); obstacles.add(p, 0.35, 7); break;
      case 'palm': put(veg, p, hint, 0, (b) => palm(b, r, r.range(6, 9) * size)); obstacles.add(p, 0.3, 8); break;
      case 'oak': put(veg, p, hint, 0, (b) => silverOak(b, r, r.range(9, 13) * size)); obstacles.add(p, 0.3, 11); break;
      case 'pine': put(veg, p, hint, 0, (b) => pine(b, r, r.range(8, 13) * size, r.chance(0.4) ? P.pineDark : P.pine)); obstacles.add(p, 0.35, 11); break;
      case 'shrub': put(veg, p, hint, 0, (b) => shrub(b, r, r.range(0.9, 1.6) * size, r.chance(0.3) ? P.bougainvillea : r.chance(0.4) ? P.leaf : P.leafDark)); break;
      case 'dry': put(veg, p, hint, 0, (b) => shrub(b, r, r.range(0.8, 1.4) * size, r.chance(0.5) ? P.grassDry : P.scrub)); break;
      case 'flower': put(veg, p, hint, 0, (b) => shrub(b, r, r.range(0.6, 1.0), r.pick([P.flowerPink, P.flowerYellow, P.flowerOrange]))); break;
      case 'rock': put(solid, p, hint, 0, (b) => rock(b, r, r.range(0.8, 2.0) * size, r.chance(0.3) ? P.rockWarm : P.rock)); obstacles.add(p, 0.8 * size, 1.5); break;
      case 'bigrock': put(solid, p, hint, 0, (b) => rock(b, r, r.range(2.2, 4.2) * size, r.chance(0.4) ? P.rockDark : P.rock)); obstacles.add(p, 2.2 * size, 4); break;
    }
    };
    f.big = kind === 'broad' || kind === 'palm' || kind === 'oak' || kind === 'pine' || kind === 'bigrock';
    return f;
  };
  const pick = (list: Spawn[]) => {
    let t = r.next() * list.reduce((a, s) => a + s.w, 0);
    for (const s of list) if ((t -= s.w) <= 0) return s;
    return list[0];
  };
  const tables: Spawn[][] = [
    // 0 town fringe: palms and broadleaf, flowering shrubs
    [{ w: 3, fn: tree('palm') }, { w: 3, fn: tree('broad') }, { w: 3, fn: tree('shrub') }, { w: 1, fn: tree('flower') }, { w: 1, fn: tree('rock') }],
    // 1 ghat: silver oaks, broadleaf, shrubs
    [{ w: 4, fn: tree('oak') }, { w: 3, fn: tree('broad') }, { w: 3, fn: tree('shrub') }, { w: 1, fn: tree('rock') }, { w: 1, fn: tree('flower') }],
    // 2 pass: rock, scree, hardy pines
    [{ w: 4, fn: tree('rock') }, { w: 2, fn: tree('bigrock') }, { w: 1, fn: tree('pine', 0.6) }, { w: 2, fn: tree('dry') }],
    // 3 pine valley
    [{ w: 7, fn: tree('pine') }, { w: 1, fn: tree('broad') }, { w: 2, fn: tree('shrub') }, { w: 1, fn: tree('rock') }],
    // 4 plateau
    [{ w: 4, fn: tree('dry') }, { w: 2, fn: tree('rock') }, { w: 1, fn: tree('bigrock') }, { w: 1, fn: tree('broad', 0.8) }],
  ];
  const density = [0.75, 0.9, 0.55, 1.1, 0.5];
  for (let i = 0; i < n; i += 2) {
    const k = L.idx(i);
    if (road.flags[k] & BAD) continue;
    let zone = road.zone[k];
    if (i > 1215 || i < 175) zone = 0;
    for (let t = 0; t < 2; t++) {
      if (!r.chance(density[zone])) continue;
      const side = r.sign();
      const near = r.chance(0.65);
      const sp = pick(tables[zone]);
      const u = side * (ws(k) + (near ? (sp.fn.big ? r.range(6, 14) : r.range(1.8, 12)) : r.range(12, 42)));
      // town: keep out of the house strips
      if (zone === 0 && Math.abs(u) < ws(k) + (u > 0 ? road.stripL[k] : road.stripR[k]) + 2) continue;
      L.ground(k + r.range(-1, 1), u, 0, pos);
      if (!dry(pos) || !free(pos, 1.6)) continue;
      // hairpins fold the road back on itself: measure to the nearest leg
      if (ctx.index.nearest(pos, -1).dist < ws(k) + (sp.fn.big ? 4.8 : 1.6)) continue;
      sp.fn(pos.clone());
    }
  }

  // --- tea terraces on the hill's slopes ----------------------------------------
  const teaMat = new Merger(40);
  {
    const grid: [number, number][] = [];
    for (let lat = 3; lat < 41; lat += 0.95) for (let lon = 52; lon < 100; lon += 1.05 / Math.max(0.3, Math.cos((lat * Math.PI) / 180))) grid.push([lat + r.range(-0.2, 0.2), lon + r.range(-0.3, 0.3)]);
    const g1 = new THREE.Vector3(), g2 = new THREE.Vector3();
    for (const [lat, lon] of grid) {
      const d = dirFromLatLon(lat, lon);
      const h = ctx.heightAt(d);
      if (h < 4.5 || h > 24) continue;
      if (!r.chance(0.7)) continue;
      pos.copy(d).multiplyScalar(R + h);
      const near = ctx.index.nearest(pos, -1);
      if (near.dist < 8) continue;
      // contour direction: perpendicular to the downhill gradient
      const e = 0.4 / R;
      const east = new THREE.Vector3(0, 1, 0).cross(d).normalize();
      const north = d.clone().cross(east).normalize();
      g1.copy(d).addScaledVector(east, e).normalize();
      g2.copy(d).addScaledVector(north, e).normalize();
      const gx = ctx.heightAt(g1) - h, gy = ctx.heightAt(g2) - h;
      const slope = Math.hypot(gx, gy) / 0.4;
      if (slope > 0.75 || slope < 0.02) continue;
      hint.copy(east).multiplyScalar(-gy).addScaledVector(north, gx).normalize();
      if (obstacles.overlaps(pos, 3)) continue;
      put(teaMat, pos, hint, 0, (b) => {
        b.newObj();
        b.setPal(r.chance(0.5) ? P.tea : P.teaLight);
        for (let q = 0; q < 4; q++) {
          b.push().translate(-3.4 + q * 2.3, 0.3, r.range(-0.08, 0.08));
          b.blob(0.95, 0, 0.12, [1.5, 0.62, 0.95], r.int(0, 999));
          b.pop();
        }
      });
    }
  }

  // --- roadside furniture ---------------------------------------------------------
  // milestones
  for (let i = 40; i < n - 20; i += 62) {
    const k = L.idx(i);
    if (road.flags[k] & BAD) continue;
    const side = (i / 62) % 2 < 1 ? -1 : 1;
    L.ground(k, side * (ws(k) + 0.6), 0, pos);
    L.toRoad(k, side, hint);
    put(solid, pos, hint, 0, (b) => milestone(b));
    obstacles.add(pos, 0.25, 0.8);
  }
  // crash barriers where the verge drops away; parapet stones on the ghats
  const drop = (k: number, side: number) => {
    L.ground(k, side * (ws(k) + 1.6), 0, tmp);
    return road.h[k] - (tmp.length() - R);
  };
  for (let i = 175; i < 1215; i += 8) {
    const k = L.idx(i + 4);
    if (road.flags[k] & BAD) continue;
    for (const side of [1, -1] as const) {
      if (drop(k, side) < 1.6) continue;
      const z = road.zone[k];
      if (z === 1 || z === 2) {
        // black-and-white parapet stones along the whole run
        for (let q = 0; q < 8; q += 1) {
          const kk = L.idx(i + q);
          L.ground(kk, side * (ws(kk) + 0.3), 0, pos);
          L.toRoad(kk, side, hint);
          put(solid, pos, L.along(kk, hint).multiplyScalar(1), 0, (b) => parapetStone(b, (Math.floor(i / 8) + q) % 2 === 0));
        }
      } else {
        L.ground(k, side * (ws(k) + 0.45), 0, pos);
        L.toRoad(k, side, hint);
        put(solid, pos, hint, 0, (b) => barrier(b, 8));
      }
    }
  }
  // yellow chevrons round hairpins
  for (let i = 175; i < 1215; i += 5) {
    const k = L.idx(i);
    if (road.flags[k] & BAD) continue;
    const c = road.curv[k];
    if (Math.abs(c) < 1 / 15) continue;
    const side = c > 0 ? -1 : 1; // outer edge
    L.ground(k, side * (ws(k) + 1.5), 0, pos);
    L.toRoad(k, side, hint);
    put(solid, pos, hint, 0, (b) => chevron(b, c > 0 ? 1 : -1));
  }
  // signboards at the start of each zone and at notable points
  const sign = (i: number, side: 1 | -1, w: number, h: number, pal: number, yaw = 0.1) => {
    const k = L.idx(i);
    L.ground(k, side * (ws(k) + 1.5), 0, pos);
    L.toRoad(k, side, hint);
    put(solid, pos, hint, yaw, (b) => signboard(b, r, w, h, pal, 1.5));
    obstacles.add(pos, 0.3, 3);
  };
  for (let z = 1; z <= 4; z++) sign(road.zoneStart[z] - 12, 1, 2.6, 1.2, z === 2 ? P.signBlue : P.signGreen);
  sign(road.named.pass - 10, 1, 3.4, 1.6, P.signBlue);
  sign(road.named.dhaba - 30, -1, 3.0, 1.4, P.signRed);
  sign(road.named.falls - 20, 1, 2.2, 1.0, P.signGreen);
  sign(road.named.lodge - 14, -1, 2.4, 1.1, P.signBlue);

  // --- landmarks -------------------------------------------------------------------
  // prayer flags and cairns at the pass
  {
    const k = road.named.pass;
    for (const [di, side] of [[-6, 1], [3, -1], [12, 1]] as const) {
      L.ground(k + di, side * (ws(k) + 3.6), 0, pos);
      L.along(k + di, hint);
      put(solid, pos, hint.clone().cross(pos).normalize(), 0, (b) => prayerFlags(b, r, 9.5, 3.8));
      obstacles.add(pos, 0.3, 4);
    }
    for (let q = 0; q < 6; q++) {
      const side = q % 2 ? 1 : -1;
      L.ground(k - 14 + q * 5, side * (ws(k) + r.range(2.5, 6)), 0, pos);
      if (!free(pos, 1)) continue;
      put(solid, pos, randomHint(), 0, (b) => cairn(b, r, r.range(0.9, 1.5)));
      obstacles.add(pos, 0.5, 1.8);
    }
  }
  // the lodge in the pine valley (on its pad, west of the road) with a few pots
  {
    const k = road.named.lodge;
    L.ground(k, -(17), 0, pos);
    L.toRoad(k, -1, hint);
    put(solid, pos, hint, 0, (b) => lodge(b, r));
    L.frame(pos, hint, 0, m4).extractBasis(tmp, new THREE.Vector3(), new THREE.Vector3());
    obstacles.addBox(pos, tmp, 4.8, 3.6, 9);
  }
  // the dhaba, parked trucks, charpais (on its pad, east of the road)
  {
    const k = road.named.dhaba;
    L.ground(k, 14.5, 0, pos);
    L.toRoad(k, 1, hint);
    put(solid, pos, hint, 0, (b) => dhaba(b, r));
    const ax = new THREE.Vector3();
    L.frame(pos, hint, 0, m4).extractBasis(ax, new THREE.Vector3(), new THREE.Vector3());
    obstacles.addBox(pos, ax, 5.2, 2.8, 5);
    for (let q = 0; q < 3; q++) {
      L.ground(k - 16 + q * 14, 21 + (q % 2) * 6, 0, pos);
      L.along(k, hint).multiplyScalar(q === 1 ? -1 : 1);
      put(solid, pos, hint, r.range(-0.35, 0.35) + (q % 2 ? Math.PI / 2 : 0), (b) => truck(b, r));
      L.frame(pos, hint, 0, m4).extractBasis(ax, new THREE.Vector3(), new THREE.Vector3());
      obstacles.addBox(pos, ax, 1.4, 3.4, 4);
    }
  }
  // windmills on the plateau ridge
  for (const [lat, lon] of [[12.2, 264], [14.6, 276], [15.2, 287], [14, 297], [12.8, 306]] as const) {
    const d = dirFromLatLon(lat, lon);
    pos.copy(d).multiplyScalar(R + ctx.heightAt(d));
    put(solid, pos, randomHint(), 0, (b) => windmill(b, r, r.range(9, 12)));
    obstacles.add(pos, 0.9, 12);
  }
  // quarry: rock heaps, drums and a parked truck on its pad
  {
    const k = road.named.quarry;
    for (let q = 0; q < 8; q++) {
      L.ground(k + r.range(-14, 14), r.range(15, 30), 0, pos);
      if (!free(pos, 1.5)) continue;
      tree(q % 3 === 0 ? 'bigrock' : 'rock')(pos.clone());
    }
  }

  // --- animals --------------------------------------------------------------------
  const animals: [number, 'cow' | 'cowLying' | 'dog' | 'goat', number][] = [
    [34, 'dog', 1], [62, 'cowLying', -1], [96, 'dog', -1], [137, 'cow', 1],
    [250, 'goat', 1], [255, 'goat', 1], [330, 'goat', -1], [420, 'dog', 1],
    [640, 'goat', -1], [645, 'goat', -1], [770, 'goat', 1],
    [880, 'cow', 1], [1030, 'cowLying', -1], [1052, 'dog', 1],
    [1090, 'cow', -1], [1117, 'dog', -1], [1123, 'cowLying', 1], [1190, 'cow', 1], [1226, 'dog', -1],
  ];
  for (const [i, kind, side] of animals) {
    const k = L.idx(i);
    L.ground(k, side * (ws(k) + 0.9), 0, pos);
    hint.copy(road.fwd[k]).multiplyScalar(r.chance(0.5) ? 1 : -1);
    put(solid, pos, hint, r.range(-0.6, 0.6), (b) => {
      if (kind === 'cow') cow(b, r, false);
      else if (kind === 'cowLying') cow(b, r, true);
      else if (kind === 'dog') dog(b, r, true);
      else goat(b, r);
    });
    obstacles.add(pos, kind === 'dog' ? 0.35 : kind === 'goat' ? 0.4 : 0.75, 1.5);
  }
  void potPlant;
  void clamp;

  const solidMat = inkMaterial({ doubleSided: true, salt: 0.58 });
  const vegMat = inkMaterial({ doubleSided: true, salt: 0.66, sway: 0.004 });
  const out = [...solid.flush(group, solidMat, 'props'), ...veg.flush(group, vegMat, 'veg'), ...teaMat.flush(group, vegMat, 'tea')];
  void (null as unknown as Rng);
  return out;
}
