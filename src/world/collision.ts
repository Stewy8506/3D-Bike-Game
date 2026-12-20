import * as THREE from 'three';
import { computeBoundsTree, disposeBoundsTree, acceleratedRaycast } from 'three-mesh-bvh';

// Ground queries against a simplified hit set: terrain chunks, the road
// ribbon, decks and ramps, each with its own BVH. Separate from what is
// drawn, so the render meshes can carry detail the bike never touches.

(THREE.BufferGeometry.prototype as any).computeBoundsTree = computeBoundsTree;
(THREE.BufferGeometry.prototype as any).disposeBoundsTree = disposeBoundsTree;
THREE.Mesh.prototype.raycast = acceleratedRaycast;

export type Surface = 'road' | 'shoulder' | 'terrain' | 'deck' | 'ramp' | 'dirt';

export interface GroundHit {
  hit: boolean;
  point: THREE.Vector3;
  normal: THREE.Vector3;
  dist: number;
  surface: Surface;
}

export class Ground {
  objects: THREE.Mesh[] = [];
  private rc = new THREE.Raycaster();
  private hits: THREE.Intersection[] = [];
  private _n = new THREE.Vector3();

  constructor() {
    (this.rc as any).firstHitOnly = true;
  }

  add(mesh: THREE.Mesh, surface: Surface) {
    (mesh.geometry as any).computeBoundsTree();
    mesh.userData.surface = surface;
    mesh.updateMatrixWorld(true);
    this.objects.push(mesh);
  }

  /** Casts a ray and returns the nearest surface hit. */
  cast(origin: THREE.Vector3, dir: THREE.Vector3, far: number, out?: GroundHit, skip?: Surface): GroundHit {
    const res: GroundHit = out ?? { hit: false, point: new THREE.Vector3(), normal: new THREE.Vector3(), dist: Infinity, surface: 'terrain' };
    res.hit = false;
    res.dist = Infinity;
    this.rc.set(origin, dir);
    this.rc.far = far;
    this.rc.near = 0;
    this.hits.length = 0;
    let best: THREE.Intersection | null = null;
    for (const o of this.objects) {
      if (skip && o.userData.surface === skip) continue;
      this.hits.length = 0;
      o.raycast(this.rc, this.hits);
      for (const h of this.hits) if (!best || h.distance < best.distance) best = h;
    }
    if (!best) return res;
    res.hit = true;
    res.dist = best.distance;
    res.point.copy(best.point);
    const obj = best.object as THREE.Mesh;
    let surf: Surface = obj.userData.surface;
    if (best.face) {
      this._n.copy(best.face.normal).transformDirection(obj.matrixWorld);
      if (this._n.dot(dir) > 0) this._n.negate();
      res.normal.copy(this._n);
      if (surf === 'road') {
        const ar = obj.geometry.getAttribute('aRoad') as THREE.BufferAttribute | undefined;
        const hw = obj.geometry.getAttribute('aHalfW') as THREE.BufferAttribute | undefined;
        if (ar && hw) {
          const u = Math.abs(ar.getX(best.face.a));
          if (u > hw.getX(best.face.a) + 0.2) surf = 'shoulder';
        }
      }
    } else {
      res.normal.copy(dir).negate();
    }
    res.surface = surf;
    return res;
  }
}

const _up = new THREE.Vector3();
const _d = new THREE.Vector3();
const _push = new THREE.Vector3();

/**
 * Solid things the bike slides around: circles (trees, poles) and oriented
 * rectangles (houses, walls) in the tangent plane, each with a radial extent
 * so a bridge deck never collides with what stands in the valley below it.
 */
export class Obstacles {
  private cell = 10;
  private map = new Map<number, number[]>();
  pos: THREE.Vector3[] = [];
  /** box axes (unit, tangent) and half extents; circles have hx = hz = radius */
  ax: THREE.Vector3[] = [];
  az: THREE.Vector3[] = [];
  hx: number[] = [];
  hz: number[] = [];
  round: boolean[] = [];
  r0: number[] = [];
  r1: number[] = [];

  private key(x: number, y: number, z: number) {
    return ((x + 64) * 128 + (y + 64)) * 128 + (z + 64);
  }
  private insert(p: THREE.Vector3, reach: number) {
    const i = this.pos.length - 1;
    const c = this.cell;
    const x0 = Math.floor((p.x - reach) / c), x1 = Math.floor((p.x + reach) / c);
    const y0 = Math.floor((p.y - reach) / c), y1 = Math.floor((p.y + reach) / c);
    const z0 = Math.floor((p.z - reach) / c), z1 = Math.floor((p.z + reach) / c);
    for (let x = x0; x <= x1; x++)
      for (let y = y0; y <= y1; y++)
        for (let z = z0; z <= z1; z++) {
          const k = this.key(x, y, z);
          let arr = this.map.get(k);
          if (!arr) this.map.set(k, (arr = []));
          arr.push(i);
        }
  }
  /** A round obstacle (tree, pole) standing at p, `height` metres tall. */
  add(p: THREE.Vector3, r: number, height = 8) {
    const up = p.clone().normalize();
    const { ax, az } = tangentAxes(up, null);
    this.push(p, ax, az, r, r, true, height);
  }
  /**
   * A rectangular obstacle centred at p: `xDir` (any vector, projected to the
   * tangent plane) is the box's local x; half extents hx (along x), hz.
   */
  addBox(p: THREE.Vector3, xDir: THREE.Vector3, hx: number, hz: number, height = 8) {
    const up = p.clone().normalize();
    const { ax, az } = tangentAxes(up, xDir);
    this.push(p, ax, az, hx, hz, false, height);
  }
  private push(p: THREE.Vector3, ax: THREE.Vector3, az: THREE.Vector3, hx: number, hz: number, round: boolean, height: number) {
    this.pos.push(p.clone());
    this.ax.push(ax);
    this.az.push(az);
    this.hx.push(hx);
    this.hz.push(hz);
    this.round.push(round);
    const pr = p.length();
    this.r0.push(pr - 1.2);
    this.r1.push(pr + height);
    this.insert(p, Math.hypot(hx, hz) + 1.5); // + the largest query radius
  }
  get count() {
    return this.pos.length;
  }
  /** True if a disc of radius r at p touches an obstacle (does not move p). */
  overlaps(p: THREE.Vector3, r: number) {
    const q = p.clone();
    return this.resolve(q, r) !== null;
  }

  /** Pushes a point (radius r) out of any obstacle; returns the push direction or null. */
  resolve(p: THREE.Vector3, r: number): THREE.Vector3 | null {
    const c = this.cell;
    const arr = this.map.get(this.key(Math.floor(p.x / c), Math.floor(p.y / c), Math.floor(p.z / c)));
    if (!arr) return null;
    const pl = p.length();
    _up.copy(p).divideScalar(pl);
    _push.set(0, 0, 0);
    let pushed = false;
    for (let k = 0; k < arr.length; k++) {
      const i = arr[k];
      if (pl < this.r0[i] || pl > this.r1[i]) continue;
      _d.copy(p).sub(this.pos[i]);
      _d.addScaledVector(_up, -_d.dot(_up));
      if (this.round[i]) {
        const dist = _d.length();
        const min = r + this.hx[i];
        if (dist < min && dist > 1e-4) {
          _d.divideScalar(dist);
          p.addScaledVector(_d, min - dist);
          _push.add(_d);
          pushed = true;
        }
        continue;
      }
      // oriented rectangle: closest point on it, then push out along the gap
      const a = _d.dot(this.ax[i]), b = _d.dot(this.az[i]);
      const hx = this.hx[i], hz = this.hz[i];
      const ca = Math.max(-hx, Math.min(hx, a)), cb = Math.max(-hz, Math.min(hz, b));
      const ea = a - ca, eb = b - cb;
      const dist = Math.hypot(ea, eb);
      if (dist >= r) continue;
      let na: number, nb: number, depth: number;
      if (dist > 1e-4) {
        na = ea / dist;
        nb = eb / dist;
        depth = r - dist;
      } else {
        // inside: leave by the nearest side
        const px = hx - Math.abs(a), pz = hz - Math.abs(b);
        if (px < pz) { na = Math.sign(a) || 1; nb = 0; depth = px + r; }
        else { na = 0; nb = Math.sign(b) || 1; depth = pz + r; }
      }
      _d.copy(this.ax[i]).multiplyScalar(na).addScaledVector(this.az[i], nb);
      p.addScaledVector(_d, depth);
      _push.add(_d);
      pushed = true;
    }
    return pushed && _push.lengthSq() > 1e-8 ? _push.normalize() : null;
  }
}

function tangentAxes(up: THREE.Vector3, xDir: THREE.Vector3 | null) {
  const ax = xDir ? xDir.clone() : new THREE.Vector3(1, 0, 0);
  ax.addScaledVector(up, -ax.dot(up));
  if (ax.lengthSq() < 1e-8) ax.set(0, 0, 1).addScaledVector(up, -up.z);
  ax.normalize();
  const az = new THREE.Vector3().crossVectors(ax, up).normalize();
  return { ax, az };
}
