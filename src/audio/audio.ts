import type { Game } from '../game';
import { RF } from '../world/road';
import { SEA } from '../world/planet';
import { R } from '../world/planet';
import { clamp, damp } from '../core/math';

// Procedural audio, no samples. Everything is synthesised with WebAudio:
//  - a single-cylinder thump: one looping firing pulse whose playback rate is
//    the firing frequency (rpm / 120), through a filter and soft clipper
//  - wind and tyre hiss from filtered noise, following speed
//  - waves near the coast, a river near the falls and the bridge
//  - birds by day, crickets at night, a tunnel reverb send
//  - landing thumps, a boost whoosh, a two-tone horn

const IDLE_HZ = 9; // firing pulses per second at idle (~1100 rpm)
const TOP_HZ = 34; // ~4100 rpm
const PULSE_LEN = 1 / 20; // seconds, the loop point of the firing buffer

function noiseBuffer(ctx: AudioContext, seconds: number, colour: 'white' | 'brown' = 'white') {
  const n = Math.floor(ctx.sampleRate * seconds);
  const buf = ctx.createBuffer(1, n, ctx.sampleRate);
  const d = buf.getChannelData(0);
  let last = 0;
  for (let i = 0; i < n; i++) {
    const w = Math.random() * 2 - 1;
    if (colour === 'brown') {
      last = (last + 0.02 * w) / 1.02;
      d[i] = last * 3.5;
    } else d[i] = w;
  }
  // crossfade the loop seam
  const f = Math.floor(ctx.sampleRate * 0.05);
  for (let i = 0; i < f; i++) {
    const t = i / f;
    d[i] = d[i] * t + d[n - f + i] * (1 - t);
  }
  return buf;
}

/** One firing event: a low "thok" plus a short exhaust crack, then silence. */
function firingBuffer(ctx: AudioContext) {
  const n = Math.floor(ctx.sampleRate * PULSE_LEN);
  const buf = ctx.createBuffer(1, n, ctx.sampleRate);
  const d = buf.getChannelData(0);
  let lp = 0;
  for (let i = 0; i < n; i++) {
    const t = i / ctx.sampleRate;
    const body = Math.sin(2 * Math.PI * (62 - t * 380) * t) * Math.exp(-t * 62);
    const thok = Math.sin(2 * Math.PI * 118 * t) * Math.exp(-t * 95) * 0.55;
    lp += 0.35 * ((Math.random() * 2 - 1) - lp);
    const crack = lp * Math.exp(-t * 210) * 0.65;
    d[i] = body + thok + crack;
  }
  let peak = 0;
  for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(d[i]));
  for (let i = 0; i < n; i++) d[i] /= peak;
  return buf;
}

function impulse(ctx: AudioContext, seconds: number) {
  const n = Math.floor(ctx.sampleRate * seconds);
  const buf = ctx.createBuffer(2, n, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = buf.getChannelData(c);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 2.6);
  }
  return buf;
}

export class AudioEngine {
  ctx: AudioContext | null = null;
  muted = false;
  private master!: GainNode;
  private engineGain!: GainNode;
  private engineSrc!: AudioBufferSourceNode;
  private engineLP!: BiquadFilterNode;
  private windGain!: GainNode;
  private windBP!: BiquadFilterNode;
  private roadGain!: GainNode;
  private roadHP!: BiquadFilterNode;
  private waveGain!: GainNode;
  private riverGain!: GainNode;
  private cricketGain!: GainNode;
  private wet!: GainNode;
  private noise!: AudioBuffer;
  private rpmHz = IDLE_HZ;
  private birdT = 2;
  private crackle = 0;
  private lastThr = 0;
  private hornNodes: OscillatorNode[] = [];
  private hornGain: GainNode | null = null;
  private sm = { wind: 0, wave: 0, river: 0, tunnel: 0, cricket: 0 };

  /** Must be called from a user gesture (key press). */
  start() {
    if (this.ctx) {
      void this.ctx.resume();
      return;
    }
    const AC = window.AudioContext ?? (window as any).webkitAudioContext;
    if (!AC) return;
    const ctx = new AC() as AudioContext;
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = 0;
    this.master.connect(ctx.destination);
    this.master.gain.linearRampToValueAtTime(this.muted ? 0 : 0.8, ctx.currentTime + 2);
    const dry = ctx.createGain();
    dry.connect(this.master);
    const conv = ctx.createConvolver();
    conv.buffer = impulse(ctx, 1.8);
    this.wet = ctx.createGain();
    this.wet.gain.value = 0;
    conv.connect(this.wet).connect(this.master);
    const out = (n: AudioNode) => { n.connect(dry); n.connect(conv); };
    this.noise = noiseBuffer(ctx, 3);

    // engine
    this.engineSrc = ctx.createBufferSource();
    this.engineSrc.buffer = firingBuffer(ctx);
    this.engineSrc.loop = true;
    this.engineLP = ctx.createBiquadFilter();
    this.engineLP.type = 'lowpass';
    this.engineLP.frequency.value = 700;
    this.engineLP.Q.value = 0.8;
    const shaper = ctx.createWaveShaper();
    const curve = new Float32Array(1024);
    for (let i = 0; i < 1024; i++) curve[i] = Math.tanh(((i / 1023) * 2 - 1) * 2.2);
    shaper.curve = curve;
    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0.0;
    this.engineSrc.connect(this.engineLP).connect(shaper).connect(this.engineGain);
    out(this.engineGain);
    this.engineSrc.start();

    const loopNoise = (buf: AudioBuffer) => {
      const s = ctx.createBufferSource();
      s.buffer = buf;
      s.loop = true;
      s.start(0, Math.random() * 2);
      return s;
    };
    // wind
    this.windBP = ctx.createBiquadFilter();
    this.windBP.type = 'bandpass';
    this.windBP.Q.value = 0.5;
    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0;
    loopNoise(this.noise).connect(this.windBP).connect(this.windGain);
    out(this.windGain);
    // tyre hiss
    this.roadHP = ctx.createBiquadFilter();
    this.roadHP.type = 'highpass';
    this.roadHP.frequency.value = 2200;
    this.roadGain = ctx.createGain();
    this.roadGain.gain.value = 0;
    loopNoise(this.noise).connect(this.roadHP).connect(this.roadGain);
    out(this.roadGain);
    // waves: brown noise swelling slowly
    const waveLP = ctx.createBiquadFilter();
    waveLP.type = 'lowpass';
    waveLP.frequency.value = 520;
    this.waveGain = ctx.createGain();
    this.waveGain.gain.value = 0;
    const swell = ctx.createOscillator();
    swell.frequency.value = 0.11;
    const swellAmt = ctx.createGain();
    swellAmt.gain.value = 0.35;
    swell.connect(swellAmt);
    const swellBase = ctx.createGain();
    swellBase.gain.value = 0.65;
    swellAmt.connect(swellBase.gain);
    swell.start();
    loopNoise(noiseBuffer(ctx, 4, 'brown')).connect(waveLP).connect(swellBase).connect(this.waveGain);
    out(this.waveGain);
    // river / falls
    const riverBP = ctx.createBiquadFilter();
    riverBP.type = 'bandpass';
    riverBP.frequency.value = 900;
    riverBP.Q.value = 0.35;
    this.riverGain = ctx.createGain();
    this.riverGain.gain.value = 0;
    loopNoise(this.noise).connect(riverBP).connect(this.riverGain);
    out(this.riverGain);
    // crickets: a high tone chopped fast by an LFO
    const cr = ctx.createOscillator();
    cr.frequency.value = 4300;
    const crAmp = ctx.createGain();
    crAmp.gain.value = 0;
    const chop = ctx.createOscillator();
    chop.type = 'square';
    chop.frequency.value = 17;
    const chopAmt = ctx.createGain();
    chopAmt.gain.value = 0.5;
    chop.connect(chopAmt).connect(crAmp.gain);
    this.cricketGain = ctx.createGain();
    this.cricketGain.gain.value = 0;
    cr.connect(crAmp).connect(this.cricketGain);
    out(this.cricketGain);
    cr.start();
    chop.start();

    document.addEventListener('visibilitychange', () => {
      if (!this.ctx) return;
      if (document.hidden) void this.ctx.suspend();
      else void this.ctx.resume();
    });
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.ctx) this.master.gain.setTargetAtTime(this.muted ? 0 : 0.8, this.ctx.currentTime, 0.1);
    return this.muted;
  }

  private burst(len: number, hz: number, vol: number, delay = 0, q = 0.8) {
    const ctx = this.ctx!;
    const s = ctx.createBufferSource();
    s.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = hz;
    f.Q.value = q;
    const g = ctx.createGain();
    const t = ctx.currentTime + delay;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.001, t + len);
    s.connect(f).connect(g).connect(this.master);
    s.start(t, Math.random() * 2, len + 0.05);
  }

  private tone(freq: number, to: number, len: number, vol: number, type: OscillatorType = 'sine', delay = 0) {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    o.type = type;
    const t = ctx.currentTime + delay;
    o.frequency.setValueAtTime(freq, t);
    o.frequency.exponentialRampToValueAtTime(to, t + len);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.001, t + len);
    o.connect(g).connect(this.master);
    o.start(t);
    o.stop(t + len + 0.05);
  }

  landing(l: { clean: boolean; air: number; impact: number }) {
    if (!this.ctx) return;
    const v = clamp(0.25 + l.impact / 18, 0.25, 1);
    this.tone(95, 38, 0.28, 0.7 * v);
    this.burst(l.clean ? 0.16 : 0.4, l.clean ? 700 : 1800, 0.5 * v);
    if (l.clean && l.air > 0.35) {
      // boost: a quick rising whoosh and a small bright ping
      this.tone(260, 900, 0.35, 0.12, 'triangle', 0.05);
      this.tone(1320, 1760, 0.25, 0.05, 'sine', 0.12);
    } else if (!l.clean) {
      this.tone(180, 60, 0.4, 0.18, 'sawtooth');
    }
  }

  honk(on: boolean) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    if (on && !this.hornGain) {
      const g = ctx.createGain();
      g.gain.value = 0;
      g.gain.linearRampToValueAtTime(0.16, ctx.currentTime + 0.03);
      g.connect(this.master);
      for (const f of [392, 494]) {
        const o = ctx.createOscillator();
        o.type = 'sawtooth';
        o.frequency.value = f;
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = 1500;
        o.connect(lp).connect(g);
        o.start();
        this.hornNodes.push(o);
      }
      this.hornGain = g;
    } else if (!on && this.hornGain) {
      const g = this.hornGain;
      g.gain.setTargetAtTime(0, ctx.currentTime, 0.04);
      const nodes = this.hornNodes;
      setTimeout(() => nodes.forEach((o) => o.stop()), 250);
      this.hornNodes = [];
      this.hornGain = null;
    }
  }

  private chirp() {
    const ctx = this.ctx!;
    const base = 2200 + Math.random() * 2400;
    const n = 2 + Math.floor(Math.random() * 4);
    const pan = ctx.createStereoPanner();
    pan.pan.value = Math.random() * 2 - 1;
    pan.connect(this.master);
    for (let k = 0; k < n; k++) {
      const o = ctx.createOscillator();
      const t = ctx.currentTime + k * (0.09 + Math.random() * 0.05);
      const up = Math.random() < 0.5;
      o.frequency.setValueAtTime(base * (up ? 0.8 : 1.15), t);
      o.frequency.exponentialRampToValueAtTime(base * (up ? 1.2 : 0.85), t + 0.07);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.035, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0005, t + 0.09);
      o.connect(g).connect(pan);
      o.start(t);
      o.stop(t + 0.12);
    }
  }

  update(game: Game, dt: number) {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    const b = game.bike;
    const road = game.road;
    const now = ctx.currentTime;
    const speed = Math.abs(b.speed);
    const thr = game.lastThrottle;
    // --- engine
    const target = IDLE_HZ + (TOP_HZ - IDLE_HZ) * clamp(speed / 30, 0, 1) * 0.9 + (b.airborne ? 6 + thr * 6 : thr * 4.5);
    this.rpmHz = damp(this.rpmHz, b.airborne ? target + 4 : target, b.airborne ? 8 : 4, dt);
    const jitter = 1 + (Math.random() - 0.5) * 0.06;
    this.engineSrc.playbackRate.setTargetAtTime((this.rpmHz / 20) * jitter, now, 0.03);
    this.engineLP.frequency.setTargetAtTime(380 + this.rpmHz * 26 + thr * 500, now, 0.05);
    this.engineGain.gain.setTargetAtTime(0.5 + thr * 0.22 + clamp(speed / 40, 0, 0.1), now, 0.06);
    // exhaust crackle when lifting off at speed
    if (this.lastThr > 0.5 && thr < 0.1 && speed > 12) this.crackle = 0.5;
    if (this.crackle > 0) {
      this.crackle -= dt;
      if (Math.random() < dt * 22) this.burst(0.05 + Math.random() * 0.05, 1400 + Math.random() * 900, 0.14);
    }
    this.lastThr = thr;
    // --- wind and road
    const airBoost = b.airborne ? 1.25 : 1;
    this.windGain.gain.setTargetAtTime(clamp((speed / 34) ** 2, 0, 1) * 0.5 * airBoost, now, 0.1);
    this.windBP.frequency.setTargetAtTime(300 + speed * 22, now, 0.1);
    const dirt = b.surface === 'dirt' || b.surface === 'terrain' ? 1 : 0;
    const grip = b.contact ? clamp(speed / 20, 0, 1) : 0;
    this.roadGain.gain.setTargetAtTime(grip * (0.05 + dirt * 0.1) * (b.surface === 'deck' ? 1.4 : 1), now, 0.08);
    this.roadHP.frequency.setTargetAtTime(dirt ? 900 : 2400, now, 0.2);
    // --- places
    const i = game.roadIdx;
    const near = (k: number | undefined, r: number) => (k === undefined ? 0 : clamp(1 - Math.abs(i - k) / r, 0, 1));
    const alt = b.pos.length() - R - SEA;
    const coast = road.zone[i] === 0 ? clamp(1 - (alt - 2) / 16, 0, 1) : 0;
    const river = Math.max(near(road.named.bridge, 55), near(road.named.falls, 60) * 0.9);
    const inTunnel = (road.flags[game.simIdx] & RF.TUNNEL) !== 0 ? 1 : 0;
    const hour = game.hourOverride ?? game.hour;
    const night = hour > 19.5 || hour < 4.8 ? 1 : 0;
    this.sm.wave = damp(this.sm.wave, coast, 1.5, dt);
    this.sm.river = damp(this.sm.river, river, 1.5, dt);
    this.sm.tunnel = damp(this.sm.tunnel, inTunnel, 3, dt);
    this.sm.cricket = damp(this.sm.cricket, night, 0.5, dt);
    this.waveGain.gain.setTargetAtTime(this.sm.wave * 0.7, now, 0.2);
    this.riverGain.gain.setTargetAtTime(this.sm.river * 0.25, now, 0.2);
    this.cricketGain.gain.setTargetAtTime(this.sm.cricket * 0.012 * (road.zone[i] === 2 ? 0 : 1), now, 0.4);
    this.wet.gain.setTargetAtTime(this.sm.tunnel * 0.9, now, 0.2);
    // birds by day, more in the green zones
    if (!night && speed < 36) {
      this.birdT -= dt;
      if (this.birdT <= 0) {
        const z = road.zone[i];
        if (z !== 2 && !inTunnel) this.chirp();
        this.birdT = (z === 1 || z === 3 ? 2.5 : 5) + Math.random() * 6;
      }
    }
  }
}
