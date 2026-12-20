import * as THREE from 'three';
import { Pipeline } from './render/pipeline';
import { Sky } from './render/sky';
import { G } from './render/globals';
import { applyLighting, type LightingState } from './render/lighting';
import { buildWorld, type World } from './world/world';
import { R, SEA } from './world/planet';
import { roadPoint, RF, SHOULDER, type Road } from './world/road';
import { makeBike, stepBike, placeBike, SIM_HZ, type BikeState, type BikeInput } from './sim/bike';
import { BikeModel } from './actors/bikeModel';
import { ChaseCam } from './camera/chaseCam';
import { Input } from './core/input';
import { clamp, damp, wrapAngle } from './core/math';
import { AudioEngine } from './audio/audio';

// The game: owns the fixed-step simulation, the camera, the renderer and the
// glue between them. Simulation state (BikeState + progress) is plain data;
// everything else reads from it.

export interface GameHooks {
  onProgress?: (stage: string, t: number) => void;
}

export class Game {
  pipeline: Pipeline;
  scene = new THREE.Scene();
  sky = new Sky();
  world!: World;
  bike!: BikeState;
  model = new BikeModel();
  cam: ChaseCam;
  input: Input;
  road!: Road;
  roadIdx = 0;
  hour = 6;
  hourOverride: number | null = null;
  lap = 0;
  light!: LightingState;
  paused = false;
  private acc = 0;
  private last = performance.now();
  private waterTimer = 0;
  private lean = 0;
  private visUp = new THREE.Vector3();
  private visFwd = new THREE.Vector3();
  private lastInput: BikeInput = { throttle: 0, brake: 0, steer: 0, roll: false };
  frameHooks: ((dt: number) => void)[] = [];
  autopilot = false;
  audio = new AudioEngine();
  lastThrottle = 0;
  /** Title screen orbit -> swoop to the chase camera -> normal play. */
  intro: { phase: 'title' | 'swoop' | 'done'; t: number } = { phase: 'title', t: 0 };
  private orbitPose = { pos: new THREE.Vector3(), quat: new THREE.Quaternion() };
  private swoopFrom = { pos: new THREE.Vector3(), quat: new THREE.Quaternion() };
  /** Debug camera override (overview shots); null = chase camera. */
  debugCam: { pos: THREE.Vector3; look: THREE.Vector3; up?: THREE.Vector3; fogScale?: number } | null = null;

  constructor(container: HTMLElement, private hooks: GameHooks = {}) {
    this.pipeline = new Pipeline(container);
    this.cam = new ChaseCam(innerWidth / innerHeight);
    this.input = new Input(this.pipeline.renderer.domElement);
    this.scene.add(this.sky.mesh);
    G.uPlanetR.value = R;
    addEventListener('resize', () => {
      this.cam.camera.aspect = innerWidth / innerHeight;
      this.cam.camera.updateProjectionMatrix();
    });
  }

  async init() {
    const yieldFrame = () => new Promise<void>((r) => setTimeout(r, 0));
    this.world = await buildWorld(async (stage, t) => {
      this.hooks.onProgress?.(stage, t);
      await yieldFrame();
    });
    this.road = this.world.road;
    this.scene.add(this.world.group);
    this.scene.add(this.model.root);
    const start = this.road.named.garage ?? 0;
    this.roadIdx = start;
    const p = roadPoint(this.road, start, 0, 0);
    this.bike = makeBike(p, this.road.fwd[start]);
    this.settle();
    this.hour = this.road.hour[start];
    this.cam.snap(this.bike);
    this.hooks.onProgress?.('Ready', 1);
  }

  /** Drop the bike onto the ground under it. */
  settle() {
    const up = this.bike.pos.clone().normalize();
    const h = this.world.ground.cast(this.bike.pos.clone().addScaledVector(up, 3), up.clone().negate(), 12);
    if (h.hit) this.bike.pos.copy(h.point);
  }

  teleport(at: string | number, speed = 0, u = 0) {
    const i = typeof at === 'number' ? at : this.road.named[at] ?? 0;
    const p = roadPoint(this.road, i, u, 0.3);
    placeBike(this.bike, p, this.road.fwd[i]);
    this.settle();
    this.bike.vel.copy(this.road.fwd[i]).multiplyScalar(speed);
    this.roadIdx = i;
    this.hour = this.road.hour[i];
    this.cam.snap(this.bike);
  }

  respawn() {
    const i = this.world.index.nearest(this.bike.pos, this.roadIdx).i;
    const back = this.bike.heading.dot(this.road.fwd[i]) < 0;
    const p = roadPoint(this.road, i, 0, 0.3);
    placeBike(this.bike, p, back ? this.road.fwd[i].clone().negate() : this.road.fwd[i]);
    this.settle();
    this.roadIdx = i;
    this.cam.snap(this.bike);
  }

  /** Road sample nearest the bike, tracked every simulation step. */
  simIdx = 0;
  private _c = new THREE.Vector3();
  private _d = new THREE.Vector3();

  /** Rails: the bike can't leave a bridge deck or a tunnel bore sideways. */
  private rails = (s: BikeState) => {
    const road = this.road;
    const near = this.world.index.nearest(s.pos, this.simIdx, 8);
    this.simIdx = near.i;
    const i = near.i;
    if (!(road.flags[i] & (RF.BRIDGE | RF.TUNNEL)) || near.dist > 12) return;
    const c = roadPoint(road, i, 0, 0, this._c);
    const left = road.left[i];
    const u = this._d.subVectors(s.pos, c).dot(left);
    const lim = road.halfW[i] + SHOULDER - 0.25 - 0.42;
    if (Math.abs(u) <= lim) return;
    const sg = Math.sign(u);
    s.pos.addScaledVector(left, -(u - sg * lim));
    const vl = s.vel.dot(left);
    if (vl * sg > 0) {
      s.vel.addScaledVector(left, -vl * 1.3);
      s.vel.multiplyScalar(0.97);
      s.wobble = Math.max(s.wobble, 0.3);
      const hl = s.heading.dot(left);
      if (hl * sg > 0) s.heading.addScaledVector(left, -hl).normalize();
    }
  };

  private _tu = new THREE.Vector3();
  /** Inside a tunnel bore: on a tunnel sample and within the tube. */
  private inTunnel = (s: BikeState) => {
    const i = this.simIdx;
    if (!(this.road.flags[i] & RF.TUNNEL)) return false;
    const c = roadPoint(this.road, i, 0, 0, this._tu);
    const u = Math.abs(this._d.subVectors(s.pos, c).dot(this.road.left[i]));
    return u < this.road.halfW[i] + SHOULDER + 0.6 && s.pos.length() - c.length() < 5;
  };
  private get stepCtx() {
    return (this._stepCtx ??= { ground: this.world.ground, obstacles: this.world.obstacles, seaLevelR: R + SEA, constrain: this.rails, inTunnel: this.inTunnel });
  }
  private _stepCtx: Parameters<typeof stepBike>[2] | undefined;

  /** Fixed-step simulation advance (also used by tests). */
  step(input: BikeInput) {
    stepBike(this.bike, input, this.stepCtx);
  }

  /** Max speed the bike can hold through curvature k (85% of its turn rate). */
  private static cornerSpeed(k: number) {
    const A = (2.25 * 0.85) / Math.max(Math.abs(k), 1e-4);
    const c = 0.075;
    return (-1 + Math.sqrt(1 + 4 * c * A)) / (2 * c);
  }

  autopilotInput(): BikeInput {
    const b = this.bike;
    const road = this.road;
    const n = road.n;
    const i = this.simIdx;
    const dirSign = b.heading.dot(road.fwd[i]) >= 0 ? 1 : -1;
    const v = Math.max(b.speed, 0);
    // speed plan: corners ahead within braking range, cruise at 22 m/s
    let target = 22;
    const range = Math.ceil(12 + (v * v) / (2 * 15 * 0.6));
    for (let k = 2; k < range; k += 2) {
      const j = (i + dirSign * k + n) % n;
      const vc = Game.cornerSpeed(road.curv[j]);
      const allowed = Math.sqrt(vc * vc + 2 * 15 * 0.6 * Math.max(0, k - 4));
      if (allowed < target) target = allowed;
    }
    // pure pursuit toward a point ahead on the centreline
    const look = Math.round(4 + v * 0.42);
    const ahead = roadPoint(road, i + dirSign * look, 0, 0);
    const up = b.pos.clone().normalize();
    const to = ahead.sub(b.pos);
    to.addScaledVector(up, -to.dot(up)).normalize();
    const left = up.clone().cross(b.heading);
    const ang = Math.atan2(to.dot(left), to.dot(b.heading));
    return {
      throttle: b.speed < target - 0.5 ? 1 : 0,
      brake: b.speed > target + 1.5 ? clamp((b.speed - target) / 4, 0.3, 1) : 0,
      steer: b.airborne ? 0 : clamp(ang * 2.6, -1, 1),
      roll: false,
    };
  }

  frame() {
    const now = performance.now();
    let dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    if (this.paused) dt = 0;
    const inp = this.input.read();
    if (this.intro.phase !== 'done') { inp.throttle = 0; inp.brake = 0; inp.steer = 0; inp.roll = false; inp.respawn = false; }
    let bi: BikeInput = { throttle: inp.throttle, brake: inp.brake, steer: inp.steer, roll: inp.roll };
    if (this.autopilot) bi = this.autopilotInput();
    this.lastInput = bi;
    this.lastThrottle = bi.throttle;
    this.audio.honk(this.input.down('KeyH') && this.intro.phase === 'done');
    if (inp.respawn) this.respawn();

    // fixed-step simulation
    this.acc += dt;
    const h = 1 / SIM_HZ;
    let steps = 0;
    while (this.acc >= h && steps < 24) {
      this.step(bi);
      this.acc -= h;
      steps++;
      if (this.bike.landing) {
        if (!this.bike.landing.clean) this.cam.kick(0.6 + this.bike.landing.impact * 0.05);
        else this.cam.kick(0.25);
        this.lastLanding = this.bike.landing;
        this.landingListeners.forEach((l) => l(this.bike.landing!));
      }
    }
    if (this.bike.inWater) {
      this.waterTimer += dt;
      this.pipeline.post.uniforms.uFade.value = clamp(this.waterTimer / 0.7, 0, 1);
      if (this.waterTimer > 0.9) {
        this.respawn();
        this.waterTimer = 0;
      }
    } else if (this.waterTimer > 0 || this.pipeline.post.uniforms.uFade.value > 0) {
      this.waterTimer = 0;
      this.pipeline.post.uniforms.uFade.value = Math.max(0, this.pipeline.post.uniforms.uFade.value - dt * 2.5);
    }

    // progress along the road and the time of day
    const near = this.world.index.nearest(this.bike.pos, this.roadIdx);
    const prev = this.roadIdx;
    this.roadIdx = near.i;
    if (prev > this.road.n * 0.9 && near.i < this.road.n * 0.1) this.lap++;
    const targetHour = this.road.hour[near.i];
    let dh = targetHour - this.hour;
    if (dh > 12) dh -= 24;
    if (dh < -12) dh += 24;
    if (Math.abs(dh) > 6) this.hour = targetHour;
    else this.hour += dh * Math.min(1, dt * 1.5);

    if (!this.paused) this.pipeline.adapt(dt);
    this.updateVisuals(dt);
    this.audio.update(this, dt);
    for (const f of this.frameHooks) f(dt);
    this.render(dt);
  }

  lastLanding: BikeState['landing'] = null;
  landingListeners: ((l: NonNullable<BikeState['landing']>) => void)[] = [];

  private updateVisuals(dt: number) {
    const b = this.bike;
    const radial = b.pos.clone().normalize();
    // chassis orientation: ground normal when grounded, flight path in the air
    const wantUp = b.contact ? b.normal.clone() : radial.clone();
    const wantFwd = b.heading.clone();
    if (b.airborne && b.vel.lengthSq() > 9) {
      // nose follows the arc: pitch the heading toward the velocity
      const v = b.vel.clone().normalize();
      const pitch = Math.asin(clamp(v.dot(radial), -0.9, 0.9));
      const left = radial.clone().cross(b.heading).normalize();
      wantFwd.applyAxisAngle(left, -pitch * 0.85);
      wantUp.copy(radial).applyAxisAngle(left, -pitch * 0.85);
    }
    if (this.visUp.lengthSq() === 0) {
      this.visUp.copy(wantUp);
      this.visFwd.copy(wantFwd);
    }
    this.visUp.lerp(wantUp, 1 - Math.exp(-dt * (b.contact ? 14 : 5))).normalize();
    this.visFwd.lerp(wantFwd, 1 - Math.exp(-dt * 18)).normalize();
    // lean from the turn rate
    const speed = Math.abs(b.speed);
    const turn = (2.25 / (1 + speed * 0.075)) * b.steer * Math.min(1, speed / 2.5);
    const targetLean = b.contact ? clamp(Math.atan((speed * turn) / 24), -0.75, 0.75) : this.lean * 0.98;
    this.lean = damp(this.lean, targetLean, 6, dt);
    const steerVis = b.steer * clamp(0.35 - speed * 0.009, 0.06, 0.35);
    this.model.update(b.pos, this.visFwd, this.visUp, this.lean, steerVis, b.speed, dt, b.airborne ? b.roll : 0);
    // headlight
    this.model.headlampWorld(G.uHeadPos.value);
    G.uHeadDir.value.copy(this.visFwd).addScaledVector(radial, -0.16).normalize();
    void wrapAngle;
  }

  private render(dt: number) {
    G.uTime.value += dt;
    G.uCloudOffset.value.x += dt * 0.0035;
    G.uCloudOffset.value.z += dt * 0.002;
    this.sky.mat.uniforms.uCloudDrift.value.copy(G.uCloudOffset.value).multiplyScalar(0.7);
    const ahead = roadPoint(this.road, this.roadIdx + Math.sign(this.bike.heading.dot(this.road.fwd[this.roadIdx]) || 1) * 16, 0, 0);
    const inTunnel = (this.road.flags[this.simIdx] & RF.TUNNEL) !== 0;
    this.cam.update(this.bike, dt, ahead, this.world.ground, this.bike.steer, inTunnel);
    const camera = this.cam.camera;
    if (this.intro.phase !== 'done') this.introCamera(camera, dt);
    let fogScale = 1;
    let focus = this.bike.pos;
    if (this.debugCam) {
      const d = this.debugCam;
      camera.position.copy(d.pos);
      camera.up.copy(d.up ?? d.pos.clone().normalize());
      camera.lookAt(d.look);
      camera.updateMatrixWorld();
      fogScale = d.fogScale ?? 1;
      focus = d.look;
    }
    this.world.update(camera, dt);
    const hour = this.hourOverride ?? this.hour;
    this.light = applyLighting(hour, focus, this.pipeline, this.sky, { fogScale });
    G.uHeadOn.value = this.light.atmos.headlight;
    this.sky.update(camera);
    this.pipeline.render(this.scene, camera);
  }

  /** Begins the swoop from the title orbit down into the saddle. Call from a user gesture. */
  beginRide() {
    if (this.intro.phase !== 'title') return;
    this.swoopFrom.pos.copy(this.orbitPose.pos);
    this.swoopFrom.quat.copy(this.orbitPose.quat);
    this.intro = { phase: 'swoop', t: 0 };
    this.audio.start();
  }

  private _m = new THREE.Matrix4();
  private introCamera(camera: THREE.PerspectiveCamera, dt: number) {
    const b = this.bike;
    const up = b.pos.clone().normalize();
    const fwd = b.heading.clone();
    const side = up.clone().cross(fwd).normalize();
    this.intro.t += dt;
    if (this.intro.phase === 'title') {
      // slow orbit round the garage and the square, a little above the roofs
      const a = 2.35 + this.intro.t * 0.09;
      const rad = 30 + Math.sin(this.intro.t * 0.15) * 4;
      const p = b.pos.clone()
        .addScaledVector(fwd, Math.cos(a) * rad).addScaledVector(side, Math.sin(a) * rad)
        .addScaledVector(up, 13 + Math.sin(this.intro.t * 0.2) * 2);
      this.orbitPose.pos.copy(p);
      camera.position.copy(p);
      camera.up.copy(up);
      camera.lookAt(b.pos.clone().addScaledVector(up, 4.5).addScaledVector(fwd, 6));
      this.orbitPose.quat.copy(camera.quaternion);
      camera.updateMatrixWorld();
      return;
    }
    // swoop: ease from the orbit pose into the chase camera the update just computed
    const dur = 3.6;
    const k = clamp(this.intro.t / dur, 0, 1);
    const e = k * k * k * (k * (k * 6 - 15) + 10);
    const chasePos = camera.position.clone();
    const chaseQuat = camera.quaternion.clone();
    // bow out through a lateral arc so it feels like a flight, not a lerp
    const arc = Math.sin(k * Math.PI) * 14;
    camera.position.lerpVectors(this.swoopFrom.pos, chasePos, e).addScaledVector(side, arc * (1 - e)).addScaledVector(up, Math.sin(k * Math.PI) * 5);
    camera.quaternion.slerpQuaternions(this.swoopFrom.quat, chaseQuat, e);
    camera.updateMatrixWorld();
    void this._m;
    if (k >= 1) this.intro = { phase: 'done', t: 0 };
  }

  start() {
    const loop = () => {
      this.frame();
      requestAnimationFrame(loop);
    };
    this.last = performance.now();
    requestAnimationFrame(loop);
  }
}
