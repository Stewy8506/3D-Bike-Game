import * as THREE from 'three';
import { clamp, lerp, smoothstep } from '../core/math';
import { R } from './planet';

// Hand-made changes to the ground that the road's cut and fill doesn't know
// about: level pads (a temple platform) and corridors cut to a sloping line
// (a stair up a hill). Registered by the world layout before the terrain is
// built, applied last in terrainAt.

interface Pad {
  c: THREE.Vector3; // unit direction of the centre
  r: number; // flat radius (m)
  bank: number; // blend distance beyond the radius (m)
  h: number; // target height above R
  mode: 'level' | 'cut' | 'fill';
}

interface Corridor {
  a: THREE.Vector3; // unit directions of the ends
  b: THREE.Vector3;
  ha: number; // line heights at the ends (above R)
  hb: number;
  halfW: number;
  bank: number;
  /** only lower the ground (a cutting); never raise it */
  cutOnly: boolean;
}

const pads: Pad[] = [];
const corridors: Corridor[] = [];
const _v = new THREE.Vector3();
const _ab = new THREE.Vector3();

export function clearEarthworks() {
  pads.length = 0;
  corridors.length = 0;
}

export function addPad(center: THREE.Vector3, r: number, h: number, bank = 3, mode: Pad['mode'] = 'level') {
  pads.push({ c: center.clone().normalize(), r, bank, h, mode });
}

/** A corridor from world point a to b; ground inside it follows the straight line between their heights. */
export function addCorridor(a: THREE.Vector3, b: THREE.Vector3, halfW: number, bank = 1.5, cutOnly = true) {
  corridors.push({
    a: a.clone().normalize(),
    b: b.clone().normalize(),
    ha: a.length() - R,
    hb: b.length() - R,
    halfW,
    bank,
    cutOnly,
  });
}

/** Applies the registered earthworks to a terrain height at unit direction d. */
export function applyEarthworks(d: THREE.Vector3, h: number) {
  for (let i = 0; i < pads.length; i++) {
    const p = pads[i];
    const dist = Math.acos(clamp(d.dot(p.c), -1, 1)) * R;
    if (dist > p.r + p.bank) continue;
    const k = 1 - smoothstep(p.r, p.r + p.bank, dist);
    if (p.mode === 'cut' && h <= p.h) continue;
    if (p.mode === 'fill' && h >= p.h) continue;
    h = lerp(h, p.h, k);
  }
  for (let i = 0; i < corridors.length; i++) {
    const c = corridors[i];
    // project onto the chord a->b in the tangent sense (small distances)
    _ab.subVectors(c.b, c.a);
    const L2 = _ab.lengthSq();
    _v.subVectors(d, c.a);
    let t = L2 > 0 ? _v.dot(_ab) / L2 : 0;
    if (t < -0.05 || t > 1.05) continue;
    t = clamp(t, 0, 1);
    _v.copy(c.a).addScaledVector(_ab, t);
    const lat = _v.distanceTo(d) * R;
    if (lat > c.halfW + c.bank) continue;
    const line = lerp(c.ha, c.hb, t);
    if (c.cutOnly && h <= line) continue;
    const k = 1 - smoothstep(c.halfW, c.halfW + c.bank, lat);
    h = lerp(h, line, k);
  }
  return h;
}
