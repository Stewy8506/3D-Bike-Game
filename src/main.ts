import './style.css';
import * as THREE from 'three';
import { Pipeline } from './render/pipeline';
import { Sky } from './render/sky';
import { G } from './render/globals';
import { makeNoiseVolume } from './render/noise';
import { makePaletteTexture } from './render/palette';
import { applyLighting } from './render/lighting';
import { buildTestScene, TEST_R } from './test/testScene';
import { Game } from './game';
import type { BikeInput } from './sim/bike';
import { drawMap } from './debug/map';
import { Hud } from './ui/hud';

const params = new URLSearchParams(location.search);

function initGlobals() {
  G.uNoise.value = makeNoiseVolume(64);
  G.uPalette.value = makePaletteTexture();
}

function startTest() {
  const app = document.getElementById('app')!;
  const pipeline = new Pipeline(app);
  const scene = new THREE.Scene();
  const sky = new Sky();
  scene.add(sky.mesh);
  G.uPlanetR.value = TEST_R;
  const t = buildTestScene(scene);

  const camera = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.3, 2000);
  let yaw = Number(params.get('yaw') ?? 0.6), pitch = Number(params.get('pitch') ?? 0.32), dist = Number(params.get('dist') ?? 26);
  let hour = Number(params.get('h') ?? 9);
  const target = t.at(Number(params.get('tx') ?? 0), Number(params.get('tz') ?? 0), 2);

  let dragging = false, lx = 0, ly = 0;
  addEventListener('pointerdown', (e) => { dragging = true; lx = e.clientX; ly = e.clientY; });
  addEventListener('pointerup', () => (dragging = false));
  addEventListener('pointermove', (e) => {
    if (!dragging) return;
    yaw -= (e.clientX - lx) * 0.005;
    pitch = Math.max(-0.2, Math.min(1.4, pitch + (e.clientY - ly) * 0.005));
    lx = e.clientX; ly = e.clientY;
  });
  addEventListener('wheel', (e) => (dist = Math.max(4, Math.min(400, dist * Math.exp(e.deltaY * 0.001)))));
  addEventListener('keydown', (e) => {
    if (e.key === '[') hour -= 0.5;
    if (e.key === ']') hour += 0.5;
    if (e.key >= '0' && e.key <= '5') pipeline.post.uniforms.uDebug.value = Number(e.key);
    if (e.key === 'p') pipeline.shadowsEnabled = !pipeline.shadowsEnabled;
  });

  const up = t.up, east = t.east, north = t.north;
  const clock = new THREE.Clock();
  const frame = () => {
    const dt = Math.min(clock.getDelta(), 0.05);
    G.uTime.value += dt;
    G.uCloudOffset.value.x += dt * 0.004;
    G.uCloudOffset.value.z += dt * 0.0025;
    sky.mat.uniforms.uCloudDrift.value.copy(G.uCloudOffset.value).multiplyScalar(0.6);

    const dir = east.clone().multiplyScalar(Math.sin(yaw) * Math.cos(pitch))
      .addScaledVector(north, Math.cos(yaw) * Math.cos(pitch))
      .addScaledVector(up, Math.sin(pitch));
    camera.position.copy(target).addScaledVector(dir, dist);
    camera.up.copy(target).normalize();
    camera.lookAt(target);
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    sky.update(camera);
    applyLighting(hour, target, pipeline, sky);
    pipeline.render(scene, camera);
    requestAnimationFrame(frame);
  };
  (window as any).__test = { pipeline, camera, setHour: (h: number) => (hour = h), G };
  frame();
}

async function startGame() {
  const app = document.getElementById('app')!;
  const ui = document.getElementById('ui')!;
  const loader = document.createElement('div');
  loader.className = 'loader';
  loader.innerHTML = '<div class="loader-title">Long Ride</div><div class="loader-bar"><i></i></div><div class="loader-stage">Rolling out the road</div>';
  ui.appendChild(loader);
  const bar = loader.querySelector('i') as HTMLElement;
  const stageEl = loader.querySelector('.loader-stage') as HTMLElement;
  const game = new Game(app, {
    onProgress: (stage, t) => {
      if (params.has('prof')) console.info(`[long-ride] ${stage} ${Math.round(t * 100)}% @ ${Math.round(performance.now())}`);
      bar.style.width = `${Math.round(t * 100)}%`;
      stageEl.textContent = stage;
    },
  });
  const t0 = performance.now();
  await game.init();
  console.info(`[long-ride] world built in ${Math.round(performance.now() - t0)} ms`);
  loader.classList.add('done');
  setTimeout(() => loader.remove(), 900);

  if (params.has('h')) game.hourOverride = Number(params.get('h'));
  if (params.has('at')) {
    const at = params.get('at')!;
    game.teleport(/^\d+$/.test(at) ? Number(at) : at, Number(params.get('v') ?? 0));
  }
  if (params.has('auto')) game.autopilot = true;
  addEventListener('keydown', (e) => {
    if (e.key === '[') game.hourOverride = (game.hourOverride ?? game.hour) - 0.5;
    if (e.key === ']') game.hourOverride = (game.hourOverride ?? game.hour) + 0.5;
    if (e.key === '\\') game.hourOverride = null;
    if (e.key >= '0' && e.key <= '5' && e.altKey) game.pipeline.post.uniforms.uDebug.value = Number(e.key);
    if (e.key === 'o') game.autopilot = !game.autopilot;
  });

  // Test hooks: rAF only runs while the pane is visible, so tests can drive
  // the fixed-step simulation and render on demand.
  const idle: BikeInput = { throttle: 0, brake: 0, steer: 0, roll: false };
  (window as any).__game = {
    game,
    G,
    state: () => {
      const b = game.bike;
      return {
        pos: b.pos.toArray().map((v) => +v.toFixed(2)),
        r: +b.pos.length().toFixed(2),
        speed: +b.speed.toFixed(2),
        contact: b.contact,
        airborne: b.airborne,
        gap: +b.gap.toFixed(3),
        air: +b.airTime.toFixed(2),
        surface: b.surface,
        roadIdx: game.roadIdx,
        hour: +game.hour.toFixed(2),
        lap: game.lap,
      };
    },
    step: (n = 1, input: Partial<BikeInput> = {}) => {
      const inp = { ...idle, ...input };
      const log: any[] = [];
      for (let k = 0; k < n; k++) {
        game.step(inp);
        if (game.bike.landing) log.push({ k, ...game.bike.landing });
      }
      return log;
    },
    drive: (seconds: number, input: Partial<BikeInput> | 'auto' = 'auto') => {
      const n = Math.round(seconds * 120);
      const events: any[] = [];
      let maxAir = 0, airStart = -1, maxSpeed = 0;
      for (let k = 0; k < n; k++) {
        const inp = input === 'auto' ? (game as any).autopilotInput() : { ...idle, ...input };
        game.step(inp);
        const near = game.world.index.nearest(game.bike.pos, game.roadIdx);
        game.roadIdx = near.i;
        maxSpeed = Math.max(maxSpeed, game.bike.speed);
        if (game.bike.airborne && airStart < 0) airStart = k;
        if (!game.bike.airborne && airStart >= 0) {
          maxAir = Math.max(maxAir, (k - airStart) / 120);
          airStart = -1;
        }
        if (game.bike.landing) events.push({ k, idx: game.roadIdx, ...game.bike.landing });
      }
      return { events, maxAir, maxSpeed: +maxSpeed.toFixed(2), state: (window as any).__game.state() };
    },
    render: () => game.frame(),
    map: (o?: any) => drawMap(game.world, o),
    /** Orbit-style overview: look at lat/lon (deg) from a distance. */
    view: (lat: number, lon: number, dist = 300, pitch = 0.9, yaw = 0, fog = 0.08) => {
      if (lat === undefined) { game.debugCam = null; return; }
      const d2r = Math.PI / 180;
      const dir = new THREE.Vector3(Math.cos(lat * d2r) * Math.sin(lon * d2r), Math.sin(lat * d2r), Math.cos(lat * d2r) * Math.cos(lon * d2r));
      const look = dir.clone().multiplyScalar(120 + game.world.heightAt(dir));
      const north = new THREE.Vector3(0, 1, 0).addScaledVector(dir, -dir.y).normalize();
      const east = new THREE.Vector3().crossVectors(north, dir).normalize();
      const off = north.clone().multiplyScalar(-Math.cos(yaw) * Math.cos(pitch)).addScaledVector(east, Math.sin(yaw) * Math.cos(pitch)).addScaledVector(dir, Math.sin(pitch));
      game.debugCam = { pos: look.clone().addScaledVector(off, dist), look, up: dir.clone(), fogScale: fog };
      game.frame();
    },
    teleport: (at: string | number, v = 0, u = 0) => game.teleport(at, v, u),
  };
  const hud = new Hud(ui, game, () => game.beginRide(), () => game.audio.toggleMute());
  game.frameHooks.push((dt) => hud.update(dt));
  game.landingListeners.push((l) => game.audio.landing(l));
  if (params.has('skip') || params.has('at') || params.has('auto')) {
    game.intro = { phase: 'done', t: 0 };
    document.querySelector('.title-screen')?.remove();
    document.querySelector('.hud')?.classList.remove('hidden');
  }
  game.start();
}

initGlobals();
if (params.has('test')) startTest();
else startGame();
