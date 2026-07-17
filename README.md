# MUNCHMINSTER

**Pac-Man loose on the real streets of Soho, London.**

A 3D action game played on the actual road network of the West End — every street,
alley and building footprint is real, baked from OpenStreetMap data. Dean Street,
Greek Street, Carnaby Street, Chinatown: all of it is in here, and all of it is
covered in pellets.

**Play it: https://darikwa.github.io/munchminster/**

## The game

- **Eat every pellet in Soho.** They run down the centre of every named street.
- **Four ghosts hunt you** through the road graph — Blinky chases, Pinky ambushes
  ahead of you, Inky flanks, Clyde lurks and bottles it up close.
- **Power orbs** (six, scattered across the district) turn the ghosts blue and
  start a 20-second timer — hunt them down before it runs out. Chain them for
  200 / 400 / 800 / 1600 points.
- **Climb the buildings.** Run at a wall and hold SPACE — the figure scales the
  facade, mantles onto the roof. Twelve golden crowns sit on Soho's rooftops,
  worth 500 each. Terraced roofs can be crossed; edges can be fallen off.
- **Mind the traffic.** Cars, black cabs and red double-deckers patrol the real
  drivable streets. They brake for you. They do not always manage.
- The HUD names the **real street you are standing on**, live, and a minimap
  shows the whole district.

## Controls

| Input | Action |
|---|---|
| WASD / arrows | Move |
| SHIFT | Sprint |
| SPACE | Jump — hold while pushing a wall to climb |
| C | Cycle camera: chase / shoulder / cinematic / retro top-down |
| Mouse drag | Orbit camera |
| Scroll | Zoom |
| M | Mute |

## Tech

- Vanilla **Three.js** (vendored, no build step) — open `index.html` over any
  static server and it runs.
- Real geography: `tools/bake.js` converts a raw Overpass extract of Soho
  (~51.510–51.516 N, 0.131–0.140 W) into game geometry — 1,196 road segments,
  1,118 building footprints with heights, merged into a handful of draw calls
  with procedurally textured facades.
- Ghost AI runs on a street graph quantised from the road polylines; traffic
  follows the drivable subset; pellets seed along the walkable named streets.
- Fully procedural character animation — weight, counter-swing, footfall bob,
  lean into turns, breathing at idle, wall-climb cycle. No animation files.

## Run locally

```bash
python3 -m http.server 8642
# open http://localhost:8642
```

To re-bake the map (different district, wider area): edit the bounding box in
`tools/bake.js`, fetch a fresh Overpass extract into `data/osm_raw.json`, then
`node tools/bake.js`.

## Credits

Map data © [OpenStreetMap](https://www.openstreetmap.org/copyright)
contributors, under the Open Database License (ODbL). Built with
[Three.js](https://threejs.org/). Game concept: a love letter to Namco's
Pac-Man, played somewhere it was never meant to be played.
