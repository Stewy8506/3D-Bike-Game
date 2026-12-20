import type { Game } from '../game';
import { clamp, damp } from '../core/math';

// The overlay: a round analogue speedo with the time of day inside, zone name
// cards, trick/landing toasts, controls hints and the title screen. Plain DOM
// and SVG, fonts from the system stack (no downloads).

const ZONES = ['Harbour Town', 'The Ghat Road', 'Highest Pass', 'Pine Valley', 'Dry Plateau'];
const ZONE_SUB = ['where the ride begins', 'tea, mist and hairpins', 'rock, snow and prayer flags', 'rivers and old bridges', 'long straights and big skies'];
const MAX_KMH = 140;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, html = '') {
  const e = document.createElement(tag);
  e.className = cls;
  e.innerHTML = html;
  return e;
}

function speedoSVG() {
  const cx = 100, cy = 100, r = 84;
  const a0 = 135, sweep = 270;
  const pt = (deg: number, rad: number) => {
    const t = (deg * Math.PI) / 180;
    return [cx + Math.cos(t) * rad, cy + Math.sin(t) * rad];
  };
  let ticks = '';
  for (let k = 0; k <= 14; k++) {
    const major = k % 2 === 0;
    const a = a0 + (k / 14) * sweep;
    const [x1, y1] = pt(a, r - (major ? 12 : 7));
    const [x2, y2] = pt(a, r - 1);
    ticks += `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" class="${major ? 'tk maj' : 'tk'}"/>`;
    if (major) {
      const [tx, ty] = pt(a, r - 25);
      ticks += `<text x="${tx.toFixed(1)}" y="${(ty + 4).toFixed(1)}" class="tn">${k * 10}</text>`;
    }
  }
  const [sx, sy] = pt(a0, r - 3);
  const [ex, ey] = pt(a0 + sweep, r - 3);
  return `<svg viewBox="0 0 200 200" class="speedo-svg">
    <circle cx="100" cy="100" r="96" class="bezel"/>
    <circle cx="100" cy="100" r="90" class="face"/>
    <path d="M ${sx.toFixed(1)} ${sy.toFixed(1)} A ${r - 3} ${r - 3} 0 1 1 ${ex.toFixed(1)} ${ey.toFixed(1)}" class="arc"/>
    ${ticks}
    <text x="100" y="128" class="unit">km/h</text>
    <text x="100" y="146" class="clock" id="hud-clock">6:00</text>
    <g id="hud-needle" style="transform-origin:100px 100px"><path d="M 97 108 L 100 22 L 103 108 Z" class="needle"/><circle cx="100" cy="100" r="7" class="hub"/></g>
  </svg>`;
}

export class Hud {
  private root: HTMLElement;
  private needle!: HTMLElement;
  private clock!: HTMLElement;
  private zoneCard: HTMLElement;
  private toast: HTMLElement;
  private hint: HTMLElement;
  private airTag: HTMLElement;
  private title: HTMLElement;
  private deg = 0;
  private zone = -1;
  private zoneTimer = 0;
  private toastTimer = 0;
  private hintTimer = 18;
  private mute!: HTMLElement;

  constructor(ui: HTMLElement, private game: Game, onStart: () => void, onMute: () => boolean) {
    this.root = el('div', 'hud');
    ui.appendChild(this.root);
    const speedo = el('div', 'speedo', speedoSVG());
    this.root.appendChild(speedo);
    this.needle = speedo.querySelector('#hud-needle') as HTMLElement;
    this.clock = speedo.querySelector('#hud-clock') as HTMLElement;
    this.zoneCard = el('div', 'zone-card');
    this.toast = el('div', 'toast');
    this.airTag = el('div', 'air-tag', 'A / D spin &nbsp;·&nbsp; Space roll');
    this.hint = el('div', 'hint', '<b>W</b> gas &nbsp; <b>S</b> brake &nbsp; <b>A D</b> steer &nbsp; <b>H</b> horn &nbsp; <b>R</b> reset &nbsp; <b>M</b> sound');
    this.mute = el('button', 'mute', '♪');
    this.mute.title = 'Sound on/off (M)';
    this.mute.onclick = () => {
      this.mute.classList.toggle('off', onMute());
    };
    addEventListener('keydown', (e) => {
      if (e.code === 'KeyM') this.mute.classList.toggle('off', onMute());
    });
    this.root.append(this.zoneCard, this.toast, this.airTag, this.hint, this.mute);
    this.root.classList.add('hidden');

    this.title = el(
      'div',
      'title-screen',
      `<div class="ts-top">a ride around a very small world</div>
       <div class="ts-name">Long Ride</div>
       <div class="ts-sub">one lap is one day</div>
       <button class="ts-go">Start riding</button>
       <div class="ts-keys">W / S gas, brake &nbsp;·&nbsp; A / D steer &nbsp;·&nbsp; in the air: A / D spin, Space roll &nbsp;·&nbsp; touch: left thumb steers, right side gas</div>`,
    );
    ui.appendChild(this.title);
    const go = () => {
      this.title.classList.add('gone');
      this.root.classList.remove('hidden');
      setTimeout(() => this.title.remove(), 1200);
      onStart();
    };
    (this.title.querySelector('.ts-go') as HTMLElement).onclick = go;
    const key = (e: KeyboardEvent) => {
      if (e.code === 'Enter' || e.code === 'Space' || e.code === 'KeyW' || e.code === 'ArrowUp') {
        removeEventListener('keydown', key);
        go();
      }
    };
    addEventListener('keydown', key);
    game.landingListeners.push((l) => this.landing(l));
  }

  private show(text: string, cls = '') {
    this.toast.className = 'toast show ' + cls;
    this.toast.innerHTML = text;
    this.toastTimer = 2.4;
  }

  private landing(l: { clean: boolean; air: number; spins: number; rolls: number; dist: number }) {
    if (l.air < 0.5) return;
    const tricks: string[] = [];
    if (l.spins) tricks.push(`${l.spins > 1 ? l.spins + '× ' : ''}spin`);
    if (l.rolls) tricks.push(`${l.rolls > 1 ? l.rolls + '× ' : ''}roll`);
    const stats = `${l.air.toFixed(1)} s &nbsp;·&nbsp; ${Math.round(l.dist)} m${tricks.length ? ' &nbsp;·&nbsp; ' + tricks.join(' + ') : ''}`;
    if (l.clean) this.show(`<b>${l.air > 1.4 ? 'Big air' : 'Clean landing'}</b> +boost<br><small>${stats}</small>`, 'good');
    else this.show(`<b>Rough landing</b><br><small>${stats}</small>`, 'bad');
  }

  update(dt: number) {
    const g = this.game;
    if (!g.bike) return;
    // needle
    const kmh = Math.abs(g.bike.speed) * 3.6;
    const target = (clamp(kmh, 0, MAX_KMH) / MAX_KMH) * 270 - 135;
    this.deg = damp(this.deg, target, 9, dt) + (g.bike.wobble > 0.1 ? Math.sin(performance.now() * 0.05) * g.bike.wobble * 1.5 : 0);
    this.needle.style.transform = `rotate(${this.deg.toFixed(1)}deg)`;
    // clock
    const hour = g.hourOverride ?? g.hour;
    const hh = Math.floor(((hour % 24) + 24) % 24);
    const mm = Math.floor((hour % 1) * 60);
    this.clock.textContent = `${((hh + 11) % 12) + 1}:${String(mm).padStart(2, '0')} ${hh < 12 ? 'am' : 'pm'}`;
    // zone card
    const road = g.road;
    let z = road.zone[g.roadIdx];
    if (g.roadIdx > 1215) z = 0;
    if (z !== this.zone) {
      this.zone = z;
      if (!this.title.isConnected || this.title.classList.contains('gone')) {
        this.zoneCard.innerHTML = `<div class="zc-n">${z + 1} / 5</div><div class="zc-t">${ZONES[z]}</div><div class="zc-s">${ZONE_SUB[z]}</div>`;
        this.zoneCard.classList.add('show');
        this.zoneTimer = 4.2;
      }
    }
    if (this.zoneTimer > 0 && (this.zoneTimer -= dt) <= 0) this.zoneCard.classList.remove('show');
    if (this.toastTimer > 0 && (this.toastTimer -= dt) <= 0) this.toast.classList.remove('show');
    // hints
    this.airTag.classList.toggle('show', g.bike.airborne && g.bike.airTime > 0.25);
    if (this.hintTimer > 0 && !this.root.classList.contains('hidden')) {
      this.hintTimer -= dt;
      if (this.hintTimer <= 0) this.hint.classList.add('fade');
    }
  }
}
