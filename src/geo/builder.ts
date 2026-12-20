import * as THREE from 'three';
import { hash3 } from '../core/math';

// GeoBuilder: the parametric prop kit's foundation. Accumulates flat-shaded
// triangles with a palette index and an object id per vertex, under a
// transform stack. Everything in the world (houses, stairs, trucks, the bike)
// is built with it, then merged per chunk into a single BufferGeometry.

export type V3 = [number, number, number];
export type V2 = [number, number];

const _v = new THREE.Vector3();
const _n = new THREE.Vector3();
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _c = new THREE.Vector3();
const _t = new THREE.Matrix4();
const _bo = new THREE.Vector3();
const _bx = new THREE.Vector3();
const _by = new THREE.Vector3();
const _bz = new THREE.Vector3();
const _bq = new THREE.Quaternion();
const _ba = new THREE.Vector3();
const _bt = new THREE.Vector3();
const _bw = new THREE.Vector3();
const _bn = new THREE.Vector3();

let objCounter = 1;
export function nextObjId() {
  objCounter++;
  return (objCounter * 0.6180339887498949) % 1;
}

export interface BoxOpts {
  /** skip faces: any of 'px','nx','py','ny','pz','nz' */
  skip?: string;
  /** per-face palette overrides */
  faces?: Partial<Record<'px' | 'nx' | 'py' | 'ny' | 'pz' | 'nz', number>>;
  /** corner wobble in metres (deterministic), for hand-made irregularity */
  wobble?: number;
  /** taper the top face (scale of the top relative to the bottom) */
  taper?: number;
}

export class GeoBuilder {
  P: number[] = [];
  N: number[] = [];
  C: number[] = [];
  O: number[] = [];
  pal = 0;
  obj = 0;
  m = new THREE.Matrix4();
  private nm = new THREE.Matrix3();
  private nmDirty = true;
  private stack: THREE.Matrix4[] = [];

  get vertexCount() {
    return this.P.length / 3;
  }

  setPal(p: number) {
    this.pal = p;
    return this;
  }
  newObj() {
    this.obj = nextObjId();
    return this;
  }

  // --- transform stack ------------------------------------------------------
  push() {
    this.stack.push(this.m.clone());
    return this;
  }
  pop() {
    const m = this.stack.pop();
    if (m) this.m.copy(m);
    this.nmDirty = true;
    return this;
  }
  translate(x: number, y: number, z: number) {
    this.m.multiply(_t.makeTranslation(x, y, z));
    this.nmDirty = true;
    return this;
  }
  rotateX(a: number) {
    this.m.multiply(_t.makeRotationX(a));
    this.nmDirty = true;
    return this;
  }
  rotateY(a: number) {
    this.m.multiply(_t.makeRotationY(a));
    this.nmDirty = true;
    return this;
  }
  rotateZ(a: number) {
    this.m.multiply(_t.makeRotationZ(a));
    this.nmDirty = true;
    return this;
  }
  scale(x: number, y = x, z = x) {
    this.m.multiply(_t.makeScale(x, y, z));
    this.nmDirty = true;
    return this;
  }
  apply(mat: THREE.Matrix4) {
    this.m.multiply(mat);
    this.nmDirty = true;
    return this;
  }
  setMatrix(mat: THREE.Matrix4) {
    this.m.copy(mat);
    this.nmDirty = true;
    return this;
  }
  identity() {
    this.m.identity();
    this.nmDirty = true;
    return this;
  }

  private normalMat() {
    if (this.nmDirty) {
      this.nm.getNormalMatrix(this.m);
      this.nmDirty = false;
    }
    return this.nm;
  }

  /** Raw vertex with an explicit local normal. */
  vert(p: V3, n: V3, pal = this.pal) {
    _v.set(p[0], p[1], p[2]).applyMatrix4(this.m);
    _n.set(n[0], n[1], n[2]).applyMatrix3(this.normalMat()).normalize();
    this.P.push(_v.x, _v.y, _v.z);
    this.N.push(_n.x, _n.y, _n.z);
    this.C.push(pal);
    this.O.push(this.obj);
  }

  /** Flat-shaded triangle, counter-clockwise seen from the front. */
  tri(a: V3, b: V3, c: V3, pal = this.pal) {
    _a.set(a[0], a[1], a[2]);
    _b.set(b[0], b[1], b[2]).sub(_a);
    _c.set(c[0], c[1], c[2]).sub(_a);
    _b.cross(_c);
    if (_b.lengthSq() < 1e-14) return;
    _b.normalize();
    const n: V3 = [_b.x, _b.y, _b.z];
    this.vert(a, n, pal);
    this.vert(b, n, pal);
    this.vert(c, n, pal);
  }
  quad(a: V3, b: V3, c: V3, d: V3, pal = this.pal) {
    this.tri(a, b, c, pal);
    this.tri(a, c, d, pal);
  }
  /** Convex polygon fan. */
  poly(pts: V3[], pal = this.pal) {
    for (let i = 1; i + 1 < pts.length; i++) this.tri(pts[0], pts[i], pts[i + 1], pal);
  }

  /** Axis-aligned box from min to max corner (in the current transform). */
  boxMinMax(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, o: BoxOpts = {}) {
    const w = o.wobble ?? 0;
    const tp = o.taper ?? 1;
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    const corner = (x: number, y: number, z: number): V3 => {
      let px = x, pz = z;
      if (tp !== 1 && y === y1) {
        px = cx + (x - cx) * tp;
        pz = cz + (z - cz) * tp;
      }
      if (w > 0) {
        // wobble keyed on the world position so shared corners stay welded
        _v.set(px, y, pz).applyMatrix4(this.m);
        const qx = Math.round(_v.x * 20), qy = Math.round(_v.y * 20), qz = Math.round(_v.z * 20);
        px += (hash3(qx, qy, qz) - 0.5) * 2 * w;
        pz += (hash3(qz, qx, qy) - 0.5) * 2 * w;
      }
      return [px, y, pz];
    };
    const p000 = corner(x0, y0, z0), p100 = corner(x1, y0, z0), p010 = corner(x0, y1, z0), p110 = corner(x1, y1, z0);
    const p001 = corner(x0, y0, z1), p101 = corner(x1, y0, z1), p011 = corner(x0, y1, z1), p111 = corner(x1, y1, z1);
    const skip = o.skip ?? '';
    const f = o.faces ?? {};
    const pal = this.pal;
    if (!skip.includes('px')) this.quad(p100, p110, p111, p101, f.px ?? pal);
    if (!skip.includes('nx')) this.quad(p001, p011, p010, p000, f.nx ?? pal);
    if (!skip.includes('py')) this.quad(p010, p011, p111, p110, f.py ?? pal);
    if (!skip.includes('ny')) this.quad(p000, p100, p101, p001, f.ny ?? pal);
    if (!skip.includes('pz')) this.quad(p001, p101, p111, p011, f.pz ?? pal);
    if (!skip.includes('nz')) this.quad(p100, p000, p010, p110, f.nz ?? pal);
    return this;
  }
  /** Box of size w×h×d, centred on x/z, standing on y=0 (+ offsets). */
  box(w: number, h: number, d: number, x = 0, y = 0, z = 0, o: BoxOpts = {}) {
    return this.boxMinMax(x - w / 2, y, z - d / 2, x + w / 2, y + h, z + d / 2, o);
  }
  /** Box centred on (x,y,z). */
  boxC(w: number, h: number, d: number, x = 0, y = 0, z = 0, o: BoxOpts = {}) {
    return this.boxMinMax(x - w / 2, y - h / 2, z - d / 2, x + w / 2, y + h / 2, z + d / 2, o);
  }

  /** Cylinder/cone along +y from y0 to y0+h. */
  cyl(r0: number, r1: number, h: number, seg = 8, o: { smooth?: boolean; caps?: boolean; y0?: number; phase?: number; capPal?: number } = {}) {
    const y0 = o.y0 ?? 0, y1 = y0 + h;
    const caps = o.caps ?? true;
    const ph = o.phase ?? 0;
    const slope = (r0 - r1) / h;
    for (let i = 0; i < seg; i++) {
      const a0 = ph + (i / seg) * Math.PI * 2, a1 = ph + ((i + 1) / seg) * Math.PI * 2;
      const c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
      const A: V3 = [c0 * r0, y0, s0 * r0], B: V3 = [c1 * r0, y0, s1 * r0];
      const C: V3 = [c1 * r1, y1, s1 * r1], D: V3 = [c0 * r1, y1, s0 * r1];
      if (o.smooth) {
        const nl = (c: number, s: number): V3 => {
          const l = Math.hypot(1, slope);
          return [c / l, slope / l, s / l];
        };
        const n0 = nl(c0, s0), n1 = nl(c1, s1);
        this.vert(A, n0); this.vert(C, n1); this.vert(B, n1);
        if (r1 > 1e-6) { this.vert(A, n0); this.vert(D, n0); this.vert(C, n1); }
      } else {
        if (r1 > 1e-6) this.quad(A, D, C, B);
        else this.tri(A, D, B);
      }
      if (caps) {
        const cp = o.capPal ?? this.pal;
        if (r1 > 1e-6) this.tri([0, y1, 0], C, D, cp);
        if (r0 > 1e-6) this.tri([0, y0, 0], A, B, cp);
      }
    }
    return this;
  }

  /** Cylinder between two points (for posts, rails, pipes, spokes). */
  rod(a: V3, b: V3, r: number, seg = 5, smooth = false, caps = true) {
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b);
    const dir = B.clone().sub(A);
    const len = dir.length();
    if (len < 1e-5) return this;
    dir.divideScalar(len);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
    const mat = new THREE.Matrix4().compose(A, q, new THREE.Vector3(1, 1, 1));
    this.push().apply(mat).cyl(r, r, len, seg, { smooth, caps }).pop();
    return this;
  }

  /** Low-poly icosphere-ish blob, optionally jittered (rocks, foliage, clouds). */
  blob(r: number, detail = 1, jitter = 0, squash: V3 = [1, 1, 1], seed = 0) {
    const geo = new THREE.IcosahedronGeometry(1, detail);
    const pos = geo.getAttribute('position') as THREE.BufferAttribute;
    const pts: V3[] = [];
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      const k = 1 + (jitter > 0 ? (hash3(Math.round(x * 97) + seed, Math.round(y * 97), Math.round(z * 97)) - 0.5) * 2 * jitter : 0);
      pts.push([x * r * k * squash[0], y * r * k * squash[1], z * r * k * squash[2]]);
    }
    for (let i = 0; i < pts.length; i += 3) this.tri(pts[i], pts[i + 1], pts[i + 2]);
    geo.dispose();
    return this;
  }

  /** Extrude a 2D outline (x,y) along z, from -d/2 to +d/2. */
  prism(shapeIn: V2[], d: number, o: { capPal?: number; sidePal?: number; noCaps?: boolean } = {}) {
    let shape = shapeIn;
    if (THREE.ShapeUtils.isClockWise(shape.map(([x, y]) => new THREE.Vector2(x, y)))) shape = [...shapeIn].reverse();
    const n = shape.length;
    const z0 = -d / 2, z1 = d / 2;
    // sides (outline is counter-clockwise now, so these face outward)
    for (let i = 0; i < n; i++) {
      const [ax, ay] = shape[i], [bx, by] = shape[(i + 1) % n];
      this.quad([ax, ay, z1], [ax, ay, z0], [bx, by, z0], [bx, by, z1], o.sidePal ?? this.pal);
    }
    if (o.noCaps) return this;
    // caps (triangulated, handles concave outlines); orient each triangle
    const contour = shape.map(([x, y]) => new THREE.Vector2(x, y));
    const tris = THREE.ShapeUtils.triangulateShape(contour, []);
    const cp = o.capPal ?? this.pal;
    for (const [i, j, k] of tris) {
      let A = shape[i], B = shape[j], C = shape[k];
      const area = (B[0] - A[0]) * (C[1] - A[1]) - (C[0] - A[0]) * (B[1] - A[1]);
      if (area < 0) [B, C] = [C, B];
      this.tri([A[0], A[1], z1], [B[0], B[1], z1], [C[0], C[1], z1], cp);
      this.tri([A[0], A[1], z0], [C[0], C[1], z0], [B[0], B[1], z0], cp);
    }
    return this;
  }

  /** Surface of revolution around +y from a (radius, y) profile. */
  lathe(profile: V2[], seg = 10, smooth = true, phase = 0) {
    for (let j = 0; j + 1 < profile.length; j++) {
      const [r0, y0] = profile[j], [r1, y1] = profile[j + 1];
      const dr = r1 - r0, dy = y1 - y0;
      const len = Math.hypot(dr, dy) || 1;
      // outward normal in the (r,y) plane
      const nr = dy / len, ny = -dr / len;
      for (let i = 0; i < seg; i++) {
        const a0 = phase + (i / seg) * Math.PI * 2, a1 = phase + ((i + 1) / seg) * Math.PI * 2;
        const c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
        const A: V3 = [c0 * r0, y0, s0 * r0], B: V3 = [c1 * r0, y0, s1 * r0];
        const C: V3 = [c1 * r1, y1, s1 * r1], D: V3 = [c0 * r1, y1, s0 * r1];
        if (smooth) {
          const n0: V3 = [c0 * nr, ny, s0 * nr], n1: V3 = [c1 * nr, ny, s1 * nr];
          this.vert(A, n0); this.vert(C, n1); this.vert(B, n1);
          this.vert(A, n0); this.vert(D, n0); this.vert(C, n1);
        } else {
          this.quad(A, D, C, B);
        }
      }
    }
    return this;
  }

  /** Tube along a polyline (cables, rails, handlebars). */
  tube(path: V3[], r: number, seg = 4, smooth = true) {
    if (path.length < 2) return this;
    const pts = path.map((p) => new THREE.Vector3(...p));
    const frames: { n: THREE.Vector3; b: THREE.Vector3 }[] = [];
    let prevN: THREE.Vector3 | null = null;
    for (let i = 0; i < pts.length; i++) {
      const t = new THREE.Vector3();
      if (i === 0) t.subVectors(pts[1], pts[0]);
      else if (i === pts.length - 1) t.subVectors(pts[i], pts[i - 1]);
      else t.subVectors(pts[i + 1], pts[i - 1]);
      t.normalize();
      let n: THREE.Vector3;
      if (!prevN) {
        const ref = Math.abs(t.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
        n = new THREE.Vector3().crossVectors(t, ref).normalize();
      } else {
        n = prevN.clone().sub(t.clone().multiplyScalar(prevN.dot(t))).normalize();
      }
      const b = new THREE.Vector3().crossVectors(t, n).normalize();
      frames.push({ n, b });
      prevN = n;
    }
    const ring = (i: number, k: number): { p: V3; n: V3 } => {
      const a = (k / seg) * Math.PI * 2;
      const { n, b } = frames[i];
      const dx = n.x * Math.cos(a) + b.x * Math.sin(a);
      const dy = n.y * Math.cos(a) + b.y * Math.sin(a);
      const dz = n.z * Math.cos(a) + b.z * Math.sin(a);
      return { p: [pts[i].x + dx * r, pts[i].y + dy * r, pts[i].z + dz * r], n: [dx, dy, dz] };
    };
    for (let i = 0; i + 1 < pts.length; i++) {
      for (let k = 0; k < seg; k++) {
        const A = ring(i, k), B = ring(i, k + 1), C = ring(i + 1, k + 1), D = ring(i + 1, k);
        if (smooth) {
          this.vert(A.p, A.n); this.vert(B.p, B.n); this.vert(C.p, C.n);
          this.vert(A.p, A.n); this.vert(C.p, C.n); this.vert(D.p, D.n);
        } else {
          this.quad(A.p, B.p, C.p, D.p);
        }
      }
    }
    return this;
  }

  /** Double-sided flat quad (flags, laundry, cards). */
  card(a: V3, b: V3, c: V3, d: V3, pal = this.pal) {
    this.quad(a, b, c, d, pal);
    this.quad(a, d, c, b, pal);
    return this;
  }

  /**
   * Append another builder's triangles, built in local coordinates (identity
   * transform), bent onto the sphere around `frame`'s origin: local x/z become
   * arc lengths over the planet and local y stays height above the origin. On a
   * planet this small a straight 20 m jetty would otherwise lift a metre and a
   * half off the water at its end.
   */
  appendBent(src: GeoBuilder, frame: THREE.Matrix4) {
    const O = _bo.setFromMatrixPosition(frame);
    const rad = O.length();
    frame.extractBasis(_bx, _by, _bz);
    const q = _bq, axis = _ba, t = _bt, w = _bw, n = _bn;
    for (let i = 0; i < src.P.length; i += 3) {
      const x = src.P[i], y = src.P[i + 1], z = src.P[i + 2];
      t.copy(_bx).multiplyScalar(x).addScaledVector(_bz, z);
      const L = t.length();
      if (L > 1e-7) {
        axis.crossVectors(_by, t).divideScalar(L);
        q.setFromAxisAngle(axis, L / rad);
      } else q.identity();
      w.copy(O).addScaledVector(_by, y).applyQuaternion(q);
      n.copy(_bx).multiplyScalar(src.N[i]).addScaledVector(_by, src.N[i + 1]).addScaledVector(_bz, src.N[i + 2]).applyQuaternion(q);
      this.P.push(w.x, w.y, w.z);
      this.N.push(n.x, n.y, n.z);
    }
    for (let i = 0; i < src.C.length; i++) this.C.push(src.C[i]);
    for (let i = 0; i < src.O.length; i++) this.O.push(src.O[i]);
    return this;
  }

  /** Append another builder's triangles (already in world space). */
  append(o: GeoBuilder) {
    for (let i = 0; i < o.P.length; i++) this.P.push(o.P[i]);
    for (let i = 0; i < o.N.length; i++) this.N.push(o.N[i]);
    for (let i = 0; i < o.C.length; i++) this.C.push(o.C[i]);
    for (let i = 0; i < o.O.length; i++) this.O.push(o.O[i]);
    return this;
  }

  toGeometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.P, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.N, 3));
    g.setAttribute('aPal', new THREE.Float32BufferAttribute(this.C, 1));
    g.setAttribute('aObj', new THREE.Float32BufferAttribute(this.O, 1));
    g.computeBoundingSphere();
    g.computeBoundingBox();
    return g;
  }
}
