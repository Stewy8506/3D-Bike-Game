import * as THREE from 'three';
import { clamp, damp } from '../core/math';
import type { BikeState } from '../sim/bike';
import type { Ground, GroundHit } from '../world/collision';

// A chase camera a little higher and further back than usual, FOV 50, with
// gentle lag and a look-ahead into turns (it borrows the road's own curve).
// Its up vector eases toward the radial up so the horizon stays level on the
// tiny planet; it snaps after any teleport.

export class ChaseCam {
  camera: THREE.PerspectiveCamera;
  dist = 6.8;
  height = 3.25;
  private pos = new THREE.Vector3();
  private look = new THREE.Vector3();
  private up = new THREE.Vector3(0, 1, 0);
  private fwd = new THREE.Vector3(0, 0, 1);
  private bump = 0;
  private bumpVel = 0;
  private hit: GroundHit = { hit: false, point: new THREE.Vector3(), normal: new THREE.Vector3(), dist: 0, surface: 'terrain' };
  private tmp = new THREE.Vector3();
  private tmp2 = new THREE.Vector3();
  snapped = false;
  private tunnelK = 0;

  constructor(aspect: number) {
    this.camera = new THREE.PerspectiveCamera(50, aspect, 0.25, 2600);
  }

  kick(amount: number) {
    this.bumpVel -= amount * 6;
  }

  snap(bike: BikeState) {
    this.snapped = false;
    this.update(bike, 1, null, null, 0);
  }

  /**
   * @param ahead optional world point on the road ahead to look toward
   */
  update(bike: BikeState, dt: number, ahead: THREE.Vector3 | null, ground: Ground | null, steer: number, inTunnel = false) {
    const radial = this.tmp.copy(bike.pos).normalize();
    // forward: the bike's heading, but the velocity when airborne and fast
    const f = this.tmp2.copy(bike.heading);
    if (bike.airborne && bike.vel.lengthSq() > 25) {
      f.copy(bike.vel).addScaledVector(radial, -bike.vel.dot(radial));
      if (f.lengthSq() < 1e-4) f.copy(bike.heading);
    }
    f.addScaledVector(radial, -f.dot(radial)).normalize();
    const first = !this.snapped;
    if (first) this.fwd.copy(f);
    else {
      const k = 1 - Math.exp(-dt * (bike.airborne ? 1.6 : 3.2));
      this.fwd.lerp(f, k).addScaledVector(radial, -this.fwd.dot(radial)).normalize();
    }
    const speed = Math.abs(bike.speed);
    // inside a tunnel the camera tucks in under the crown
    this.tunnelK = damp(this.tunnelK, inTunnel ? 1 : 0, 3, dt);
    const dist = (this.dist + clamp(speed / 32, 0, 1) * 1.4) * (1 - 0.3 * this.tunnelK);
    const height = (this.height + clamp(speed / 32, 0, 1) * 0.35) * (1 - 0.45 * this.tunnelK);
    const want = new THREE.Vector3().copy(bike.pos).addScaledVector(this.fwd, -dist).addScaledVector(radial, height);
    // look-ahead into turns
    const lookT = new THREE.Vector3().copy(bike.pos).addScaledVector(radial, 0.8).addScaledVector(this.fwd, 3.2 + speed * 0.1);
    if (ahead) {
      const a = new THREE.Vector3().copy(ahead).addScaledVector(radial, 0.6);
      lookT.lerp(a, 0.32);
    }
    lookT.addScaledVector(new THREE.Vector3().crossVectors(radial, this.fwd), steer * 0.6);

    // keep the camera out of the ground and walls
    if (ground) {
      const from = new THREE.Vector3().copy(bike.pos).addScaledVector(radial, 1.4);
      const dir = new THREE.Vector3().subVectors(want, from);
      const len = dir.length();
      dir.divideScalar(len);
      const h = ground.cast(from, dir, len + 0.4, this.hit);
      if (h.hit && h.dist < len + 0.3) want.copy(from).addScaledVector(dir, Math.max(1.2, h.dist - 0.4));
      const cr = want.clone().normalize();
      const g = inTunnel ? null : ground.cast(want.clone().addScaledVector(cr, 6), cr.clone().negate(), 12, this.hit);
      if (g && g.hit) {
        const above = want.length() - g.point.length();
        if (above < 1.0) want.addScaledVector(cr, 1.0 - above);
      }
    }

    if (first) {
      this.pos.copy(want);
      this.look.copy(lookT);
      this.up.copy(want).normalize();
      this.snapped = true;
    } else {
      const kp = 1 - Math.exp(-dt * 6.5);
      this.pos.lerp(want, kp);
      this.look.lerp(lookT, 1 - Math.exp(-dt * 9));
      this.up.lerp(this.tmp.copy(this.pos).normalize(), 1 - Math.exp(-dt * 4)).normalize();
    }
    // landing bump: damped spring
    this.bumpVel += (-this.bump * 160 - this.bumpVel * 11) * dt;
    this.bump += this.bumpVel * dt;
    const wob = bike.wobble;
    const cam = this.camera;
    cam.position.copy(this.pos).addScaledVector(this.up, this.bump * 0.35);
    cam.up.copy(this.up);
    cam.lookAt(this.look);
    if (wob > 0) cam.rotateZ(Math.sin(bike.time * 23) * wob * 0.035);
    cam.fov = damp(cam.fov, 50 + clamp(speed / 32, 0, 1) * 4, 2, dt);
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
  }
}
