import * as THREE from 'three';
import { hex } from '../core/math';

// The whole world is painted from this palette. Every part of every mesh
// carries one palette index (a per-vertex attribute that is constant across a
// part, so there are no albedo gradients). Each entry has an explicit lit
// colour and an explicit shadow colour, so shadows shift hue instead of just
// going grey, plus a few shading knobs.
//
//   term  terminator offset (-1..1): >0 wraps light further round the form
//   noise strength of the painterly breakup (0..1)
//   ink   how much outline this material contributes (0..1)
//   glow  0..1: at night the part glows with its lit colour (windows, lamps)

export interface PalDef {
  lit: number;
  shade: number;
  term?: number;
  noise?: number;
  ink?: number;
  glow?: number;
  /** colour of the night glow (defaults to the lit colour) */
  glowCol?: number;
}

const DEFS = {
  // --- ground -------------------------------------------------------------
  grass: { lit: 0x8bab5c, shade: 0x46695a, noise: 0.9 },
  grassLush: { lit: 0x6f9e52, shade: 0x335e55, noise: 0.9 },
  grassDry: { lit: 0xcdb66f, shade: 0x887a6c, noise: 0.9 },
  scrub: { lit: 0xa99a5c, shade: 0x67625c, noise: 0.9 },
  soil: { lit: 0xc47a4f, shade: 0x7c4648, noise: 0.8 },
  dirt: { lit: 0xc99a68, shade: 0x86625f, noise: 0.8 },
  sand: { lit: 0xead5a6, shade: 0xb0938a, noise: 0.6 },
  rock: { lit: 0x9c9aa0, shade: 0x5a5670, noise: 0.8, term: 0.05 },
  rockWarm: { lit: 0xb4a291, shade: 0x6d5a6c, noise: 0.8 },
  rockDark: { lit: 0x6f6c78, shade: 0x403b55, noise: 0.7 },
  scree: { lit: 0xa8a39c, shade: 0x67627a, noise: 1.0 },
  snow: { lit: 0xf6f3ec, shade: 0xa8b6d6, noise: 0.4, term: 0.1 },
  teaSoil: { lit: 0x7a7448, shade: 0x3e4a48, noise: 0.8 },
  seabed: { lit: 0x5fb3a8, shade: 0x377d86, noise: 0.5 },

  // --- road ---------------------------------------------------------------
  asphalt: { lit: 0x6a6670, shade: 0x423e52, noise: 0.6, ink: 0.0 },
  asphaltPatch: { lit: 0x58545f, shade: 0x383348, noise: 0.5 },
  shoulder: { lit: 0xb48c66, shade: 0x765a5d, noise: 0.8 },
  kerbWhite: { lit: 0xf1ece2, shade: 0xa7a0b5 },
  kerbBlack: { lit: 0x3d3940, shade: 0x27222e },
  paintWhite: { lit: 0xf3efe5, shade: 0xb2acc0 },
  paintYellow: { lit: 0xf2c23d, shade: 0xb07a45 },
  chevron: { lit: 0xf6c431, shade: 0xb47a3a },
  reflectorRed: { lit: 0xe0483a, shade: 0x8f2e3c, glow: 0.5 },
  barrier: { lit: 0xd8d6d2, shade: 0x8e8aa0, term: 0.1 },
  barrierPost: { lit: 0x8a8790, shade: 0x55506a },
  milestoneWhite: { lit: 0xf0ebe0, shade: 0xa9a2b6 },
  milestoneYellow: { lit: 0xf3b93a, shade: 0xb0753e },
  signBlue: { lit: 0x3f6fae, shade: 0x2a4377 },
  signGreen: { lit: 0x2f7d5a, shade: 0x1e4c4a },
  signRed: { lit: 0xd9483b, shade: 0x8b2c3a },
  signWhite: { lit: 0xf5f1e6, shade: 0xb4adc0 },
  signBack: { lit: 0x8d8a92, shade: 0x575168 },

  // --- buildings ----------------------------------------------------------
  chalk: { lit: 0xf0e8d8, shade: 0xa99db6, noise: 0.7 },
  washPink: { lit: 0xeab3a3, shade: 0xa97389, noise: 0.7 },
  washBlue: { lit: 0xa8cbd8, shade: 0x6b7ea3, noise: 0.7 },
  washMint: { lit: 0xbadbbf, shade: 0x71918a, noise: 0.7 },
  washYellow: { lit: 0xf2d68e, shade: 0xb18c88, noise: 0.7 },
  washLilac: { lit: 0xc9b6dc, shade: 0x8577a6, noise: 0.7 },
  washPeach: { lit: 0xf3c493, shade: 0xb2827e, noise: 0.7 },
  washTeal: { lit: 0x7fc1b5, shade: 0x4b7c88, noise: 0.7 },
  concrete: { lit: 0xbcb5aa, shade: 0x766e80, noise: 0.8 },
  concreteDark: { lit: 0x938b84, shade: 0x5c5468, noise: 0.8 },
  stoneWall: { lit: 0xa99d8c, shade: 0x675c6c, noise: 1.0 },
  paving: { lit: 0xdcc8a4, shade: 0x968296, noise: 0.8 },
  pavingDark: { lit: 0xc2a682, shade: 0x80687e, noise: 0.8 },
  quayStone: { lit: 0x9a958c, shade: 0x5b5670, noise: 1.0 },
  laterite: { lit: 0xb8613f, shade: 0x763b45, noise: 0.9 },
  terracotta: { lit: 0xcc6a43, shade: 0x86404c, noise: 0.6 },
  roofTile: { lit: 0xb9553a, shade: 0x77344a, noise: 0.6 },
  tin: { lit: 0x9aa3a8, shade: 0x5d6377, noise: 0.5 },
  tinRust: { lit: 0xa8674a, shade: 0x6b3f4a, noise: 0.9 },
  tank: { lit: 0x3d3c44, shade: 0x25212d, term: 0.1 },
  window: { lit: 0x3d3b56, shade: 0x2a2740, glow: 1.0, ink: 0.6, glowCol: 0xffc970 },
  windowLit: { lit: 0xffd27a, shade: 0xe2a35c, glow: 1.0, ink: 0.4 },
  door: { lit: 0x5a7fa0, shade: 0x394f74 },
  shutterBlue: { lit: 0x4f86b5, shade: 0x34557f },
  shutterGreen: { lit: 0x4f9a77, shade: 0x2f5d5b },
  shutterRed: { lit: 0xc9493d, shade: 0x80303f },
  shutterYellow: { lit: 0xeab340, shade: 0xa66e43 },
  metalDark: { lit: 0x4a4752, shade: 0x2c2836 },
  railing: { lit: 0x5b6f76, shade: 0x353e52 },
  wood: { lit: 0x9c6c49, shade: 0x5f3e45, noise: 0.8 },
  woodDark: { lit: 0x6c4a3c, shade: 0x40293a, noise: 0.8 },
  woodLight: { lit: 0xc89a6a, shade: 0x86636a, noise: 0.8 },
  thatch: { lit: 0xcaa463, shade: 0x86684e, noise: 1.0 },
  lamp: { lit: 0xffe0a0, shade: 0xe7b670, glow: 1.0, ink: 0.3 },
  shrineRed: { lit: 0xd04b3a, shade: 0x86304a },
  shrineGold: { lit: 0xf0b941, shade: 0xa8703f },
  bell: { lit: 0xd6a447, shade: 0x8a6044 },
  lighthouseRed: { lit: 0xd24c3e, shade: 0x8a3044 },

  // --- cloth & clutter ----------------------------------------------------
  cloth1: { lit: 0xe96b4c, shade: 0xa0404c, ink: 0.6 },
  cloth2: { lit: 0x5aa0d8, shade: 0x3a5f94, ink: 0.6 },
  cloth3: { lit: 0xf2cf4a, shade: 0xb08245, ink: 0.6 },
  cloth4: { lit: 0x7cc18a, shade: 0x4a7a74, ink: 0.6 },
  cloth5: { lit: 0xf4efe4, shade: 0xb1a9bd, ink: 0.6 },
  cloth6: { lit: 0xd36ea0, shade: 0x8c4476, ink: 0.6 },
  plasticRed: { lit: 0xd6453d, shade: 0x8b2d40 },
  plasticBlue: { lit: 0x3f8fd0, shade: 0x2a5a8d },
  plasticGreen: { lit: 0x4fb07a, shade: 0x2e6a63 },
  marigold: { lit: 0xf5a524, shade: 0xb66a3b },
  saffron: { lit: 0xf0862a, shade: 0xa84d3a },
  rope: { lit: 0xc9b089, shade: 0x857071 },
  cable: { lit: 0x3a3238, shade: 0x2a2230, ink: 0.0 },
  tyre: { lit: 0x343036, shade: 0x201b25, term: 0.1 },
  boatHull1: { lit: 0x3f86c1, shade: 0x2a5486 },
  boatHull2: { lit: 0xe07b3c, shade: 0x9a4943 },
  boatHull3: { lit: 0x4fa08a, shade: 0x2e6168 },
  boatTrim: { lit: 0xf2ece0, shade: 0xaaa1b5 },

  // --- vegetation -----------------------------------------------------------
  leaf: { lit: 0x7fa65a, shade: 0x3d6655, noise: 1.0, term: 0.15 },
  leafDark: { lit: 0x5c8b4f, shade: 0x2b5250, noise: 1.0, term: 0.15 },
  leafYellow: { lit: 0xb4b257, shade: 0x6a7458, noise: 1.0, term: 0.15 },
  silverOak: { lit: 0x9db07a, shade: 0x55705f, noise: 1.0, term: 0.15 },
  pine: { lit: 0x4c7a55, shade: 0x234540, noise: 0.9, term: 0.1 },
  pineDark: { lit: 0x3c664c, shade: 0x1c3a3b, noise: 0.9, term: 0.1 },
  palm: { lit: 0x7aa152, shade: 0x3a6150, noise: 0.8, term: 0.2 },
  trunk: { lit: 0x7c5a47, shade: 0x473246, noise: 0.6 },
  trunkPale: { lit: 0xb7a99a, shade: 0x6f6478, noise: 0.6 },
  tea: { lit: 0x5c9a4e, shade: 0x285844, noise: 1.0, term: 0.2 },
  teaLight: { lit: 0x7db35c, shade: 0x3b6a4c, noise: 1.0, term: 0.2 },
  flowerPink: { lit: 0xee7fa0, shade: 0xa34c74, ink: 0.4 },
  flowerYellow: { lit: 0xf6c638, shade: 0xb07f3c, ink: 0.4 },
  flowerOrange: { lit: 0xf38a2c, shade: 0xa9523a, ink: 0.4 },
  bougainvillea: { lit: 0xd94f9a, shade: 0x8c3272, noise: 0.8, ink: 0.7 },

  // --- prayer flags & trucks -----------------------------------------------
  flagBlue: { lit: 0x3d7cc9, shade: 0x2a4f8c, ink: 0.4 },
  flagWhite: { lit: 0xf5f1e8, shade: 0xb2abc2, ink: 0.4 },
  flagRed: { lit: 0xdc4a3c, shade: 0x8e2e40, ink: 0.4 },
  flagGreen: { lit: 0x45a06a, shade: 0x2b6260, ink: 0.4 },
  flagYellow: { lit: 0xf3c63c, shade: 0xb0823f, ink: 0.4 },
  truckOrange: { lit: 0xf08b2c, shade: 0xa5503c },
  truckTeal: { lit: 0x2f9a93, shade: 0x1f5e6d },
  truckRed: { lit: 0xc93a37, shade: 0x80283c },
  truckYellow: { lit: 0xf4c23e, shade: 0xb07c40 },
  truckBlue: { lit: 0x2f62a8, shade: 0x203d74 },
  chrome: { lit: 0xeceef2, shade: 0x7d8198, term: 0.0 },
  steelBlue: { lit: 0x6d8fa6, shade: 0x3f5672 },
  steelGrey: { lit: 0x8f939b, shade: 0x535570 },
  windmill: { lit: 0xf1efe9, shade: 0xa8a6ba },

  // --- bike & rider ---------------------------------------------------------
  bikePaint: { lit: 0xb63a39, shade: 0x6c2140, term: 0.05 },
  bikePaint2: { lit: 0xe6dccb, shade: 0x9b8fa2 },
  bikeBlack: { lit: 0x37333b, shade: 0x221d29 },
  bikeEngine: { lit: 0x9fa0a6, shade: 0x5c5b70 },
  seat: { lit: 0x4c3b35, shade: 0x2b2030 },
  headlampGlass: { lit: 0xfff1c4, shade: 0xd9c08e, glow: 1.0, ink: 0.5 },
  tailLamp: { lit: 0xe5453a, shade: 0x96283a, glow: 1.0 },
  speedoFace: { lit: 0xf3ead6, shade: 0xb4a7a4 },
  jacket: { lit: 0x8b7b4c, shade: 0x4f4542 },
  jeans: { lit: 0x4f5d8a, shade: 0x2d3254 },
  helmet: { lit: 0xefe6d0, shade: 0x9d90a3, term: 0.05 },
  visor: { lit: 0x3c3a4c, shade: 0x262234 },
  skin: { lit: 0xcf9470, shade: 0x8d5b5c },
  boots: { lit: 0x5d4135, shade: 0x34242c },
  gloves: { lit: 0x6a4c3a, shade: 0x3e2a30 },
  scarf: { lit: 0xe2a13a, shade: 0x9c5e3e },

  // --- animals ------------------------------------------------------------
  cowWhite: { lit: 0xeee6d8, shade: 0xa89cae },
  cowBrown: { lit: 0xa66f4c, shade: 0x664048 },
  goat: { lit: 0x8a6e5a, shade: 0x54404a },
  dog: { lit: 0xc99560, shade: 0x80585a },
  horn: { lit: 0xd9c8a6, shade: 0x8e7f86 },
  bird: { lit: 0x3d3844, shade: 0x2a2432, ink: 0.3 },

  // --- sky things -----------------------------------------------------------
  cloud: { lit: 0xfbf6ea, shade: 0xc8bfd9, term: 0.25, noise: 0.3, ink: 0.55 },
  smoke: { lit: 0xe6e1da, shade: 0xa49fb4, term: 0.3, ink: 0.35 },
  foam: { lit: 0xffffff, shade: 0xd0e6ea, ink: 0.0 },
  waterfall: { lit: 0xd8f0f0, shade: 0x8cc6d0, ink: 0.3 },

  // --- test-scene helpers ---------------------------------------------------
  debugMagenta: { lit: 0xff00ff, shade: 0x800080 },
} satisfies Record<string, PalDef>;

export type PalName = keyof typeof DEFS;
const NAMES = Object.keys(DEFS) as PalName[];
if (NAMES.length > 256) throw new Error('palette too large');

/** Palette indices by name: P.chalk, P.tank, ... */
export const P = Object.fromEntries(NAMES.map((n, i) => [n, i])) as Record<PalName, number>;
export const PAL_DEFS: Record<PalName, PalDef> = DEFS;

export function makePaletteTexture(): THREE.DataTexture {
  const W = 256, H = 4;
  const data = new Uint8Array(W * H * 4);
  NAMES.forEach((name, i) => {
    const d: PalDef = DEFS[name];
    const lit = hex(d.lit), shade = hex(d.shade);
    const put = (row: number, r: number, g: number, b: number, a: number) => {
      const o = (row * W + i) * 4;
      data[o] = Math.round(r * 255);
      data[o + 1] = Math.round(g * 255);
      data[o + 2] = Math.round(b * 255);
      data[o + 3] = Math.round(a * 255);
    };
    put(0, lit[0], lit[1], lit[2], 1);
    put(1, shade[0], shade[1], shade[2], 1);
    put(2, ((d.term ?? 0) + 1) / 2, d.noise ?? 0.5, d.ink ?? 1, d.glow ?? 0);
    const g = hex(d.glowCol ?? d.lit);
    put(3, g[0], g[1], g[2], 1);
  });
  const tex = new THREE.DataTexture(data, W, H, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}
