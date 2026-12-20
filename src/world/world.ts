import * as THREE from 'three';
import { GeoBuilder } from '../geo/builder';
import { inkMaterial, castShadow } from '../render/inkMaterial';
import { P } from '../render/palette';
import { R } from './planet';
import { buildRoad, RoadIndex, type Road } from './road';
import { buildTerrain, terrainAt, type TerrainChunk } from './terrain';
import { buildRoadGeometry, roadMaterial } from './roadMesh';
import { buildSea, buildLake, buildRiver } from './water';
import { buildBridges, buildTunnels } from './structures';
import { Ground, Obstacles } from './collision';
import { buildClouds } from './clouds';
import { planTown, buildTown } from './town';
import { planZones, buildScatter } from './scatter';

// Assembles the planet: terrain, road, water, structures, props, and the
// collision set. Rendering objects go into `group`; the simulation only
// needs `ground`, `obstacles`, `road` and `index`.

export interface World {
  group: THREE.Group;
  road: Road;
  index: RoadIndex;
  ground: Ground;
  obstacles: Obstacles;
  chunks: TerrainChunk[];
  heightAt: (d: THREE.Vector3) => number;
  /** per-frame culling and animation */
  update: (camera: THREE.PerspectiveCamera, dt: number) => void;
  /** hooks other modules can push per-frame updaters into */
  updaters: ((dt: number, camera: THREE.PerspectiveCamera) => void)[];
}

export interface BuildProgress {
  (stage: string, t: number): Promise<void> | void;
}

const BIOMES = [P.grass, P.grassLush, P.grassDry, P.soil, P.rock, P.scree, P.snow, P.sand];

export async function buildWorld(progress: BuildProgress = () => {}): Promise<World> {
  const group = new THREE.Group();
  group.name = 'world';
  await progress('Laying the road', 0.05);
  const road = buildRoad();
  const index = new RoadIndex(road);
  const townPlan = planTown(road);
  planZones(road);
  const heightAt = (d: THREE.Vector3) => terrainAt(road, index, d).h;

  await progress('Shaping the hills', 0.15);
  const terrainMat = inkMaterial({ terrain: true, biomes: BIOMES, salt: 0.5 });
  const chunks = buildTerrain(road, index, terrainMat);
  const ground = new Ground();
  for (const c of chunks) {
    group.add(castShadow(c.mesh));
    ground.add(c.mesh, 'terrain');
  }

  await progress('Painting the road', 0.45);
  const roadGeo = buildRoadGeometry(road);
  const roadMesh = new THREE.Mesh(roadGeo, roadMaterial());
  roadMesh.name = 'road';
  group.add(castShadow(roadMesh));
  const roadHit = new THREE.Mesh(buildRoadGeometry(road, false), new THREE.MeshBasicMaterial());
  roadHit.visible = false;
  ground.add(roadHit, 'road');

  await progress('Building bridges', 0.55);
  const sb = new GeoBuilder();
  const deck = new GeoBuilder();
  buildBridges(road, sb, deck, () => 'concrete');
  buildTunnels(road, sb);
  const structMesh = new THREE.Mesh(sb.toGeometry(), inkMaterial({ doubleSided: true, salt: 0.33 }));
  structMesh.name = 'structures';
  group.add(castShadow(structMesh));
  if (deck.vertexCount > 0) {
    const deckMesh = new THREE.Mesh(deck.toGeometry(), new THREE.MeshBasicMaterial());
    deckMesh.visible = false;
    ground.add(deckMesh, 'deck');
  }

  await progress('Filling the sea', 0.65);
  const sea = buildSea(heightAt);
  group.add(sea);
  group.add(buildLake(heightAt));
  group.add(buildRiver(heightAt));

  const clouds = buildClouds();
  group.add(clouds.group);

  const obstacles = new Obstacles();
  await progress('Raising the town', 0.75);
  buildTown({ road, heightAt, obstacles, ground, group, plan: townPlan });
  await progress('Planting the hills', 0.85);
  buildScatter({ road, index, heightAt, obstacles, group });
  const updaters: World['updaters'] = [];
  updaters.push((dt) => clouds.update(dt));

  // horizon + frustum culling for terrain chunks
  const camDir = new THREE.Vector3();
  const Ro = R - 6;
  const cull: { m: THREE.Mesh; c: THREE.Vector3; r: number; far: number }[] = [];
  group.traverse((o) => {
    if (o instanceof THREE.Mesh && (o.name === 'town' || o.name === 'props' || o.name === 'veg' || o.name === 'tea' || o.name === 'boats')) {
      o.geometry.computeBoundingSphere();
      const bs = o.geometry.boundingSphere!;
      cull.push({ m: o, c: bs.center, r: bs.radius, far: o.name === 'tea' ? 230 : o.name === 'veg' ? 300 : 380 });
    }
  });
  const update = (camera: THREE.PerspectiveCamera, dt: number) => {
    for (const c of cull) c.m.visible = camera.position.distanceTo(c.c) < c.far + c.r;
    const rc = camera.position.length();
    camDir.copy(camera.position).normalize();
    const thC = rc > Ro ? Math.acos(Ro / rc) : 0;
    for (const c of chunks) {
      const thP = c.maxR > Ro ? Math.acos(Ro / c.maxR) : 0;
      const ang = Math.acos(THREE.MathUtils.clamp(camDir.dot(c.center), -1, 1));
      c.mesh.visible = ang - c.ang < thC + thP + 0.02;
    }
    for (const u of updaters) u(dt, camera);
  };

  return { group, road, index, ground, obstacles, chunks, heightAt, update, updaters };
}
