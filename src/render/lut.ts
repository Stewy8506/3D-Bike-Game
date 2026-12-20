import * as THREE from 'three';
import type { RGB } from '../core/math';
import { clamp, lerp, smoothstep } from '../core/math';

// Colour grading through 3D LUTs, built in code. Three looks are blended by
// time of day in the composite pass: day, golden and night.

export const LUT_SIZE = 32;

function lum(c: RGB) {
  return 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2];
}
function saturate(c: RGB, s: number): RGB {
  const l = lum(c);
  return [l + (c[0] - l) * s, l + (c[1] - l) * s, l + (c[2] - l) * s];
}
function scurve(x: number, k: number) {
  return lerp(x, x * x * (3 - 2 * x), k);
}

export type Grade = (c: RGB) => RGB;

export const gradeDay: Grade = (c) => {
  let o: RGB = [scurve(c[0], 0.12), scurve(c[1], 0.12), scurve(c[2], 0.12)];
  o = saturate(o, 1.06);
  const l = lum(o);
  const sh = (1 - l) * (1 - l), hi = l * l;
  // plum in the shadows, cream in the highlights
  o = [o[0] + 0.018 * sh + 0.016 * hi, o[1] - 0.004 * sh + 0.01 * hi, o[2] + 0.024 * sh - 0.02 * hi];
  // lifted, never-black floor
  return [o[0] * 0.965 + 0.032, o[1] * 0.965 + 0.022, o[2] * 0.965 + 0.03];
};

export const gradeGolden: Grade = (c) => {
  let o: RGB = [c[0] * 1.06, c[1] * 0.985, c[2] * 0.88];
  o = [scurve(o[0], 0.16), scurve(o[1], 0.16), scurve(o[2], 0.16)];
  o = saturate(o, 1.1);
  const l = lum(o);
  const sh = (1 - l) * (1 - l);
  o = [o[0] + 0.03 * sh, o[1] - 0.005 * sh, o[2] + 0.055 * sh];
  return [o[0] * 0.96 + 0.035, o[1] * 0.96 + 0.02, o[2] * 0.96 + 0.035];
};

export const gradeNight: Grade = (c) => {
  const l = lum(c);
  const warm = clamp((c[0] - c[2]) * 2.5, 0, 1);
  const keep = smoothstep(0.5, 0.85, l) * warm; // lamps and windows stay warm
  let o: RGB = saturate(c, lerp(0.62, 1.05, keep));
  o = [lerp(o[0] * 0.8, o[0], keep), lerp(o[1] * 0.88, o[1], keep), lerp(o[2] * 1.12, o[2], keep)];
  o = [scurve(o[0], 0.1), scurve(o[1], 0.1), scurve(o[2], 0.1)];
  return [o[0] * 0.93 + 0.03, o[1] * 0.93 + 0.038, o[2] * 0.93 + 0.075];
};

export function makeLUT(grade: Grade, size = LUT_SIZE): THREE.Data3DTexture {
  const data = new Uint8Array(size * size * size * 4);
  let o = 0;
  for (let b = 0; b < size; b++)
    for (let g = 0; g < size; g++)
      for (let r = 0; r < size; r++) {
        const out = grade([r / (size - 1), g / (size - 1), b / (size - 1)]);
        data[o++] = clamp(out[0], 0, 1) * 255;
        data[o++] = clamp(out[1], 0, 1) * 255;
        data[o++] = clamp(out[2], 0, 1) * 255;
        data[o++] = 255;
      }
  const tex = new THREE.Data3DTexture(data, size, size, size);
  tex.format = THREE.RGBAFormat;
  tex.type = THREE.UnsignedByteType;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.wrapS = tex.wrapT = tex.wrapR = THREE.ClampToEdgeWrapping;
  tex.generateMipmaps = false;
  tex.unpackAlignment = 1;
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}
