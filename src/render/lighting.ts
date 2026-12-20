import * as THREE from 'three';
import { G } from './globals';
import { atmosAt, localDir, type Atmos } from './atmos';
import type { Pipeline } from './pipeline';
import type { Sky } from './sky';

// Turns an hour and a focus point on the planet into every lighting uniform:
// sun/moon direction in the local sky, tints, sky colours, fog, ink, grade,
// shadow camera.

const SPIN = new THREE.Vector3(0, 1, 0);

export function localFrame(p: THREE.Vector3) {
  const up = p.clone().normalize();
  const east = new THREE.Vector3().crossVectors(SPIN, up);
  if (east.lengthSq() < 1e-6) east.set(1, 0, 0);
  east.normalize();
  const north = new THREE.Vector3().crossVectors(up, east).normalize();
  return { up, east, north };
}

export interface LightingState {
  atmos: Atmos;
  light: THREE.Vector3;
  sun: THREE.Vector3;
  moon: THREE.Vector3;
}

export function applyLighting(
  hour: number,
  focus: THREE.Vector3,
  pipeline: Pipeline,
  sky: Sky,
  opts: { fogScale?: number; cloudAmt?: number } = {},
): LightingState {
  const a = atmosAt(hour);
  const { up, east, north } = localFrame(focus);
  const v = (o: { x: number; y: number; z: number }) => new THREE.Vector3(o.x, o.y, o.z).normalize();
  const light = v(localDir(a.lightEl, a.lightAz, up, north, east));
  const sun = v(localDir(a.sunEl, a.sunAz, up, north, east));
  const moon = v(localDir(48, 215, up, north, east));

  G.uSunDir.value.copy(light);
  G.uSunTint.value.set(...a.sunTint);
  G.uShadeTint.value.set(...a.shadeTint);
  G.uSunVis.value = a.sunVis;
  G.uHighlight.value = a.highlight;
  G.uNight.value = a.night;
  G.uCloudCover.value = a.cloudCover;

  const su = sky.mat.uniforms;
  su.uZenith.value.set(...a.zenith);
  su.uHorizon.value.set(...a.horizon);
  su.uLower.value.set(...a.lower);
  su.uSunSky.value.copy(sun);
  su.uMoonSky.value.copy(moon);
  su.uSunDisc.value.set(...a.sunDisc);
  su.uSunGlow.value.set(...a.sunGlow);
  su.uGlowAmt.value = a.glowAmt;
  su.uStars.value = a.stars;
  su.uNightSky.value = Math.max(a.night, a.stars);
  su.uCloudLit.value.set(...a.cloudLit);
  su.uCloudShade.value.set(...a.cloudShade);
  su.uCloudLine.value.set(...a.cloudLine);
  su.uCloudCover2.value = a.cloudCover + 0.02;
  // the sky's own cloud shell is off: clouds are 3D (world/clouds.ts)
  su.uCloudAmt.value = opts.cloudAmt ?? 0;

  pipeline.applyAtmos(a, opts.fogScale ?? 1);
  pipeline.updateShadow(focus, light, up);
  return { atmos: a, light, sun, moon };
}
