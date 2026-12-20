import * as THREE from 'three';
import { GeoBuilder, type V3 } from '../geo/builder';
import { dirFromLatLon } from '../geo/frame';
import { inkMaterial, castShadow } from '../render/inkMaterial';
import { P } from '../render/palette';
import { rng, clamp, type Rng } from '../core/math';
import { R, SEA } from './planet';
import { SHOULDER, type Road } from './road';
import { addPad, addCorridor, clearEarthworks } from './earthworks';
import type { Ground, Obstacles } from './collision';
import { Merger } from './merge';
import { Layout } from './layout';
import { house, chaiStall, stool, lighthouse, garage, WASHES } from './kit/buildings';
import { pole, cableWorld, signboard, milestone } from './kit/street';
import { acUnit, dish, potPlant, oilDrum, tyreStack, crate, bench, bollard, netPile, bunting, busShelter, handPump, wayShrine, streetLamp } from './kit/props';
import { scooter, autoRickshaw, fruitCart } from './kit/vehicles';
import { fishingBoat, jetty, fishShed, HULLS } from './kit/harbour';
import { temple, gateway } from './kit/shrine';

// Zone 1: the harbour town. Houses line both sides of the first 170 m of road,
// with the garage at the start, a fish shed and jetty on the quay, a square
// with a chai stall, a long stair up to the hilltop shrine, poles and cables,
// bunting, boats in the bay and the lighthouse on its point.

export interface TownPlan {
  stairA: THREE.Vector3;
  stairB: THREE.Vector3;
  templePos: THREE.Vector3;
  templeFwd: THREE.Vector3;
  square: number;
}

const U_STAIR_A = 16.5, U_STAIR_B = 31.3, U_TEMPLE = 34.5, PAD_H = 10.2;

function pointAt(road: Road, i: number, u: number, h: number) {
  return road.dir[i].clone().multiplyScalar(R).addScaledVector(road.left[i], u).normalize().multiplyScalar(R + h);
}

/** Registers the hand-made earthworks (temple pad, stair cutting) before the terrain is built. */
export function planTown(road: Road): TownPlan {
  clearEarthworks();
  const i = road.named.square;
  const stairA = pointAt(road, i, U_STAIR_A, road.h[i] - 0.25);
  const stairB = pointAt(road, i, U_STAIR_B, PAD_H + 0.7 - 0.25);
  const templePos = pointAt(road, i, U_TEMPLE, PAD_H + 0.7);
  const templeFwd = road.left[i].clone().multiplyScalar(-1);
  addPad(pointAt(road, i, U_TEMPLE + 0.5, PAD_H), 6.8, PAD_H, 4, 'level');
  addCorridor(stairA, stairB, 1.9, 2.5, false);
  return { stairA, stairB, templePos, templeFwd, square: i };
}

export interface TownCtx {
  road: Road;
  heightAt: (d: THREE.Vector3) => number;
  obstacles: Obstacles;
  ground: Ground;
  group: THREE.Group;
  plan: TownPlan;
}

export function buildTown(ctx: TownCtx) {
  const { road, obstacles, group, plan } = ctx;
  const L = new Layout(road, ctx.heightAt);
  const r = rng(2024);
  const solid = new Merger(52);
  const m4 = new THREE.Matrix4();
  const pos = new THREE.Vector3();
  const hint = new THREE.Vector3();
  const tmp = new THREE.Vector3();
  const ax = new THREE.Vector3();
  const ws = (i: number) => road.halfW[L.idx(i)] + SHOULDER;

  const put = (p: THREE.Vector3, h: THREE.Vector3, yaw: number, fn: (b: GeoBuilder) => void) => {
    const b = solid.at(p);
    b.push().setMatrix(L.frame(p, h, yaw, m4));
    fn(b);
    b.pop();
  };
  const box = (p: THREE.Vector3, h: THREE.Vector3, yaw: number, hx: number, hz: number, height: number) => {
    L.frame(p, h, yaw, m4).extractBasis(ax, tmp, hint);
    obstacles.addBox(p, ax, hx, hz, height);
  };
  const round = (p: THREE.Vector3, rad: number, height = 3) => obstacles.add(p, rad, height);

  // --- houses -------------------------------------------------------------------
  const row = (side: 1 | -1, i0: number, i1: number, skip: (i: number) => boolean, second = false) => {
    let i = i0;
    let n = 0;
    while (i < i1) {
      const k = L.idx(i);
      const strip = side > 0 ? road.stripL[k] : road.stripR[k];
      const w = r.range(5.2, 7.6);
      let d = Math.min(r.range(6, 7.6), strip + 0.4);
      if (second) d = r.range(6, 7.4);
      const ic = i + w / 2;
      if (skip(ic) || (!second && d < 4.2) || r.chance(second ? 0.12 : 0.04)) {
        i += w * 0.5 + 1;
        continue;
      }
      const front = ws(ic) + (second ? (side > 0 ? road.stripL[L.idx(ic)] : road.stripR[L.idx(ic)]) + 1.6 : 1.9);
      const u = side * (front + d / 2);
      L.ground(ic, u, 0, pos);
      L.toRoad(ic, u, hint);
      const floors = clamp(second ? r.int(2, 3) : strip > 9 ? r.int(1, 3) : r.int(1, 2), 1, 3);
      const nearSquare = Math.abs(ic - plan.square) < 38;
      const wash = WASHES[(n * 3 + (second ? 2 : 0) + (side > 0 ? 0 : 5)) % WASHES.length];
      const stairs = r.chance(0.4) ? (r.chance(0.5) ? 'left' : 'right') : null;
      const yaw = r.range(-0.05, 0.05);
      put(pos, hint, yaw, (b) => {
        house(b, { w, d, floors, wash, balcony: floors > 1 && r.chance(0.7), stairs, shop: !second && floors <= 2 && nearSquare && r.chance(0.6), tanks: r.int(1, 2), sideWindows: true, plinth: second ? 3.2 : 1.0, rooftopRoom: r.chance(0.25), laundry: r.chance(0.8) }, r);
        // a few wall units and a dish
        for (let f = 1; f < floors; f++) if (r.chance(0.35)) {
          b.push().translate(r.range(-w / 2 + 1, w / 2 - 1), f * 2.9 + 1.0, d / 2);
          acUnit(b);
          b.pop();
        }
        if (r.chance(0.3)) {
          b.push().translate(r.range(-w / 3, w / 3), floors * 2.9 + 0.4, d / 2 - 0.3);
          dish(b, r);
          b.pop();
        }
      });
      box(pos, hint, yaw, w / 2 + 0.2, d / 2 + 0.2, floors * 3 + 3);
      // street-level life in front
      if (!second) {
        const fu = side * (ws(ic) + 0.9);
        if (r.chance(0.4)) {
          L.ground(ic + r.range(-w / 3, w / 3), fu, 0, tmp);
          put(tmp, L.along(ic, hint).multiplyScalar(r.chance(0.5) ? 1 : -1), r.range(-0.3, 0.3) + Math.PI / 2, (b) => scooter(b, r));
          round(tmp, 0.55, 1.2);
        }
        if (r.chance(0.5)) {
          L.ground(ic + w / 2 - 0.8, side * (front + 0.4), 0, tmp);
          put(tmp, L.toRoad(ic, u, hint), 0, (b) => potPlant(b, r, r.range(0.9, 1.4)));
        }
        if (r.chance(0.25)) {
          L.ground(ic - w / 2 + 0.7, side * (front + 0.5), 0, tmp);
          put(tmp, L.toRoad(ic, u, hint), r.range(-1, 1), (b) => oilDrum(b, r));
        }
      }
      i += w + r.range(0.5, 1.6);
      n++;
    }
  };
  const inGarage = (i: number) => i > -6 && i < 15;
  const plaza = (i: number) => i > 100 && i < 124;
  const harbourWater = (i: number) => i < 80;
  row(1, 17, 100, () => false);
  row(1, 125, 168, () => false);
  row(-1, 80, 160, () => false);
  row(1, 17, 98, (i) => plaza(i) || inGarage(i), true);
  row(1, 126, 150, () => false, true);
  void harbourWater;

  // --- the garage, fish shed, square --------------------------------------------
  const garageU = ws(5) + 4.3 + 6.5 / 2;
  L.ground(5, garageU, 0, pos);
  L.toRoad(5, garageU, hint);
  put(pos, hint, 0, (b) => garage(b, r, 8.5, 6.5));
  box(pos, hint, 0, 4.4, 3.4, 8);
  // tyres, drums and a bench on the forecourt
  for (let k = 0; k < 2; k++) {
    L.ground(-1.5 + k * 11.5, ws(5) + 1.0, 0, tmp);
    put(tmp, hint, r.range(0, 6), (b) => tyreStack(b, r, 3 + k * 2));
    round(tmp, 0.4, 1.2);
  }
  L.ground(9.5, ws(5) + 1.2, 0, tmp);
  put(tmp, L.toRoad(5, 1, hint), 0, (b) => oilDrum(b, r));
  round(tmp, 0.35, 1);

  const shedU = -(ws(9) + 1.3 + 2.5);
  L.ground(9, shedU, 0, pos);
  L.toRoad(9, shedU, hint);
  put(pos, hint, 0, (b) => fishShed(b, r, 8, 4.6));
  for (const sx of [-3.9, 3.9]) {
    L.ground(9 + sx, shedU - 2.2, 0, tmp);
    round(tmp, 0.25, 3.5);
  }

  const sq = plan.square;
  // chai stall with stools, fruit cart, an auto and a bench in the square
  L.ground(sq - 9, -(ws(sq) + 2.0), 0, pos);
  put(pos, L.toRoad(sq, -1, hint), 0.1, (b) => {
    chaiStall(b, r);
    for (let k = 0; k < 4; k++) {
      b.push().translate(-1.6 + k * 0.7, 0, 1.7 + (k % 2) * 0.35);
      stool(b, [P.plasticRed, P.plasticBlue, P.plasticGreen][k % 3]);
      b.pop();
    }
  });
  box(pos, hint, 0.1, 1.6, 0.8, 3);
  L.ground(sq + 6, -(ws(sq) + 1.8), 0, pos);
  put(pos, L.toRoad(sq, -1, hint), 0.3, (b) => fruitCart(b, r));
  round(pos, 0.9, 2);
  L.ground(sq - 22, -(ws(sq) + 1.6), 0, pos);
  put(pos, L.along(sq - 22, hint), 0.15, (b) => autoRickshaw(b, r));
  round(pos, 0.9, 2);
  L.ground(sq + 22, ws(sq) + 2.2, 0, pos);
  put(pos, L.toRoad(sq, 1, hint), 0, (b) => busShelter(b, r));
  box(pos, hint, 0, 2.3, 1.0, 3);
  L.ground(sq + 12, ws(sq) + 1.6, 0, pos);
  put(pos, L.toRoad(sq, 1, hint), 0, (b) => handPump(b));
  round(pos, 0.5, 1.5);
  L.ground(sq - 14, ws(sq) + 1.6, 0, pos);
  put(pos, L.toRoad(sq, 1, hint), 0, (b) => wayShrine(b));
  box(pos, hint, 0, 0.6, 0.5, 2);
  L.ground(sq - 4, ws(sq) + 2.0, 0, pos);
  put(pos, L.toRoad(sq, 1, hint), 0, (b) => bench(b));

  // --- shrine stair and temple --------------------------------------------------
  const sA = plan.stairA, sB = plan.stairB;
  const steps = Math.round((sB.length() - sA.length()) / 0.17);
  const stairW = 3.0;
  const stairFwd = road.left[sq];
  const stepPos = new THREE.Vector3();
  for (let k = 0; k < steps; k++) {
    const t = (k + 0.5) / steps;
    // straight line in direction space, height by length
    const hL = sA.length() + (sB.length() - sA.length()) * t - R;
    stepPos.copy(sA).normalize().lerp(sB.clone().normalize(), t).normalize().multiplyScalar(R + hL);
    const b = solid.at(stepPos);
    b.push().setMatrix(L.frame(stepPos, stairFwd, 0, m4));
    b.newObj();
    b.setPal(k % 6 === 5 ? P.pavingDark : P.paving).boxC(stairW, 1.6, 0.62, 0, -0.8, 0, { wobble: 0.012 });
    if (k % 3 === 0) {
      b.setPal(P.shrineRed).boxC(0.3, 0.5, 0.5, stairW / 2 + 0.2, 0.0, 0);
      b.setPal(P.shrineRed).boxC(0.3, 0.5, 0.5, -stairW / 2 - 0.2, 0.0, 0);
    }
    b.setPal(P.chalk).boxC(0.22, 0.55, 0.62, stairW / 2 + 0.2, -0.28, 0);
    b.setPal(P.chalk).boxC(0.22, 0.55, 0.62, -stairW / 2 - 0.2, -0.28, 0);
    if (k % 9 === 4) {
      b.setPal(P.metalDark).push().translate(stairW / 2 + 0.2, 0.2, 0).cyl(0.05, 0.04, 2.2, 5).pop();
      b.setPal(P.lamp).boxC(0.28, 0.2, 0.28, stairW / 2 + 0.2, 2.5, 0);
    }
    b.pop();
  }
  // gateway at the foot
  pos.copy(sA);
  put(pos, plan.templeFwd, 0, (b) => gateway(b, r, stairW));
  obstacles.addBox(pos, road.dir[sq].clone().cross(road.left[sq]), 1.9, 0.6, 5);
  // temple
  put(plan.templePos, plan.templeFwd, 0, (b) => temple(b, r));
  box(plan.templePos, plan.templeFwd, 0, 3.4, 4.0, 8);
  // goats on the steps and a dog at the gate
  for (let k = 0; k < 2; k++) {
    const t = 0.25 + k * 0.35;
    stepPos.copy(sA).normalize().lerp(sB.clone().normalize(), t).normalize().multiplyScalar(R + sA.length() - R + (sB.length() - sA.length()) * t + 0.05);
    put(stepPos, plan.templeFwd, r.range(-0.6, 0.6), (b) => b.push().translate(1.0, 0, 0).pop());
  }

  // --- poles, cables, bunting ---------------------------------------------------
  const anchors: THREE.Vector3[][] = [];
  const poleAt = (i: number, side: 1 | -1) => {
    const u = side * (ws(i) + 0.7);
    L.ground(i, u, 0, pos);
    L.toRoad(i, u, hint);
    const b = solid.at(pos);
    let local: V3[] = [];
    L.frame(pos, hint, 0, m4);
    b.push().setMatrix(m4);
    local = pole(b, r, 7.5, 0.03);
    b.pop();
    round(pos, 0.2, 8);
    return local.map(([x, y, z]) => new THREE.Vector3(x, y, z).applyMatrix4(m4));
  };
  for (let i = 8; i < 168; i += 13) anchors.push(poleAt(i, 1));
  for (let k = 0; k + 1 < anchors.length; k++) {
    const b = solid.at(anchors[k][0]);
    for (let j = 0; j < 3; j++) cableWorld(b, anchors[k][j], anchors[k + 1][j], 0.55 + j * 0.12);
  }
  // bunting across the square, hung from poles on both sides
  const ba: [THREE.Vector3[], THREE.Vector3[]][] = [];
  for (const di of [-8, 4, 16]) {
    ba.push([poleAt(sq + di, 1), poleAt(sq + di, -1)]);
  }
  for (const [a, c] of ba) {
    const b = solid.at(a[1]);
    bunting(b, r, a[1].clone().multiplyScalar(0.985), c[1].clone().multiplyScalar(0.985), 0.9);
    cableWorld(b, a[0], c[0], 0.9);
  }
  for (let k = 0; k + 1 < ba.length; k++) {
    const b = solid.at(ba[k][0][2]);
    cableWorld(b, ba[k][0][2], ba[k + 1][0][2], 0.6);
    cableWorld(b, ba[k][1][2], ba[k + 1][1][2], 0.6);
  }
  // street lamps in the lower town
  for (let i = 24; i < 100; i += 26) {
    L.ground(i, -(ws(i) + 0.6), 0, pos);
    L.toRoad(i, -1, hint);
    put(pos, hint, 0, (b) => streetLamp(b, 5.8));
    round(pos, 0.2, 7);
  }
  // milestone and a sign at the edge of town
  L.ground(150, -(ws(150) + 0.6), 0, pos);
  put(pos, L.toRoad(150, -1, hint), 0, (b) => milestone(b));
  round(pos, 0.25, 0.8);
  L.ground(160, ws(160) + 1.0, 0, pos);
  put(pos, L.toRoad(160, 1, hint), 0.15, (b) => signboard(b, r, 2.6, 1.2, P.signGreen, 1.5));
  round(pos, 0.3, 3);
  // bollards, crates and nets along the quay
  for (let i = 18; i < 78; i += 5) {
    const u = -(ws(i) + road.stripR[L.idx(i)] - 0.6);
    if (road.stripR[L.idx(i)] < 2.5) continue;
    L.ground(i + r.range(-1, 1), u, 0, pos);
    L.toRoad(i, u, hint);
    const roll = r.next();
    put(pos, hint, r.range(0, 6), (b) => (roll < 0.4 ? bollard(b) : roll < 0.65 ? crate(b, r) : roll < 0.85 ? netPile(b, r) : oilDrum(b, r)));
    if (roll < 0.4) round(pos, 0.2, 0.5);
  }

  // --- jetty and boats ----------------------------------------------------------
  const ji = 52;
  const ju = -(ws(ji) + 0.5);
  L.ground(ji, ju, 0.12, pos);
  L.toRoad(ji, ju, hint);
  const jetFrame = L.frame(pos, hint, 0, new THREE.Matrix4());
  const jb = new GeoBuilder();
  jetty(jb, r, 24, 2.6, 3.8);
  const bent = new GeoBuilder();
  bent.appendBent(jb, jetFrame);
  solid.at(pos).append(bent);
  const deckSrc = new GeoBuilder();
  deckSrc.setPal(P.concrete).box(2.6, 0.3, 24, 0, -0.3, 12);
  const deckBent = new GeoBuilder();
  deckBent.appendBent(deckSrc, jetFrame);
  const deckMesh = new THREE.Mesh(deckBent.toGeometry(), new THREE.MeshBasicMaterial());
  deckMesh.visible = false;
  ctx.ground.add(deckMesh, 'deck');
  // boats: moored on both sides of the jetty, and a fleet further out in the bay
  const boats = new Merger(60);
  const boatPos = new THREE.Vector3();
  const moor = (i: number, u: number, yaw: number, scale = 1) => {
    L.dirAt(i, u, boatPos);
    if (ctx.heightAt(boatPos) > -0.9) return false;
    boatPos.multiplyScalar(R + SEA - 0.02);
    const b = boats.at(boatPos);
    b.push().setMatrix(L.frame(boatPos, L.along(i, hint), yaw, m4));
    const L0 = r.range(5.6, 7.4) * scale;
    fishingBoat(b, r, L0, L0 * 0.145, HULLS[r.int(0, 2)]);
    b.pop();
    return true;
  };
  for (const [di, du, yaw] of [[-5, -13, 0.05], [5.2, -13.5, -0.08], [-5.4, -20, 0.1], [5.5, -21, 0.02], [0, -32, 0.5]] as const) moor(ji + di, du, yaw);
  for (let k = 0; k < 14; k++) moor(r.range(18, 90), -r.range(26, 60), r.range(-1.4, 1.4));
  // the sea is flat: boats are plain ink geometry, doubled-sided
  const boatMat = inkMaterial({ doubleSided: true, salt: 0.41 });
  boats.flush(group, boatMat, 'boats');

  // --- lighthouse on its point --------------------------------------------------
  const lhDir = dirFromLatLon(-25, 27);
  const lhH = ctx.heightAt(lhDir);
  pos.copy(lhDir).multiplyScalar(R + lhH);
  hint.copy(road.dir[road.named['lighthouse-view']]).sub(lhDir).normalize();
  put(pos, hint, 0, (b) => lighthouse(b));
  obstacles.add(pos, 3.0, 25);
  // keeper's hut beside it
  tmp.copy(lhDir).addScaledVector(road.left[road.named['lighthouse-view']], 0.06).normalize();
  pos.copy(tmp).multiplyScalar(R + ctx.heightAt(tmp));
  put(pos, hint, 0.5, (b) => house(b, { w: 5, d: 4.4, floors: 1, wash: P.chalk, plinth: 1, tanks: 1, laundry: false }, r));

  // --- done ---------------------------------------------------------------------
  const mat = inkMaterial({ doubleSided: true, salt: 0.29 });
  solid.flush(group, mat, 'town');
  void castShadow;
}
