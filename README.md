# MUNCHMINSTER

**Pac-Man loose on the real streets of Soho, London.**

A 3D action game played on the actual road network of the West End — every street,
alley and building footprint is real, baked from OpenStreetMap data. Dean Street,
Greek Street, Carnaby Street, Chinatown: all of it is in here, and all of it is
covered in pellets.

**Play it: https://darikwa.github.io/munchminster/**

## The game — story mode

You live on Greek Street with £20 in your pocket. Soho is covered in pellets,
four ghosts want you dead, and everything in London costs money.

- **Earn.** Pellets are 10p. Frightened ghosts are £20 doubling per chain.
  Rooftop crowns are £50 (climb — hold SPACE at a wall). And eight rare
  **ghostlings** (Pigeon Peck, Soho Fox, Tube Mouse, the Crown Jewel Drake…)
  roam the streets under light beacons, Pokémon-GO style — walk into one to
  catch it, £15–£100 by rarity. Catch all eight species.
- **Ride.** Walk up to a bus and press E (£1.75, hop off anywhere). Hail a
  black cab (£8) — it pulls up, you pick a destination, and it drives you
  there along the real streets while the ghosts can't touch you. Or take the
  **Underground** (£2.80): Soho sits in the diamond between Oxford Circus,
  Tottenham Court Road, Piccadilly Circus and Leicester Square, and each has
  a roundel entrance at its true bearing. Down to the platform, train in,
  tunnel lights past the windows, surface across the district. Ghosts hate
  it down there.
- **Own.** Soho Motors on Brewer Street sells three cars: a £500 banger
  (non-ULEZ), a £1,400 hatch, a £2,600 EV. Drive anywhere, park anywhere —
  it stays parked, even across sessions.
- **Pay.** First drive each day: £15 congestion charge, plus £12.50 ULEZ if
  your car isn't compliant. The EV pays nothing. This is London.
- **Live.** A mission ladder walks you from first pellets to clearing Soho.
  Home refills your lives, advances the day and saves. Death isn't game
  over — you wake at home £50 lighter.
- Progress **saves automatically** (localStorage) — the title screen offers
  CONTINUE. Live street names, minimap with home/garage/ghostling markers.

## Controls

| Input | Action |
|---|---|
| WASD / arrows | Walk (drive: throttle/brake/steer) |
| SHIFT | Sprint |
| SPACE | Jump — hold while pushing a wall to climb |
| E | Interact: board bus, hail cab, enter/park car, home, garage |
| 1–4 / ESC | Choose in menus / step back out |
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
