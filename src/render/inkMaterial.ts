import * as THREE from 'three';
import { G } from './globals';
import { INK_VERT, INK_FRAG, DEPTH_VERT, DEPTH_FRAG } from './shaders';

export interface InkOptions {
  /** vertex sway for foliage; amplitude per metre of height squared */
  sway?: number;
  /** terrain variant: picks a biome per fragment from 8 weights */
  terrain?: boolean;
  /** draw both faces and flip the normal on back faces */
  doubleSided?: boolean;
  /** salt mixed into the object id so separate meshes get separate ink ids */
  salt?: number;
  /** palette indices for the 8 terrain biomes */
  biomes?: number[];
}

let saltCounter = 0;

/** The one material family the world is painted with. */
export function inkMaterial(opts: InkOptions = {}): THREE.ShaderMaterial {
  const defines: Record<string, string> = {};
  if (opts.sway) defines.SWAY = '';
  if (opts.terrain) defines.TERRAIN = '';
  if (opts.doubleSided) defines.DOUBLE_SIDED = '';
  const uniforms: Record<string, THREE.IUniform> = {
    ...G,
    uSway: { value: opts.sway ?? 0 },
    uObjSalt: { value: opts.salt ?? (saltCounter++ * 0.2137) % 1 },
  };
  if (opts.terrain) uniforms.uBiomePal = { value: opts.biomes ?? [0, 0, 0, 0, 0, 0, 0, 0] };
  const m = new THREE.ShaderMaterial({
    name: 'ink',
    glslVersion: THREE.GLSL3,
    vertexShader: INK_VERT,
    fragmentShader: INK_FRAG,
    uniforms,
    defines,
    side: opts.doubleSided ? THREE.DoubleSide : THREE.FrontSide,
  });
  return m;
}

/** Depth-only material used as scene.overrideMaterial for the shadow pass. */
export function depthMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    name: 'shadow-depth',
    glslVersion: THREE.GLSL3,
    vertexShader: DEPTH_VERT,
    fragmentShader: DEPTH_FRAG,
    side: THREE.DoubleSide,
    colorWrite: false,
  });
}

export const SHADOW_LAYER = 1;

/** Marks an object (and its descendants) as a sun-shadow caster. */
export function castShadow<T extends THREE.Object3D>(o: T): T {
  o.traverse((c) => c.layers.enable(SHADOW_LAYER));
  return o;
}
