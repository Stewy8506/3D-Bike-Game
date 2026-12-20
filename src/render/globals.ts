import * as THREE from 'three';

// Uniforms shared by reference across every material. Update the values once
// per frame and every shader sees them.
export const G = {
  uTime: { value: 0 },
  uPlanetR: { value: 120 },

  // main light: the sun by day, the moon by night (direction TO the light)
  uSunDir: { value: new THREE.Vector3(0.3, 0.8, 0.5).normalize() },
  uSunTint: { value: new THREE.Vector3(1, 1, 1) },
  uShadeTint: { value: new THREE.Vector3(1, 1, 1) },
  uSkyTint: { value: new THREE.Vector3(1, 1, 1) },
  uSunVis: { value: 1 },
  uHighlight: { value: 1.08 },
  uNight: { value: 0 },

  uNoise: { value: null as THREE.Data3DTexture | null },
  uPalette: { value: null as THREE.DataTexture | null },

  // sun shadow map
  uShadowMap: { value: null as THREE.DepthTexture | null },
  uShadowMatrix: { value: new THREE.Matrix4() },
  uShadowTexel: { value: 1 / 2048 },
  uShadowOn: { value: 1 },
  uShadowBias: { value: 0.0004 },
  uShadowCenter: { value: new THREE.Vector3() },
  uShadowRange: { value: 60 },

  // drifting cloud shadows
  uCloudOffset: { value: new THREE.Vector3() },
  uCloudCover: { value: 0.56 },
  uCloudShadow: { value: 0.55 },
  uCloudScale: { value: 1.1 },

  // headlight
  uHeadPos: { value: new THREE.Vector3() },
  uHeadDir: { value: new THREE.Vector3(1, 0, 0) },
  uHeadOn: { value: 0 },
  uHeadColor: { value: new THREE.Vector3(1.0, 0.86, 0.6) },

  // wind for swaying vegetation
  uWind: { value: new THREE.Vector3(1, 0, 0.3) },
};

export type GlobalUniforms = typeof G;
