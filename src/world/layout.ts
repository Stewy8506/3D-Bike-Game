import * as THREE from 'three';
import { frameMatrix } from '../geo/frame';
import { R } from './planet';
import type { Road } from './road';

const _up = new THREE.Vector3();
const _h = new THREE.Vector3();

/** Places things relative to the road: sample index, lateral offset (+ left). */
export class Layout {
  private m = new THREE.Matrix4();
  constructor(public road: Road, public heightAt: (d: THREE.Vector3) => number) {}

  idx(i: number) {
    const n = this.road.n;
    return ((Math.round(i) % n) + n) % n;
  }
  /** Unit direction of the point u metres left of sample i. */
  dirAt(i: number, u: number, out = new THREE.Vector3()) {
    const k = this.idx(i);
    return out.copy(this.road.dir[k]).multiplyScalar(R).addScaledVector(this.road.left[k], u).normalize();
  }
  /** Point on the finished ground (plus lift). */
  ground(i: number, u: number, lift = 0, out = new THREE.Vector3()) {
    this.dirAt(i, u, out);
    const h = this.heightAt(out);
    return out.multiplyScalar(R + h + lift);
  }
  /** Radial point at a fixed height above R (water, sea level). */
  level(i: number, u: number, h: number, out = new THREE.Vector3()) {
    return this.dirAt(i, u, out).multiplyScalar(R + h);
  }
  /** Heading that faces the road from lateral offset u. */
  toRoad(i: number, u: number, out = new THREE.Vector3()) {
    return out.copy(this.road.left[this.idx(i)]).multiplyScalar(u > 0 ? -1 : 1);
  }
  along(i: number, out = new THREE.Vector3()) {
    return out.copy(this.road.fwd[this.idx(i)]);
  }
  /** Frame matrix at pos facing `hint` turned by `yaw` about the local up. */
  frame(pos: THREE.Vector3, hint: THREE.Vector3, yaw = 0, out = this.m) {
    _up.copy(pos).normalize();
    _h.copy(hint);
    if (yaw) _h.applyAxisAngle(_up, yaw);
    return frameMatrix(pos, _h, out);
  }
}
