import * as THREE from 'three';

// Placing things on a tiny planet: every prop is built in a local frame with
// +y up, then mapped onto the sphere with a frame whose y axis is the radial
// up and whose z axis points along a chosen heading.

const _up = new THREE.Vector3();
const _f = new THREE.Vector3();
const _r = new THREE.Vector3();

/** Matrix mapping local (x right, y up, z forward) to world at `pos`. */
export function frameMatrix(pos: THREE.Vector3, fwdHint: THREE.Vector3, out = new THREE.Matrix4()) {
  _up.copy(pos).normalize();
  _f.copy(fwdHint).addScaledVector(_up, -fwdHint.dot(_up));
  if (_f.lengthSq() < 1e-8) {
    _f.set(1, 0, 0).addScaledVector(_up, -_up.x);
    if (_f.lengthSq() < 1e-8) _f.set(0, 0, 1);
  }
  _f.normalize();
  _r.crossVectors(_up, _f).normalize();
  out.makeBasis(_r, _up, _f);
  out.setPosition(pos);
  return out;
}

/** Unit direction from latitude/longitude in degrees (+y north pole). */
export function dirFromLatLon(latDeg: number, lonDeg: number, out = new THREE.Vector3()) {
  const la = (latDeg * Math.PI) / 180, lo = (lonDeg * Math.PI) / 180;
  return out.set(Math.cos(la) * Math.sin(lo), Math.sin(la), Math.cos(la) * Math.cos(lo));
}

export function latLonFromDir(d: THREE.Vector3) {
  const n = d.clone().normalize();
  return {
    lat: (Math.asin(THREE.MathUtils.clamp(n.y, -1, 1)) * 180) / Math.PI,
    lon: (Math.atan2(n.x, n.z) * 180) / Math.PI,
  };
}

/** Tangent-plane basis at a unit direction: east and north (+y spin axis). */
export function tangentBasis(dir: THREE.Vector3) {
  const up = dir.clone().normalize();
  const east = new THREE.Vector3(0, 1, 0).cross(up);
  if (east.lengthSq() < 1e-8) east.set(1, 0, 0);
  east.normalize();
  const north = up.clone().cross(east).normalize();
  return { up, east, north };
}
