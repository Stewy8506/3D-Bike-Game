import * as THREE from 'three';
import { rng } from '../core/math';

// A tiling 3D noise volume used by every shader: painterly breakup, cloud
// shadows, sky clouds, water. Sampled in world space, so no UVs are needed.
//   R  medium fbm (patches of paint, terminator breakup)
//   G  fine fbm (grain, water ripples)
//   B  cellular (blotches, foliage clumps)
//   A  coarse fbm (clouds)

function periodicValueNoise(size: number, period: number, seed: number) {
  const r = rng(seed);
  const lat = new Float32Array(period * period * period);
  for (let i = 0; i < lat.length; i++) lat[i] = r.next();
  const out = new Float32Array(size * size * size);
  const s = period / size;
  let o = 0;
  for (let z = 0; z < size; z++) {
    const fz = z * s, iz = Math.floor(fz), tz = fz - iz, uz = tz * tz * (3 - 2 * tz);
    const z0 = (iz % period) * period * period, z1 = ((iz + 1) % period) * period * period;
    for (let y = 0; y < size; y++) {
      const fy = y * s, iy = Math.floor(fy), ty = fy - iy, uy = ty * ty * (3 - 2 * ty);
      const y0 = (iy % period) * period, y1 = ((iy + 1) % period) * period;
      for (let x = 0; x < size; x++) {
        const fx = x * s, ix = Math.floor(fx), tx = fx - ix, ux = tx * tx * (3 - 2 * tx);
        const x0 = ix % period, x1 = (ix + 1) % period;
        const a = lat[z0 + y0 + x0] + (lat[z0 + y0 + x1] - lat[z0 + y0 + x0]) * ux;
        const b = lat[z0 + y1 + x0] + (lat[z0 + y1 + x1] - lat[z0 + y1 + x0]) * ux;
        const c = lat[z1 + y0 + x0] + (lat[z1 + y0 + x1] - lat[z1 + y0 + x0]) * ux;
        const d = lat[z1 + y1 + x0] + (lat[z1 + y1 + x1] - lat[z1 + y1 + x0]) * ux;
        const e = a + (b - a) * uy;
        const f = c + (d - c) * uy;
        out[o++] = e + (f - e) * uz;
      }
    }
  }
  return out;
}

function periodicWorley(size: number, cells: number, seed: number) {
  const r = rng(seed);
  const pts = new Float32Array(cells * cells * cells * 3);
  for (let i = 0; i < pts.length; i++) pts[i] = r.next();
  const out = new Float32Array(size * size * size);
  const cs = size / cells;
  let o = 0;
  for (let z = 0; z < size; z++)
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++) {
        const px = x / cs, py = y / cs, pz = z / cs;
        const cx = Math.floor(px), cy = Math.floor(py), cz = Math.floor(pz);
        let best = 9;
        for (let dz = -1; dz <= 1; dz++)
          for (let dy = -1; dy <= 1; dy++)
            for (let dx = -1; dx <= 1; dx++) {
              const gx = cx + dx, gy = cy + dy, gz = cz + dz;
              const wx = ((gx % cells) + cells) % cells;
              const wy = ((gy % cells) + cells) % cells;
              const wz = ((gz % cells) + cells) % cells;
              const k = ((wz * cells + wy) * cells + wx) * 3;
              const qx = gx + pts[k] - px, qy = gy + pts[k + 1] - py, qz = gz + pts[k + 2] - pz;
              const d = qx * qx + qy * qy + qz * qz;
              if (d < best) best = d;
            }
        out[o++] = Math.min(1, Math.sqrt(best));
      }
  return out;
}

function fbm(size: number, periods: number[], seed: number) {
  const acc = new Float32Array(size * size * size);
  let amp = 1, total = 0;
  periods.forEach((p, i) => {
    const n = periodicValueNoise(size, p, seed + i * 101);
    for (let j = 0; j < acc.length; j++) acc[j] += n[j] * amp;
    total += amp;
    amp *= 0.5;
  });
  // normalise to use the full 0..1 range (keeps posterised thresholds stable)
  let lo = Infinity, hi = -Infinity;
  for (let j = 0; j < acc.length; j++) {
    acc[j] /= total;
    if (acc[j] < lo) lo = acc[j];
    if (acc[j] > hi) hi = acc[j];
  }
  const k = 1 / (hi - lo);
  for (let j = 0; j < acc.length; j++) acc[j] = (acc[j] - lo) * k;
  return acc;
}

export function makeNoiseVolume(size = 64): THREE.Data3DTexture {
  const r = fbm(size, [4, 8, 16], 11);
  const g = fbm(size, [8, 16, 32], 23);
  const b = periodicWorley(size, 8, 37);
  const a = fbm(size, [2, 4, 8, 16], 51);
  const data = new Uint8Array(size * size * size * 4);
  for (let i = 0, o = 0; i < r.length; i++, o += 4) {
    data[o] = r[i] * 255;
    data[o + 1] = g[i] * 255;
    data[o + 2] = b[i] * 255;
    data[o + 3] = a[i] * 255;
  }
  const tex = new THREE.Data3DTexture(data, size, size, size);
  tex.format = THREE.RGBAFormat;
  tex.type = THREE.UnsignedByteType;
  tex.wrapS = tex.wrapT = tex.wrapR = THREE.RepeatWrapping;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.unpackAlignment = 1;
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Static screen-space grain (RGBA white noise), for line wobble and paper. */
export function makeGrainTexture(size = 256): THREE.DataTexture {
  const r = rng(99);
  const data = new Uint8Array(size * size * 4);
  // two octaves: blocky 2px noise (line breaks) + per-pixel grain
  const coarse = new Float32Array((size / 4) * (size / 4));
  for (let i = 0; i < coarse.length; i++) coarse[i] = r.next();
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const o = (y * size + x) * 4;
      // bilinear coarse noise for smooth wobble
      const fx = x / 4, fy = y / 4;
      const ix = Math.floor(fx), iy = Math.floor(fy), tx = fx - ix, ty = fy - iy;
      const W = size / 4;
      const c = (xx: number, yy: number) => coarse[((yy + W) % W) * W + ((xx + W) % W)];
      const v = (c(ix, iy) * (1 - tx) + c(ix + 1, iy) * tx) * (1 - ty) + (c(ix, iy + 1) * (1 - tx) + c(ix + 1, iy + 1) * tx) * ty;
      data[o] = v * 255;
      data[o + 1] = r.next() * 255;
      data[o + 2] = r.next() * 255;
      data[o + 3] = 255;
    }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}
