import * as THREE from 'three';
import { GeoBuilder } from '../geo/builder';
import { frameMatrix, tangentBasis } from '../geo/frame';
import { inkMaterial, castShadow } from '../render/inkMaterial';
import { P } from '../render/palette';
import { rng } from '../core/math';
import { house, chaiStall, stool, lighthouse, WASHES } from '../world/kit/buildings';
import { pole, cableWorld, signboard, milestone, barrier, chevron } from '../world/kit/street';
import { broadleaf, palm, rock, shrub, cloudPuff } from '../world/kit/nature';

// Milestone 1 test scene: a patch of town on a 120 m sphere, to tune the
// render pipeline before the real planet exists.

export const TEST_R = 120;

export function buildTestScene(scene: THREE.Scene) {
  const origin = new THREE.Vector3(0, 0, 1);
  const { east, north } = tangentBasis(origin);
  const at = (x: number, z: number, lift = 0) =>
    origin.clone().addScaledVector(east, x / TEST_R).addScaledVector(north, z / TEST_R).normalize().multiplyScalar(TEST_R + lift);
  const fwdOf = (heading: number) => east.clone().multiplyScalar(Math.sin(heading)).addScaledVector(north, Math.cos(heading));

  // ground sphere
  const ground = new THREE.SphereGeometry(TEST_R, 220, 110);
  const n = ground.getAttribute('position').count;
  ground.setAttribute('aPal', new THREE.Float32BufferAttribute(new Float32Array(n).fill(P.grass), 1));
  ground.setAttribute('aObj', new THREE.Float32BufferAttribute(new Float32Array(n).fill(0.1), 1));
  const groundMesh = new THREE.Mesh(ground, inkMaterial({ salt: 0.01 }));
  scene.add(castShadow(groundMesh));

  const b = new GeoBuilder();
  const r = rng(7);
  const m = new THREE.Matrix4();
  const place = (x: number, z: number, heading: number, fn: () => void, lift = 0) => {
    b.push();
    b.setMatrix(frameMatrix(at(x, z, lift), fwdOf(heading), m));
    fn();
    b.pop();
  };

  // road running north-south through the middle
  for (let z = -60; z < 60; z += 2) {
    place(0, z + 1, 0, () => {
      b.newObj();
      b.setPal(P.asphalt).box(7, 0.12, 2.05, 0, -0.08, 0);
      b.setPal(P.paintWhite).box(0.15, 0.02, 2.05, -3.2, 0.04, 0);
      b.setPal(P.paintWhite).box(0.15, 0.02, 2.05, 3.2, 0.04, 0);
      if (((z / 2) | 0) % 2 === 0) b.setPal(P.paintWhite).box(0.15, 0.02, 1.2, 0, 0.04, 0);
      b.setPal(P.shoulder).box(1.6, 0.1, 2.05, -4.3, -0.08, 0);
      b.setPal(P.shoulder).box(1.6, 0.1, 2.05, 4.3, -0.08, 0);
    });
  }

  // a row of houses on each side
  let z = -28;
  let i = 0;
  while (z < 30) {
    const w = r.range(5, 7.5), d = r.range(6, 8);
    const floors = r.int(1, 3);
    place(-10.5 - d / 2 + 2, z + w / 2, Math.PI / 2, () =>
      house(b, { w, d, floors, wash: WASHES[i % WASHES.length], balcony: floors > 1, stairs: i % 3 === 0 ? 'left' : null, shop: i % 2 === 1, tanks: r.int(1, 2), sideWindows: true, plinth: 0.6, rooftopRoom: r.chance(0.3) }, r),
    );
    z += w + r.range(0.4, 1.5);
    i++;
  }
  z = -30;
  while (z < 26) {
    const w = r.range(5, 7), d = r.range(6, 7.5);
    const floors = r.int(1, 3);
    place(10.5 + d / 2 - 2, z + w / 2, -Math.PI / 2, () =>
      house(b, { w, d, floors, wash: WASHES[(i * 3) % WASHES.length], balcony: floors > 1, stairs: i % 2 === 0 ? 'right' : null, shop: i % 3 === 1, tanks: r.int(1, 2), sideWindows: true, plinth: 0.6 }, r),
    );
    z += w + r.range(0.4, 1.5);
    i++;
  }

  place(6.2, -6, -Math.PI / 2, () => chaiStall(b, r));
  for (let k = 0; k < 4; k++) place(5.0 + r.range(-0.4, 0.4), -7.5 + k * 0.8, 0, () => stool(b, [P.plasticRed, P.plasticBlue, P.plasticGreen][k % 3]));
  place(-6.5, 14, Math.PI / 2, () => signboard(b, r, 2.4, 1.1, P.signBlue, 1.4));
  place(5.2, 18, 0, () => milestone(b));
  place(5.0, 30, 0, () => barrier(b, 8));
  place(5.4, 40, -Math.PI / 2, () => chevron(b, 1));
  place(-30, 30, 0, () => lighthouse(b));

  // poles with cables along the left side
  const anchors: THREE.Vector3[][] = [];
  for (let k = 0; k < 6; k++) {
    const zz = -30 + k * 13;
    let local: [number, number, number][] = [];
    place(-5.4, zz, 0, () => {
      local = pole(b, r);
    });
    const fm = frameMatrix(at(-5.4, zz), fwdOf(0), new THREE.Matrix4());
    anchors.push(local.map(([x, y, zz2]) => new THREE.Vector3(x, y, zz2).applyMatrix4(fm)));
  }
  for (let k = 0; k + 1 < anchors.length; k++)
    for (let j = 0; j < 3; j++) cableWorld(b, anchors[k][j], anchors[k + 1][j], 0.5 + j * 0.15);

  const props = new THREE.Mesh(b.toGeometry(), inkMaterial({ doubleSided: true }));
  scene.add(castShadow(props));

  // vegetation
  const v = new GeoBuilder();
  const tr = rng(3);
  const vplace = (x: number, zz: number, fn: () => void) => {
    v.push();
    v.setMatrix(frameMatrix(at(x, zz), fwdOf(tr.range(0, 6)), m));
    fn();
    v.pop();
  };
  for (let k = 0; k < 8; k++) vplace(-22 + tr.range(-3, 3), -30 + k * 8, () => broadleaf(v, tr, tr.range(4.5, 6.5)));
  for (let k = 0; k < 6; k++) vplace(20 + tr.range(-3, 3), -26 + k * 10, () => palm(v, tr, tr.range(6, 8)));
  for (let k = 0; k < 10; k++) vplace(tr.range(-30, 30), tr.range(32, 55), () => (tr.chance(0.5) ? rock(v, tr, tr.range(0.8, 2.2)) : shrub(v, tr, tr.range(0.8, 1.4))));
  const veg = new THREE.Mesh(v.toGeometry(), inkMaterial({ doubleSided: true, sway: 0.004 }));
  scene.add(castShadow(veg));

  // a few cloud puffs above
  const c = new GeoBuilder();
  const cr = rng(5);
  for (let k = 0; k < 7; k++) {
    c.push();
    c.setMatrix(frameMatrix(at(cr.range(-90, 90), cr.range(-90, 90), cr.range(45, 70)), fwdOf(cr.range(0, 6)), m));
    cloudPuff(c, cr, cr.range(5, 9));
    c.pop();
  }
  const clouds = new THREE.Mesh(c.toGeometry(), inkMaterial({ salt: 0.77 }));
  scene.add(castShadow(clouds));

  return { origin: at(0, 0), up: origin.clone(), east, north, at };
}
