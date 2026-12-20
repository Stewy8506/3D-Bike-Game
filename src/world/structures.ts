import * as THREE from 'three';
import { GeoBuilder, type V3 } from '../geo/builder';
import { frameMatrix } from '../geo/frame';
import { P } from '../render/palette';
import { R, rawHeight } from './planet';
import { RF, SHOULDER, roadPoint, type Road } from './road';

// Road structures generated from the road flags: bridge decks with parapets
// and piers, tunnel tubes with stone portals.

export interface Run {
  a: number;
  b: number; // inclusive
}

export function runsOf(road: Road, bit: number): Run[] {
  const n = road.n;
  const runs: Run[] = [];
  let i = 0;
  // start from a sample that is off, so wrap-around runs stay whole
  let start = 0;
  while (start < n && road.flags[start] & bit) start++;
  if (start === n) return [{ a: 0, b: n - 1 }];
  for (let k = 0; k < n; k++) {
    i = (start + k) % n;
    if (road.flags[i] & bit) {
      const a = i;
      let len = 0;
      while (road.flags[(a + len) % n] & bit && len < n) len++;
      runs.push({ a, b: (a + len - 1) % n });
      k += len - 1;
    }
  }
  return runs;
}

const v3 = (p: THREE.Vector3): V3 => [p.x, p.y, p.z];

/** Bridge decks: side fascias, parapets with posts, piers down to the ground. */
export function buildBridges(road: Road, b: GeoBuilder, deck: GeoBuilder, kind: (run: Run) => 'concrete' | 'truss' | 'stone') {
  const runs = runsOf(road, RF.BRIDGE);
  const n = road.n;
  const p0 = new THREE.Vector3(), p1 = new THREE.Vector3(), p2 = new THREE.Vector3(), p3 = new THREE.Vector3();
  for (const run of runs) {
    const len = ((run.b - run.a + n) % n) + 1;
    const k = kind(run);
    b.newObj();
    for (let s = 0; s < len; s++) {
      const i = (run.a + s) % n, j = (i + 1) % n;
      if (s === len - 1) break;
      if (road.flags[i] & RF.GAP || road.flags[j] & RF.GAP) continue;
      for (const side of [-1, 1]) {
        const e = road.halfW[i] + SHOULDER, ej = road.halfW[j] + SHOULDER;
        // fascia: from deck edge down 1.1 m
        roadPoint(road, i, side * e, 0, p0);
        roadPoint(road, j, side * ej, 0, p1);
        roadPoint(road, j, side * ej, -1.1, p2);
        roadPoint(road, i, side * e, -1.1, p3);
        b.setPal(k === 'stone' ? P.stoneWall : P.concrete);
        if (side > 0) b.quad(v3(p0), v3(p3), v3(p2), v3(p1));
        else b.quad(v3(p0), v3(p1), v3(p2), v3(p3));
        // underside
        if (side > 0) {
          roadPoint(road, i, -e, -1.1, p0);
          roadPoint(road, j, -ej, -1.1, p1);
          b.quad(v3(p3), v3(p0), v3(p1), v3(p2));
        }
        // parapet wall (stone/concrete) or kerb + rail
        const wallH = k === 'truss' ? 0.3 : 0.75;
        const inner = side * (e - 0.25), innerJ = side * (ej - 0.25);
        roadPoint(road, i, inner, 0, p0);
        roadPoint(road, j, innerJ, 0, p1);
        roadPoint(road, j, innerJ, wallH, p2);
        roadPoint(road, i, inner, wallH, p3);
        b.setPal(k === 'stone' ? P.stoneWall : (s >> 1) % 2 === 0 ? P.kerbWhite : P.kerbBlack);
        if (side > 0) b.quad(v3(p0), v3(p1), v3(p2), v3(p3));
        else b.quad(v3(p0), v3(p3), v3(p2), v3(p1));
        roadPoint(road, i, side * e, wallH, p0);
        roadPoint(road, j, side * ej, wallH, p1);
        // top of the parapet
        if (side > 0) b.quad(v3(p3), v3(p2), v3(p1), v3(p0));
        else b.quad(v3(p3), v3(p0), v3(p1), v3(p2));
      }
      // piers every 9 m
      if (s % 9 === 4 && s > 2 && s < len - 3) {
        const c = roadPoint(road, i, 0, -1.1, new THREE.Vector3());
        const ground = rawHeight(road.dir[i]);
        const top = road.h[i] - 1.1;
        const h = top - ground + 1.0;
        if (h > 0.5) {
          b.newObj();
          b.push();
          b.setMatrix(frameMatrix(c, road.fwd[i]));
          b.setPal(k === 'stone' ? P.stoneWall : P.concrete);
          b.box(road.halfW[i] * 1.4, -h, 1.2, 0, 0, 0, { wobble: 0.04 });
          b.box(road.halfW[i] * 1.6, -0.5, 1.5, 0, 0, 0);
          b.pop();
        }
      }
    }
    // broken bridge: snapped slab ends, bent rebar, a fallen deck section below
    const gapA = Array.from({ length: len }, (_, s) => (run.a + s) % n).filter((i) => road.flags[i] & RF.GAP);
    if (gapA.length) {
      const g0 = gapA[0] - 1, g1 = gapA[gapA.length - 1] + 1;
      for (const [end, dir] of [[g0, 1], [g1, -1]] as const) {
        const c = roadPoint(road, end, 0, 0, new THREE.Vector3());
        b.newObj();
        b.push();
        b.setMatrix(frameMatrix(c, road.fwd[end]));
        const hw = road.halfW[end] + SHOULDER;
        b.setPal(P.concrete);
        // ragged lip: a few uneven blocks overhanging the break
        for (let q = 0; q < 6; q++) b.box(hw * 0.36, 0.5 + ((q * 37) % 5) * 0.1, 0.5 + ((q * 53) % 4) * 0.2, -hw + hw * 0.36 * q + hw * 0.18, -1.1, dir * (0.3 + ((q * 29) % 3) * 0.25), { wobble: 0.06 });
        b.setPal(P.tinRust);
        for (let q = 0; q < 7; q++) b.rod([-hw + q * (hw / 3.3), -0.6, dir * 0.5], [-hw + q * (hw / 3.3) + 0.1, -0.5 - ((q * 17) % 4) * 0.1, dir * (1.3 + ((q * 41) % 5) * 0.15)], 0.03, 3);
        b.pop();
      }
      // fallen deck chunk resting tilted on the gully floor
      const mid = roadPoint(road, Math.round((g0 + g1) / 2), 0, -4.5, new THREE.Vector3());
      b.newObj();
      b.push();
      b.setMatrix(frameMatrix(mid, road.fwd[g0]));
      b.rotateX(0.35).rotateZ(0.12);
      b.setPal(P.concreteDark).box(road.halfW[g0] * 1.6, 0.4, 3.4, 0, 0, 0, { wobble: 0.08 });
      b.setPal(P.kerbWhite).box(0.3, 0.7, 3.4, road.halfW[g0] * 0.8, 0.4, 0);
      b.pop();
    }
    // abutments at both ends
    for (const end of [run.a, run.b]) {
      const c = roadPoint(road, end, 0, -1.1, new THREE.Vector3());
      b.newObj();
      b.push();
      b.setMatrix(frameMatrix(c, road.fwd[end]));
      b.setPal(P.stoneWall);
      const hw = road.halfW[end] + SHOULDER + 0.4;
      b.boxMinMax(-hw, -3.5, -1.2, hw, 1.05, 1.2, { wobble: 0.05 });
      b.pop();
    }
  }
  return runs;
}

/** Tunnel tubes and stone portals. */
export function buildTunnels(road: Road, b: GeoBuilder) {
  const runs = runsOf(road, RF.TUNNEL);
  const n = road.n;
  const ARCH = 9;
  for (const run of runs) {
    const len = ((run.b - run.a + n) % n) + 1;
    b.newObj();
    b.setPal(P.stoneWall);
    for (let s = 0; s < len - 1; s++) {
      const i = (run.a + s) % n, j = (i + 1) % n;
      const ring = (k: number, t: number) => {
        // semicircle arch over the road (from left wall to right wall)
        const hw = road.halfW[k] + 1.4;
        const a = Math.PI * t;
        const u = Math.cos(a) * hw;
        const lift = 0.0 + Math.sin(a) * 5.6;
        return roadPoint(road, k, u, lift, new THREE.Vector3());
      };
      for (let a = 0; a < ARCH; a++) {
        const A = ring(i, a / ARCH), B = ring(i, (a + 1) / ARCH), C = ring(j, (a + 1) / ARCH), D = ring(j, a / ARCH);
        // faces point inward (toward the road)
        b.quad(v3(A), v3(D), v3(C), v3(B), (s >> 2) % 2 === 0 ? P.stoneWall : P.concreteDark);
      }
      // lamps along the ceiling
      if (s % 6 === 3) {
        const c = ring(i, 0.5);
        b.push().setMatrix(frameMatrix(c, road.fwd[i])).setPal(P.lamp).boxC(0.8, 0.12, 0.25, 0, -0.1, 0).pop();
      }
    }
    // portals: a stone face with an arch opening and a cap, at both ends
    for (const [end, dirSign] of [[run.a, -1], [run.b, 1]] as const) {
      const c = roadPoint(road, end, 0, 0, new THREE.Vector3());
      const fwd = road.fwd[end].clone().multiplyScalar(dirSign);
      b.newObj();
      b.push();
      b.setMatrix(frameMatrix(c, fwd));
      const hw = road.halfW[end] + 1.4;
      b.setPal(P.stoneWall);
      // left and right piers of the facade
      b.boxMinMax(hw, -1, -0.6, hw + 6, 9, 0.8, { wobble: 0.05 });
      b.boxMinMax(-hw - 6, -1, -0.6, -hw, 9, 0.8, { wobble: 0.05 });
      // arch lintel built from wedge blocks
      const steps = 9;
      for (let k = 0; k < steps; k++) {
        const a0 = (k / steps) * Math.PI, a1 = ((k + 1) / steps) * Math.PI;
        const r0 = hw, r1 = hw + 1.1;
        const pts: [number, number][] = [
          [Math.cos(a0) * r0, Math.sin(a0) * 5.6],
          [Math.cos(a1) * r0, Math.sin(a1) * 5.6],
          [Math.cos(a1) * r1, Math.sin(a1) * 5.6 + 1.1],
          [Math.cos(a0) * r1, Math.sin(a0) * 5.6 + 1.1],
        ];
        b.setPal(k % 2 ? P.stoneWall : P.rockWarm);
        b.push().translate(0, 0, 0.1).prism(pts, 1.5).pop();
      }
      // fill above the arch up to the cap
      b.setPal(P.stoneWall);
      b.boxMinMax(-hw - 6, 6.7, -0.6, hw + 6, 9, 0.8, { wobble: 0.04 });
      b.setPal(P.concrete).boxMinMax(-hw - 6.3, 9, -0.8, hw + 6.3, 9.5, 1.0);
      // painted name board on the portal
      b.setPal(P.signWhite).boxC(4.2, 0.9, 0.08, 0, 7.6, 0.85);
      b.setPal(P.signRed).boxC(3.6, 0.12, 0.03, 0, 7.75, 0.9);
      b.setPal(P.metalDark).boxC(3.0, 0.12, 0.03, 0, 7.45, 0.9);
      b.pop();
    }
  }
  return runs;
}

export { R };
