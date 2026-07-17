// Bake raw Overpass OSM data (Soho, London) into compact game geometry.
// Output coordinate system: metres, origin at the district centre,
// +x = east, +z = south (three.js ground plane convention).
const fs = require('fs');

const raw = JSON.parse(fs.readFileSync(__dirname + '/../data/osm_raw.json', 'utf8'));

const LAT0 = 51.5130, LON0 = -0.1355;
const M_PER_LAT = 110540;
const M_PER_LON = 111320 * Math.cos(LAT0 * Math.PI / 180);
const toXZ = (lat, lon) => [
  +(((lon - LON0) * M_PER_LON).toFixed(1)),
  +(((LAT0 - lat) * M_PER_LAT).toFixed(1)),
];

// Road widths in metres by highway class. Anything not listed is skipped.
const ROADW = {
  primary: 12, secondary: 10, tertiary: 8, unclassified: 7, residential: 7,
  living_street: 6, pedestrian: 6, service: 4, footway: 3, path: 3, steps: 3,
};
const CAR_ROADS = new Set(['primary', 'secondary', 'tertiary', 'unclassified', 'residential', 'living_street', 'service']);

const roads = [];
const buildings = [];

for (const el of raw.elements) {
  if (el.type !== 'way' || !el.geometry) continue;
  const tags = el.tags || {};

  if (tags.building) {
    if (el.geometry.length < 4) continue;
    let h = 0;
    if (tags.height) h = parseFloat(tags.height) || 0;
    else if (tags['building:levels']) h = (parseFloat(tags['building:levels']) || 0) * 3.3 + 1.5;
    if (!h || isNaN(h)) h = 12 + ((el.id % 17) / 17) * 12; // deterministic 12-24m
    h = Math.min(Math.max(h, 6), 60);
    const p = el.geometry.map(g => toXZ(g.lat, g.lon));
    // drop the closing duplicate vertex if present
    if (p.length > 1 && p[0][0] === p[p.length - 1][0] && p[0][1] === p[p.length - 1][1]) p.pop();
    if (p.length < 3) continue;
    buildings.push({ h: +h.toFixed(1), n: tags.name || '', p });
  } else if (tags.highway && ROADW[tags.highway]) {
    if (el.geometry.length < 2) continue;
    roads.push({
      n: tags.name || '',
      t: tags.highway,
      w: ROADW[tags.highway],
      c: CAR_ROADS.has(tags.highway) && tags.access !== 'private' ? 1 : 0,
      p: el.geometry.map(g => toXZ(g.lat, g.lon)),
    });
  }
}

// green spaces + street trees (optional second extract)
const greens = [];
const trees = [];
try {
  const g = JSON.parse(fs.readFileSync(__dirname + '/../data/osm_green.json', 'utf8'));
  for (const el of g.elements) {
    if (el.type === 'way' && el.geometry && el.geometry.length >= 4) {
      const p = el.geometry.map(q => toXZ(q.lat, q.lon));
      if (p.length > 1 && p[0][0] === p[p.length - 1][0] && p[0][1] === p[p.length - 1][1]) p.pop();
      greens.push({ n: (el.tags && el.tags.name) || '', p });
    } else if (el.type === 'node') {
      trees.push(toXZ(el.lat, el.lon));
    }
  }
} catch (e) { /* no green extract present */ }

const out = { origin: { lat: LAT0, lon: LON0 }, roads, buildings, greens, trees };
fs.writeFileSync(__dirname + '/../data/london.json', JSON.stringify(out));
console.log(`baked: ${roads.length} roads (${roads.filter(r => r.c).length} drivable), ${buildings.length} buildings`);
const named = [...new Set(roads.map(r => r.n).filter(Boolean))];
console.log('streets include:', named.slice(0, 15).join(', '));
