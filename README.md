# Long Ride

A relaxed 3D motorcycle game in the browser. One lap around a tiny planet is one
day: harbour town at dawn, tea hills in the morning, a snowy pass at noon, a pine
valley and a dry plateau in the golden hour, then back to the harbour. No timer,
no destination, no fail state. Ride, jump the broken bridge, spin and roll off the
quarry kickers, and take the lap slowly if you like.

Everything is built in code: geometry, shaders, textures and sound are generated
at start-up. No models, images or audio files are downloaded or bundled.

Built with Vite, TypeScript, three.js and three-mesh-bvh.

## Controls

| Action | Keyboard | Touch |
| --- | --- | --- |
| Gas | `W` / `Up` | right side of the screen |
| Brake / crawl back | `S` / `Down` | lower-right corner |
| Steer | `A` `D` / `Left` `Right` | drag with the left thumb |
| Spin in the air | `A` `D` | left thumb |
| Roll in the air | `Space` | three fingers, or gas + brake |
| Horn | `H` | |
| Back on the road | `R` | |
| Sound on/off | `M` | note button, top right |

A clean landing after more than a third of a second in the air gives a small
speed boost. A sloppy landing (wheels not lined up, or coming down hard) costs
speed and shakes the camera.

## Run it

Requires Node 20 or newer.

```bash
npm install
npm run dev
```

Open the address Vite prints. The title screen orbits the town; press Enter, Space,
W or the button to start. Sound starts on that first press (browsers need a gesture).

URL switches that help when developing:

| Query | Effect |
| --- | --- |
| `?skip` | skip the title screen |
| `?at=pass` or `?at=812` | start at a named point or road sample (names: garage, harbour, square, falls, tea-view, pass, tunnel, bridge, lodge, gully, crests, dhaba, quarry) |
| `?h=17` | lock the time of day (hour, 0 to 24); `[` and `]` step it, `\` releases |
| `?auto` | autopilot rides the lap by itself (`O` toggles it) |
| `?prof` | log world build timings to the console |
| `?test` | the isolated render test scene |

In dev and in the build, `window.__game` exposes the simulation for tests:
`__game.step(n, input)`, `__game.drive(seconds)`, `__game.state()`,
`__game.teleport(i, speed)`, `__game.map()`.

## Build

```bash
npm run build      # type-checks, then writes ./dist
npm run preview    # serves ./dist locally to check it
```

The output is a static folder with relative paths (`base: './'`), so it works from
any URL or sub-folder. It is about 0.8 MB (225 kB gzipped).

## Deploy

Any static host works. Nothing here pushes or deploys for you; these are the usual
steps when you want to.

**Netlify**: drag `dist/` onto app.netlify.com/drop, or connect the repo with build
command `npm run build` and publish directory `dist`.

**Vercel**: import the repo. Vercel detects Vite; the defaults (build `npm run build`,
output `dist`) are right.

**Cloudflare Pages**: create a project from the repo, framework preset Vite, build
command `npm run build`, output directory `dist`.

**GitHub Pages**: build, then publish `dist/`. For example with the `gh-pages`
package: `npx gh-pages -d dist`. Or use a GitHub Actions workflow that runs
`npm ci && npm run build` and uploads `dist` with `actions/upload-pages-artifact`
and `actions/deploy-pages`. Because paths are relative, no `base` change is needed
for a project page such as `user.github.io/long-ride/`.

## How it is put together

See [DESIGN.md](DESIGN.md) for the art direction and technical design. In short:

- `src/render/` the ink pipeline: MRT colour and info buffers, a sun shadow map, and
  one composite pass for outlines, fog, three LUT grades, vignette and grain.
- `src/world/` the planet, the road (a spline on the sphere with authored heights,
  bridges, tunnels, jumps), terrain, water, the town, scatter and zone kits.
- `src/sim/bike.ts` fixed 120 Hz simulation with gravity toward the planet centre.
  Simulation state is plain data, separate from rendering and input, so a
  multiplayer layer can be added later.
- `src/audio/` procedural audio: single-cylinder firing pulses, wind, waves, river,
  birds, crickets, tunnel reverb.
- `src/ui/hud.ts` speedo, zone cards, landing toasts, title screen.

The code has no Royal Enfield, or any other brand, logos, badges or names. The bike
is an original design in the shape of a relaxed 350 cc cruiser.
