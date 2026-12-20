import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { GeoBuilder } from '../geo/builder';
import { frameMatrix, dirFromLatLon } from '../geo/frame';
import { inkMaterial } from '../render/inkMaterial';
import { P } from '../render/palette';
import { rng, type Rng } from '../core/math';
import { R, rawHeight } from './planet';

// Painted cumulus: clusters of squashed blobs with a flat-ish base, drawn
// with the ink material so they get outlines and two-tone shading like
// everything else. They drift slowly round the planet's spin axis.

function cumulus(b: GeoBuilder, r: Rng, size: number) {
  b.newObj();
  b.setPal(P.cloud);
  const n = 5 + r.int(0, 4);
  const len = size * (1.4 + r.range(0, 0.8));
  // a broad flat base
  b.push().translate(0, size * 0.18, 0);
  b.blob(size * 0.95, 2, 0.05, [len / size * 0.62, 0.32, 0.75], r.int(0, 999));
  b.pop();
  // the heaped tops, tallest near the middle
  for (let i = 0; i < n; i++) {
    const t = n === 1 ? 0 : i / (n - 1) - 0.5;
    const mid = 1 - Math.abs(t) * 1.4;
    const rad = size * r.range(0.42, 0.62) * (0.55 + 0.6 * mid);
    const x = t * len * 1.05 + r.range(-0.15, 0.15) * size;
    const y = size * 0.25 + rad * (0.45 + 0.35 * mid) + r.range(0, 0.2) * size;
    const z = r.range(-0.3, 0.3) * size;
    b.push().translate(x, y, z);
    b.blob(rad, 2, 0.06, [1, 0.82, 0.92], r.int(0, 999));
    b.pop();
  }
}

export function buildClouds(seed = 11) {
  const r = rng(seed);
  const b = new GeoBuilder();
  const count = 38;
  const golden = Math.PI * (3 - Math.sqrt(5));
  for (let k = 0; k < count; k++) {
    // a jittered Fibonacci sphere, thinned near the poles
    const y = 1 - ((k + 0.5) / count) * 2;
    const lat = Math.asin(y) * 0.86 * (180 / Math.PI) + r.range(-6, 6);
    const lon = ((k * golden * 180) / Math.PI + r.range(-12, 12)) % 360;
    const d = dirFromLatLon(lat, lon);
    // low over the land, lifted clear of hills and peaks underneath
    let top = 0;
    for (const [a, o] of [[0, 0], [5, 0], [-5, 0], [0, 6], [0, -6]]) top = Math.max(top, rawHeight(dirFromLatLon(lat + a, lon + o)));
    const alt = R + Math.max(26, top + 13) + r.range(0, 16);
    const pos = d.clone().multiplyScalar(alt);
    const fwd = new THREE.Vector3(0, 1, 0).cross(d).normalize();
    if (fwd.lengthSq() < 0.5) fwd.set(1, 0, 0);
    fwd.applyAxisAngle(d, r.range(-0.5, 0.5));
    b.push();
    b.setMatrix(frameMatrix(pos, fwd));
    b.rotateY(Math.PI / 2); // long axis along the drift direction
    cumulus(b, r, r.range(7, 12.5));
    b.pop();
  }
  // soft, rounded shading: weld the blobs' vertices and smooth the normals
  let geo = b.toGeometry();
  geo.deleteAttribute('normal');
  geo = mergeVertices(geo, 1e-3);
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, inkMaterial({ salt: 0.71 }));
  mesh.name = 'clouds';
  const group = new THREE.Group();
  group.add(mesh);
  return {
    group,
    update(_dt: number) {
      // static for now: drifting clouds would sail through the peaks
    },
  };
}
