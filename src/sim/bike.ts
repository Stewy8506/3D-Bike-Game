import * as THREE from 'three';
import { clamp, wrapAngle, TAU } from '../core/math';
import type { Ground, GroundHit, Obstacles, Surface } from '../world/collision';

// Bike simulation. Plain state, fixed 120 Hz step, no references to meshes,
// cameras or input devices, so it can be serialised and synced later.

export const SIM_HZ = 120;
export const G = 24;

export const BIKE = {
  accel: 8.6,
  vmax: 32,
  brake: 15,
  rollDrag: 0.15,
  aero: 0.0008,
  steer: 2.25,
  steerFalloff: 0.075,
  grip: 20,
  snap: 0.28,
  spinRate: 4.3,
  rollRate: 6.8,
  cleanRoll: 0.8,
  hardImpact: 13,
  cleanBoost: 3,
  sloppyScale: 0.7,
  radius: 0.55,
};

export interface BikeInput {
  throttle: number; // 0..1
  brake: number; // 0..1
  steer: number; // -1..1 (+ = left)
  roll: boolean;
}

export interface LandingEvent {
  clean: boolean;
  air: number;
  dist: number;
  spins: number;
  rolls: number;
  impact: number;
  t: number;
}

export interface BikeState {
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  heading: THREE.Vector3;
  normal: THREE.Vector3;
  contact: boolean;
  airborne: boolean;
  gap: number;
  airTime: number;
  airStart: THREE.Vector3;
  roll: number;
  spin: number;
  steer: number;
  speed: number;
  throttle: number;
  surface: Surface;
  wobble: number;
  inWater: boolean;
  landing: LandingEvent | null;
  odometer: number;
  time: number;
}

export function makeBike(pos: THREE.Vector3, heading: THREE.Vector3): BikeState {
  return {
    pos: pos.clone(),
    vel: new THREE.Vector3(),
    heading: heading.clone().normalize(),
    normal: pos.clone().normalize(),
    contact: true,
    airborne: false,
    gap: 0,
    airTime: 0,
    airStart: pos.clone(),
    roll: 0,
    spin: 0,
    steer: 0,
    speed: 0,
    throttle: 0,
    surface: 'road',
    wobble: 0,
    inWater: false,
    landing: null,
    odometer: 0,
    time: 0,
  };
}

const _up = new THREE.Vector3();
const _left = new THREE.Vector3();
const _tmp = new THREE.Vector3();
const _prev = new THREE.Vector3();
const _origin = new THREE.Vector3();
const _down = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _hit: GroundHit = { hit: false, point: new THREE.Vector3(), normal: new THREE.Vector3(), dist: 0, surface: 'terrain' };

function offroadDrag(s: Surface, v: number) {
  switch (s) {
    case 'road':
    case 'deck':
      return 0;
    case 'shoulder':
      return 0.6;
    case 'ramp':
    case 'dirt':
      return 0.5 + 0.01 * v;
    default:
      return 1.6 + 0.045 * v;
  }
}

export interface StepContext {
  ground: Ground;
  obstacles?: Obstacles;
  seaLevelR: number;
  /** extra constraints from the world (bridge rails); may move pos/vel */
  constrain?: (s: BikeState) => void;
  /** true while the bike is inside a tunnel: the ground ray sees only the road */
  inTunnel?: (s: BikeState) => boolean;
}

/** Advances the bike by one fixed step. */
export function stepBike(s: BikeState, input: BikeInput, ctx: StepContext, dt = 1 / SIM_HZ) {
  s.time += dt;
  s.landing = null;
  _up.copy(s.pos).normalize();
  _prev.copy(s.pos);
  s.steer += (input.steer - s.steer) * Math.min(1, dt * 7);
  s.throttle += (input.throttle - s.throttle) * Math.min(1, dt * 6);

  // gravity always points at the centre of the planet
  s.vel.addScaledVector(_up, -G * dt);

  if (s.contact) {
    const n = s.normal;
    // keep heading tangent to the ground
    s.heading.addScaledVector(n, -s.heading.dot(n)).normalize();
    _left.crossVectors(n, s.heading).normalize();
    let fwd = s.vel.dot(s.heading);
    const side = s.vel.dot(_left);
    const vert = s.vel.dot(n);
    // engine, tapering toward top speed
    const vpos = Math.max(fwd, 0);
    const engine = BIKE.accel * Math.sqrt(Math.max(0, 1 - vpos / BIKE.vmax)) * s.throttle;
    fwd += engine * dt;
    // brakes (no reversing; a slow crawl back when stopped)
    if (input.brake > 0) {
      if (fwd > 0.3) fwd = Math.max(0, fwd - BIKE.brake * input.brake * dt);
      else fwd = Math.max(-2.5, fwd - 3 * input.brake * dt);
    }
    // parking friction: a bike at rest with no gas stays put on a slope
    if (s.throttle < 0.05 && input.brake === 0 && Math.abs(fwd) < 1.2) fwd -= Math.sign(fwd) * Math.min(Math.abs(fwd), 7 * dt);
    // drag
    const drag = BIKE.rollDrag + BIKE.aero * fwd * fwd + offroadDrag(s.surface, Math.abs(fwd));
    fwd -= Math.sign(fwd) * Math.min(Math.abs(fwd), drag * dt);
    // steering: rotate heading about the ground normal, slower at speed
    const speed = Math.abs(fwd);
    let rate = (BIKE.steer / (1 + speed * BIKE.steerFalloff)) * s.steer;
    rate *= Math.min(1, speed / 2.5) * Math.sign(fwd || 1);
    _q.setFromAxisAngle(n, rate * dt);
    s.heading.applyQuaternion(_q).normalize();
    _left.crossVectors(n, s.heading).normalize();
    // grip: kill most of the sideways slide
    const grip = s.surface === 'terrain' ? BIKE.grip * 0.4 : BIKE.grip;
    const sideKeep = Math.exp(-grip * dt);
    s.vel.copy(s.heading).multiplyScalar(fwd).addScaledVector(_left, side * sideKeep).addScaledVector(n, vert);
  } else {
    // in the air: only gravity. A/D spin the heading about local up, Space rolls
    _q.setFromAxisAngle(_up, input.steer * BIKE.spinRate * dt);
    s.heading.applyQuaternion(_q);
    s.heading.addScaledVector(_up, -s.heading.dot(_up)).normalize();
    s.spin += input.steer * BIKE.spinRate * dt;
    if (input.roll) s.roll += BIKE.rollRate * dt;
    else {
      // ease toward the nearest whole roll if the rider lets go
      const target = Math.round(s.roll / TAU) * TAU;
      s.roll += (target - s.roll) * Math.min(1, dt * 1.5);
    }
    s.airTime += dt;
  }

  s.pos.addScaledVector(s.vel, dt);

  // obstacles (houses, trees, poles): slide around them
  if (ctx.obstacles) {
    const push = ctx.obstacles.resolve(s.pos, BIKE.radius);
    if (push) {
      const into = s.vel.dot(push);
      if (into < 0) s.vel.addScaledVector(push, -into * 1.1);
      s.vel.multiplyScalar(0.985);
    }
  }

  ctx.constrain?.(s);

  // ground
  _up.copy(s.pos).normalize();
  _origin.copy(s.pos).addScaledVector(_up, 1.6);
  _down.copy(_up).negate();
  const hit = ctx.ground.cast(_origin, _down, 8, _hit, ctx.inTunnel?.(s) ? 'terrain' : undefined);
  if (!hit.hit) {
    s.contact = false;
    s.airborne = true;
    s.gap = 99;
    return s;
  }
  const gap = s.pos.distanceTo(hit.point) * Math.sign(_tmp.subVectors(s.pos, hit.point).dot(_up) || 1);
  s.gap = gap;
  // too steep to stand on: a wall face. Slide along it, don't climb it.
  if (hit.normal.dot(_up) < 0.42 && gap < 0.3) {
    _tmp.copy(hit.normal).addScaledVector(_up, -hit.normal.dot(_up));
    if (_tmp.lengthSq() > 1e-6) {
      _tmp.normalize();
      const into = s.vel.dot(_tmp);
      if (into < 0) s.vel.addScaledVector(_tmp, -into * 1.2);
      s.pos.copy(_prev).addScaledVector(_tmp, 0.02);
      s.wobble = Math.max(s.wobble, 0.25);
    }
    return s;
  }
  // a wall: the ground jumped up a lot in one step
  if (gap < -0.9) {
    s.pos.copy(_prev);
    const vn = s.vel.dot(s.heading);
    s.vel.addScaledVector(s.heading, -vn * 1.3);
    s.vel.multiplyScalar(0.5);
    return s;
  }
  const wasAir = s.airborne;
  if (gap <= 0.02) {
    // touching or penetrating: rest on the surface
    s.pos.copy(hit.point);
    const n = hit.normal;
    const vn = s.vel.dot(n);
    if (wasAir) land(s, n, -vn);
    if (vn < 0) s.vel.addScaledVector(n, -vn);
    s.normal.lerp(n, 0.5).normalize();
    s.contact = true;
    s.airborne = false;
    s.surface = hit.surface;
  } else if (gap < BIKE.snap && !s.airborne) {
    // close above the ground: still in contact for control, no takeoff yet
    s.contact = true;
    s.normal.lerp(hit.normal, 0.3).normalize();
    s.surface = hit.surface;
  } else {
    if (!s.airborne) {
      s.airborne = true;
      s.airTime = 0;
      s.roll = 0;
      s.spin = 0;
      s.airStart.copy(s.pos);
    }
    s.contact = false;
  }

  // water: below sea level and not on a structure
  s.inWater = s.pos.length() < ctx.seaLevelR - 0.5;

  const sp = s.vel.dot(s.heading);
  s.speed = sp;
  s.odometer += Math.abs(sp) * dt;
  s.wobble = Math.max(0, s.wobble - dt * 1.6);
  return s;
}

function land(s: BikeState, n: THREE.Vector3, impact: number) {
  const air = s.airTime;
  const dist = s.airStart.distanceTo(s.pos);
  // project velocity onto the surface, judge the landing
  const vn0 = s.vel.dot(n); // read before the velocity is rebuilt below
  const vt = _tmp.copy(s.vel).addScaledVector(n, -vn0);
  const speed = vt.length();
  const rollErr = Math.abs(wrapAngle(s.roll));
  s.heading.addScaledVector(n, -s.heading.dot(n)).normalize();
  const align = speed > 1 ? vt.clone().normalize().dot(s.heading) : 1;
  const clean = rollErr < BIKE.cleanRoll && impact < BIKE.hardImpact && align > 0.7;
  const spins = Math.round(Math.abs(s.spin) / TAU);
  const rolls = Math.round(Math.abs(s.roll) / TAU);
  if (clean) {
    const v = Math.max(speed, 0) + (air > 0.35 ? BIKE.cleanBoost : 0);
    s.vel.copy(s.heading).multiplyScalar(v).addScaledVector(n, vn0);
  } else {
    // sloppy: straighten out along the direction of travel, lose speed
    if (speed > 1) s.heading.copy(vt).normalize();
    s.vel.copy(s.heading).multiplyScalar(speed * BIKE.sloppyScale).addScaledVector(n, vn0);
    s.wobble = clamp(0.6 + impact / 20, 0, 1.2);
  }
  s.roll = 0;
  s.spin = 0;
  s.landing = air > 0.25 ? { clean, air, dist, spins, rolls, impact, t: s.time } : null;
}

/** Puts the bike back on the road (respawn), stopped, facing along it. */
export function placeBike(s: BikeState, pos: THREE.Vector3, heading: THREE.Vector3) {
  s.pos.copy(pos);
  s.vel.set(0, 0, 0);
  s.heading.copy(heading).normalize();
  s.normal.copy(pos).normalize();
  s.contact = true;
  s.airborne = false;
  s.roll = 0;
  s.spin = 0;
  s.steer = 0;
  s.wobble = 0;
  s.inWater = false;
}
