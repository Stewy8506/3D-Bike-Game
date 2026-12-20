# Long Ride: design

A relaxed motorcycle ride around a tiny planet. One lap is one day. No timer, no
destination, no fail state: the content is the road, the scenery and the places
worth stopping at. Multiplayer (friends riding together, convoys, a shared log of
jumps and photos) comes later; the code keeps simulation state apart from
rendering and input so it can be synced.

This file is the direction. Edit it freely: the code follows it.

---

## 1. The ride

- **Bike.** A classic single-cylinder cruiser in the shape of a Meteor-style
  350: low stepped seat, teardrop tank, round headlamp with a chrome bezel,
  round speedo, wide pulled-back bars, long chrome exhaust, alloy wheels,
  fat front fender. Rider in an open-face helmet and a waxed jacket.
  **No logos, badges or brand names anywhere.**
- **Speeds.** Cruise 20 to 25 m/s, top out near 32 m/s.
- **Jumps are part of the world**: kickers, crests and gaps. In the air, A/D
  spins and Space rolls. A clean landing gives +3 m/s; a sloppy one costs 30 %
  and wobbles the camera.
- **One lap is one day.** The garage is at dawn. The day is laid out along the
  road: morning in the harbour town, noon on the ghat and the pass, golden hour
  in the pine valley, night with headlight and stars on the plateau, dawn again
  on the drop back to the coast.

## 2. The planet

Radius **130 m**, so the curve always shows: from the saddle the
horizon is only 35 to 50 m away and mountains peek over it. The road is a
closed loop of about **1.26 km** (shorter than the 1.5 to 2 km first aimed for; a lap takes about 77 s at cruise) with switchbacks, climbs, a tunnel and
bridges. It circles the planet once, west to east.

Zones in road order:

1. **Harbour town (start).** A terraced hillside town above a small harbour.
   Stacked concrete houses in pastel washes, flat roofs with black water tanks,
   outside stairs, balconies with laundry; painted shop shutters; a chai stall
   with plastic stools; a hilltop shrine with bells; a lighthouse on the point;
   fishing boats, a jetty, sagging power cables; the garage where the ride
   starts.
2. **Ghat road and tea estate.** Hairpins climbing a hill of rounded tea rows
   that follow the contours. Silver oaks, black-and-white parapet stones,
   yellow chevron boards on the bends, a waterfall under a bridge at one
   hairpin, a viewpoint bench.
3. **High pass.** Above the tree line: rock, scree and snow patches, prayer
   flags across the road, cairns, a made-up "highest pass" board. A short
   tunnel through a ridge and a turquoise lake with a gravel spur down to it.
4. **Pine valley and river.** A descent through pines to a steel truss bridge
   over rapids; a wooden lodge with chimney smoke. The broken old bridge beside
   the new one is a gap jump.
5. **Dry plateau and dhaba.** A long straight with crests to jump, windmills,
   rock outcrops, a roadside dhaba with charpais and painted trucks, a quarry
   stunt park with dirt kickers and tabletops. Then the road drops back to the
   coast.

Everywhere: milestones, crash barriers, reflectors, painted signboards with
made-up text, speed breakers, animals (cows resting on the road, dogs, goats,
flocks of birds). Each zone has one or two stop spots, its own palette accents
and its own ambience.

## 3. Art direction: "inked road-trip postcard"

| | |
|---|---|
| **Palette** | marigold, saffron, terracotta, chalk white with pastel washes, deep monsoon and tea greens, slate rock, turquoise water |
| **Ink** | dark plum-brown `#3b2630`, never pure black; shifts to deep indigo at night |
| **Sky** | cream to blue by day, apricot at golden hour, indigo at night; painted, posterized, outlined clouds |
| **Shading** | 2 to 3 soft light steps; each material has an explicit lit and shadow colour, so shadows shift hue; adjustable terminator; painterly noise patches; drifting cloud shadows; two-colour fog; a grade (3D LUT) that changes with the time of day |
| **Shapes** | chunky low-poly, deliberate silhouettes, slight irregularity: leaning poles, sagging cables, uneven walls. No per-vertex albedo gradients: every part is one flat palette colour |
| **Camera** | higher and further back than a typical chase cam, FOV about 50, gentle lag, look-ahead into turns |
| **UI** | minimal and characterful: a round analog speedo, a hand-lettered stroke font drawn in code |

What we take from messenger.abeto.co is the level of craft, not its look: no
teal-grey palette, no Japanese town, none of its characters, UI, assets or code.

## 4. How it renders

All of it is built in code; there are no downloaded models, textures or sounds.

1. **Scene pass (MRT).** Every material is a custom GLSL3 shader that writes
   two targets: *colour* (RGB plus the material's outline weight in A) and
   *info* (octahedral view normal, view depth, object/material id).
2. **Materials.** One "ink" shader family. Colours come from a palette texture
   indexed per part (lit colour, shadow colour, terminator offset, noise
   amount, outline weight, emissive-at-night), so thousands of props merge
   into a few draw calls without per-vertex gradients. Light steps, cast
   shadows (own sun shadow map), cloud shadows (3D noise along the sun ray),
   painterly breakup (world-space 3D noise texture, no UVs), headlight cone,
   (the two-colour fog is applied in the composite pass, from the depth buffer).
3. **Composite pass.** One full-screen shader: ink wherever id, depth or
   normal changes past a threshold; the fog is drawn here too. Line width scales with screen height,
   fades with distance and wobbles with noise. Then the 3D LUT grade (three LUTs
   blended by time of day: day, golden hour, night), a soft vignette and a little paper grain.
4. **Sky.** Full-screen gradient around the local up, sun and moon discs,
   posterized outlined clouds, stars at night; a few low-poly cloud puffs
   orbit the planet and cast shadows.

## 5. How the world is built

- **Height field.** Base sphere plus authored features placed by latitude and
  longitude: mountains, ridges, valleys, the coast and the sea basin, the
  lake. Not random noise; noise only adds small irregularity.
- **Road.** A closed spline through authored control points, resampled every
  metre. A height profile is smoothed from the terrain, grades are limited,
  then crests, kickers and the gap are written into it. The terrain is cut
  and filled along it: flat across, slightly banked in corners, embankments,
  retaining walls in town, rock cuttings on the pass. The road is a mesh
  ribbon whose markings are drawn in the shader.
- **Props.** Parametric kits (houses, stairs, poles, barriers, trees, tea rows,
  trucks, flags...) placed from per-zone lists plus scatter rules, merged per
  chunk or instanced.
- **Collision.** A separate simplified hit mesh (terrain, road, ramps,
  bridges) with a BVH (`three-mesh-bvh`); props use simple colliders: circles for trees, poles and animals, oriented boxes for houses and sheds, each with a height range so the bike can jump over low ones.

## 6. Simulation

Fixed 120 Hz step. State: position, velocity, a unit heading tangent to the
ground, grounded flag, air roll and spin. Gravity points at the planet centre,
G = 24.

- **Ground:** engine force along the heading tapering to top speed; braking;
  rolling drag; extra drag off-road; steering rotates the heading about the
  ground normal at a rate that drops with speed; sideways velocity is killed
  for grip; after integrating, snap to the ground within 0.28 m and remove the
  velocity component along the normal.
- **Takeoff:** when the ground drops away by more than 0.28 m. Jumps come from
  geometry (ramp lips, crests, gaps).
- **Air:** gravity only. A/D spins the heading about local up, Space rolls.
- **Landing:** velocity projected onto the surface. Clean if roll is within
  0.8 rad of upright and the impact is soft: +3 m/s. Otherwise speed x 0.7 and
  a camera bump.
- Simulation state (`BikeState`) is plain data with no references to meshes,
  so it can later be serialised and synced.

## 7. Sound

All procedural Web Audio: a single-cylinder thump with real firing pulses
(one per two crank turns), wind with speed, waves at the coast, birds in the
tea estate and valley, the river, wind and flag flutter on the pass, crickets
on the plateau at night.

## 8. Milestones

1. Scaffold and render pipeline on a test scene.
2. Planet, road, collision, bike and camera.
3. Harbour town, polished before anything else.
4. The other zones and their jumps.
5. Intro swoop, HUD, procedural audio.
6. Performance pass and production build.
