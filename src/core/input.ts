// Keyboard and touch input, turned into a plain BikeInput each frame.
// Touch layout: left half of the screen steers (drag left/right), right side
// has throttle and brake pads; a two-finger tap rolls in the air.

export interface InputState {
  throttle: number;
  brake: number;
  steer: number;
  roll: boolean;
  respawn: boolean;
  photo: boolean;
  horn: boolean;
  any: boolean;
}

export class Input {
  private keys = new Set<string>();
  private pressed = new Set<string>();
  touch = {
    active: false,
    steer: 0,
    throttle: 0,
    brake: 0,
    roll: false,
  };
  private steerTouchId: number | null = null;
  private steerOrigin = 0;
  enabled = true;
  lastDevice: 'keyboard' | 'touch' = 'keyboard';

  constructor(private el: HTMLElement) {
    addEventListener('keydown', (e) => {
      if (e.repeat) return;
      this.keys.add(e.code);
      this.pressed.add(e.code);
      this.lastDevice = 'keyboard';
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => this.keys.clear());
    this.bindTouch();
  }

  private bindTouch() {
    const el = this.el;
    const W = () => window.innerWidth;
    const update = (e: TouchEvent) => {
      this.touch.active = true;
      this.lastDevice = 'touch';
      let thr = 0, brk = 0;
      let steerSeen = false;
      for (const t of Array.from(e.touches)) {
        if (t.clientX < W() * 0.45) {
          if (this.steerTouchId === null) {
            this.steerTouchId = t.identifier;
            this.steerOrigin = t.clientX;
          }
          if (t.identifier === this.steerTouchId) {
            steerSeen = true;
            const dx = (t.clientX - this.steerOrigin) / (W() * 0.14);
            this.touch.steer = -Math.max(-1, Math.min(1, dx));
          }
        } else {
          // right side: upper part throttle, lower-right corner brake
          if (t.clientY > window.innerHeight * 0.72 && t.clientX < W() * 0.72) brk = 1;
          else thr = 1;
        }
      }
      if (!steerSeen) {
        this.steerTouchId = null;
        this.touch.steer = 0;
      }
      this.touch.throttle = thr;
      this.touch.brake = brk;
      this.touch.roll = e.touches.length >= 3 || (thr > 0 && brk > 0);
    };
    el.addEventListener('touchstart', (e) => { update(e); e.preventDefault(); }, { passive: false });
    el.addEventListener('touchmove', (e) => { update(e); e.preventDefault(); }, { passive: false });
    el.addEventListener('touchend', (e) => { update(e); e.preventDefault(); }, { passive: false });
    el.addEventListener('touchcancel', (e) => { update(e); }, { passive: false });
  }

  down(...codes: string[]) {
    return codes.some((c) => this.keys.has(c));
  }

  /** Consumes one-shot presses. */
  hit(code: string) {
    const h = this.pressed.has(code);
    this.pressed.delete(code);
    return h;
  }

  read(): InputState {
    if (!this.enabled) {
      this.pressed.clear();
      return { throttle: 0, brake: 0, steer: 0, roll: false, respawn: false, photo: false, horn: false, any: false };
    }
    const k = this;
    let throttle = k.down('KeyW', 'ArrowUp') ? 1 : 0;
    let brake = k.down('KeyS', 'ArrowDown') ? 1 : 0;
    let steer = (k.down('KeyA', 'ArrowLeft') ? 1 : 0) - (k.down('KeyD', 'ArrowRight') ? 1 : 0);
    let roll = k.down('Space');
    if (this.touch.active) {
      throttle = Math.max(throttle, this.touch.throttle);
      brake = Math.max(brake, this.touch.brake);
      if (Math.abs(this.touch.steer) > Math.abs(steer)) steer = this.touch.steer;
      roll = roll || this.touch.roll;
    }
    const any = this.pressed.size > 0 || throttle > 0;
    return {
      throttle,
      brake,
      steer,
      roll,
      respawn: this.hit('KeyR'),
      photo: this.hit('KeyP'),
      horn: this.hit('KeyH'),
      any,
    };
  }
}
