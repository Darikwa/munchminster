// Builds the 3D city of Soho from baked OpenStreetMap data.
// Realism pass: brick-course facades, ground-floor shopfronts, double-sided
// walls (OSM footprints can self-intersect — no more "open backs"), kerbs,
// double yellow lines, textured tarmac, sky dome, real parks + street trees.
import * as THREE from 'three';
import { triangulate, polygonArea, SpatialHash, StreetGraph, segClosest, pointInPolygon } from './geo.js';

// ---------- procedural textures ----------
function canvasTex(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

// One facade tile = 3.6m wide x 3.3m tall (one window bay, one storey)
function facadeTexture(v) {
  return canvasTex(512, 512, (g) => {
    // mortar base
    g.fillStyle = v.mortar; g.fillRect(0, 0, 512, 512);
    if (v.style === 'brick') {
      const courseH = 512 / 24, brickW = 512 / 6;
      for (let r = 0; r < 24; r++) {
        const off = (r % 2) * brickW / 2;
        for (let b = -1; b < 7; b++) {
          const jx = (Math.sin(r * 37 + b * 91) * 1.5);
          g.fillStyle = Math.random() < 0.12 ? v.brickAlt : v.brick;
          g.fillRect(off + b * brickW + 2 + jx, r * courseH + 2, brickW - 4, courseH - 3);
        }
      }
    } else if (v.style === 'stone') {
      const courseH = 512 / 8, blockW = 512 / 3;
      for (let r = 0; r < 8; r++) {
        const off = (r % 2) * blockW / 2;
        for (let b = -1; b < 4; b++) {
          g.fillStyle = Math.random() < 0.2 ? v.brickAlt : v.brick;
          g.fillRect(off + b * blockW + 3, r * courseH + 3, blockW - 6, courseH - 5);
        }
      }
    } else { // stucco — smooth painted render with weathering
      g.fillStyle = v.brick; g.fillRect(0, 0, 512, 512);
      g.globalAlpha = 0.08;
      for (let i = 0; i < 260; i++) {
        g.fillStyle = Math.random() < 0.5 ? '#000' : '#fff';
        g.fillRect(Math.random() * 512, Math.random() * 512, 3 + Math.random() * 22, 2 + Math.random() * 8);
      }
      g.globalAlpha = 1;
      // floor band line
      g.fillStyle = 'rgba(0,0,0,0.10)'; g.fillRect(0, 502, 512, 10);
    }
    // window: recess, frame, sashes, sill, lintel
    const wx = 168, wy = 118, ww = 176, wh = 250;
    g.fillStyle = 'rgba(0,0,0,0.28)'; g.fillRect(wx - 14, wy - 14, ww + 28, wh + 28); // reveal shadow
    // lintel + sill
    g.fillStyle = v.dress; g.fillRect(wx - 22, wy - 34, ww + 44, 24);
    g.fillStyle = v.dress; g.fillRect(wx - 26, wy + wh + 10, ww + 52, 18);
    g.fillStyle = 'rgba(0,0,0,0.18)'; g.fillRect(wx - 26, wy + wh + 26, ww + 52, 6);
    // glass with sky reflection gradient
    const lit = Math.random() < v.lit;
    const gr = g.createLinearGradient(wx, wy, wx + ww * 0.6, wy + wh);
    if (lit) { gr.addColorStop(0, '#ffedb8'); gr.addColorStop(0.6, '#e8bc6a'); gr.addColorStop(1, '#b98a3c'); }
    else { gr.addColorStop(0, '#b8cfdd'); gr.addColorStop(0.45, '#8aa7ba'); gr.addColorStop(1, '#4f6474'); }
    g.fillStyle = gr; g.fillRect(wx, wy, ww, wh);
    g.strokeStyle = 'rgba(255,255,255,0.35)'; g.lineWidth = 3;
    g.beginPath(); g.moveTo(wx + 8, wy + wh * 0.35); g.lineTo(wx + ww * 0.5, wy + 8); g.stroke();
    // sash frames
    g.strokeStyle = v.frame; g.lineWidth = 12; g.strokeRect(wx, wy, ww, wh);
    g.lineWidth = 8;
    g.beginPath(); g.moveTo(wx, wy + wh / 2); g.lineTo(wx + ww, wy + wh / 2); g.stroke();
    g.lineWidth = 5;
    g.beginPath();
    g.moveTo(wx + ww / 2, wy); g.lineTo(wx + ww / 2, wy + wh);
    g.moveTo(wx, wy + wh * 0.25); g.lineTo(wx + ww, wy + wh * 0.25);
    g.moveTo(wx, wy + wh * 0.75); g.lineTo(wx + ww, wy + wh * 0.75);
    g.stroke();
  });
}

// One shopfront tile = 4.5m wide x 4.2m tall (fascia, glazing, stall riser, door)
function shopfrontTexture(fascia, awning) {
  return canvasTex(512, 512, (g) => {
    // upper wall above fascia
    g.fillStyle = '#3a3a3e'; g.fillRect(0, 0, 512, 60);
    // fascia board
    g.fillStyle = fascia; g.fillRect(0, 60, 512, 92);
    g.fillStyle = 'rgba(255,255,255,0.85)';
    // sign: abstract lettering marks (no readable brand)
    for (let i = 0; i < 6; i++) {
      const x = 70 + i * 66 + Math.random() * 10;
      g.fillRect(x, 88 + Math.random() * 6, 34 + Math.random() * 14, 8);
      g.fillRect(x + 4, 100, 22, 6);
    }
    g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(0, 144, 512, 8);
    if (awning) { // striped awning band
      for (let x = 0; x < 512; x += 64) {
        g.fillStyle = x % 128 ? '#efe8d8' : fascia;
        g.fillRect(x, 152, 64, 46);
      }
      g.fillStyle = 'rgba(0,0,0,0.2)'; g.fillRect(0, 192, 512, 6);
    }
    const glassTop = awning ? 198 : 152;
    // pilasters
    g.fillStyle = '#2c2c30'; g.fillRect(0, 60, 26, 452); g.fillRect(486, 60, 26, 452);
    // glazing
    const gr = g.createLinearGradient(0, glassTop, 300, 512);
    gr.addColorStop(0, '#cfe0e8'); gr.addColorStop(0.5, '#93aebc'); gr.addColorStop(1, '#3f5260');
    g.fillStyle = gr; g.fillRect(26, glassTop, 340, 512 - glassTop - 70);
    // interior warm glow patches
    g.fillStyle = 'rgba(255,220,150,0.5)';
    g.fillRect(60, glassTop + 60, 90, 120); g.fillRect(200, glassTop + 80, 110, 100);
    // mullions
    g.fillStyle = '#22262a';
    g.fillRect(26, glassTop, 340, 10);
    g.fillRect(180, glassTop, 12, 512 - glassTop - 70);
    // door (right side)
    g.fillStyle = '#20242a'; g.fillRect(376, glassTop, 100, 512 - glassTop - 34);
    g.fillStyle = '#8fa6b4'; g.fillRect(392, glassTop + 24, 68, 200);
    g.fillStyle = '#c8b25a'; g.fillRect(452, glassTop + 240, 10, 26); // handle
    // stall riser
    g.fillStyle = '#2e3236'; g.fillRect(26, 442, 340, 70);
    g.fillStyle = 'rgba(255,255,255,0.06)'; g.fillRect(26, 442, 340, 8);
  });
}

function asphaltTexture() {
  return canvasTex(256, 256, (g) => {
    g.fillStyle = '#37393e'; g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 1400; i++) {
      const v = 40 + Math.random() * 40;
      g.fillStyle = `rgba(${v},${v},${v + 4},${0.25 + Math.random() * 0.3})`;
      g.fillRect(Math.random() * 256, Math.random() * 256, 1.6, 1.6);
    }
    // wear patches + cracks
    g.strokeStyle = 'rgba(20,20,22,0.35)'; g.lineWidth = 1;
    for (let i = 0; i < 5; i++) {
      g.beginPath();
      let x = Math.random() * 256, y = Math.random() * 256;
      g.moveTo(x, y);
      for (let s = 0; s < 5; s++) { x += Math.random() * 40 - 20; y += Math.random() * 40 - 20; g.lineTo(x, y); }
      g.stroke();
    }
  });
}

function pavementTexture() {
  return canvasTex(256, 256, (g) => {
    g.fillStyle = '#84817a'; g.fillRect(0, 0, 256, 256);
    // paving slabs
    for (let y = 0; y < 4; y++) {
      for (let x = 0; x < 4; x++) {
        const v = 128 + Math.floor(Math.random() * 24) - 12;
        g.fillStyle = `rgb(${v},${v - 2},${v - 8})`;
        g.fillRect(x * 64 + 2, y * 64 + 2, 60, 60);
      }
    }
    g.fillStyle = 'rgba(40,40,40,0.35)';
    for (let i = 0; i <= 4; i++) { g.fillRect(i * 64, 0, 2, 256); g.fillRect(0, i * 64, 256, 2); }
  });
}

function grassTexture() {
  return canvasTex(256, 256, (g) => {
    g.fillStyle = '#4f7a3e'; g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 1600; i++) {
      const gr = 90 + Math.random() * 70;
      g.fillStyle = `rgba(${gr * 0.55},${gr},${gr * 0.42},0.5)`;
      g.fillRect(Math.random() * 256, Math.random() * 256, 2, 3);
    }
  });
}

function skyTexture() {
  return canvasTex(64, 512, (g) => {
    const gr = g.createLinearGradient(0, 0, 0, 512);
    gr.addColorStop(0, '#3f6fb5');
    gr.addColorStop(0.4, '#7ba3d4');
    gr.addColorStop(0.72, '#c9d8e8');
    gr.addColorStop(0.85, '#e8e4d8');
    gr.addColorStop(1, '#d8d2c4');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 512);
  });
}

const FACADES = [
  { style: 'brick', mortar: '#b3a68f', brick: '#a7793f', brickAlt: '#8a6234', dress: '#ddd5c2', frame: '#f2efe6', lit: 0.22 }, // london stock
  { style: 'brick', mortar: '#c2b4a4', brick: '#9e3f30', brickAlt: '#7e2f24', dress: '#e5dcc6', frame: '#efece2', lit: 0.2 },  // red brick
  { style: 'stucco', mortar: '#ddd6c6', brick: '#ded5c0', brickAlt: '#c9bfa8', dress: '#cfc6b0', frame: '#5a5f66', lit: 0.28 }, // cream stucco
  { style: 'stone', mortar: '#8f9296', brick: '#a8abae', brickAlt: '#97999c', dress: '#c2c4c6', frame: '#3f444b', lit: 0.24 }, // portland stone
  { style: 'brick', mortar: '#4a4e55', brick: '#5b6069', brickAlt: '#4d525b', dress: '#787d86', frame: '#23262b', lit: 0.4 },  // dark modern
];
const SHOPS = [
  { fascia: '#1d4d3b', awning: false }, // racing green
  { fascia: '#7a1f24', awning: true },  // oxblood + awning
  { fascia: '#1e2a4a', awning: false }, // navy
  { fascia: '#17181c', awning: true },  // black + awning
];

// ---------- merged-geometry helpers ----------
class GeoBatch {
  constructor() { this.pos = []; this.nor = []; this.uv = []; }
  quad(ax, ay, az, bx, by, bz, cx, cy, cz, dx, dy, dz, u0, v0, u1, v1) {
    const nx1 = (by - ay) * (cz - az) - (bz - az) * (cy - ay);
    const ny1 = (bz - az) * (cx - ax) - (bx - ax) * (cz - az);
    const nz1 = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    const l = Math.hypot(nx1, ny1, nz1) || 1;
    const nx = nx1 / l, ny = ny1 / l, nz = nz1 / l;
    this.pos.push(ax, ay, az, bx, by, bz, cx, cy, cz, ax, ay, az, cx, cy, cz, dx, dy, dz);
    for (let i = 0; i < 6; i++) this.nor.push(nx, ny, nz);
    this.uv.push(u0, v0, u1, v0, u1, v1, u0, v0, u1, v1, u0, v1);
  }
  tri(ax, ay, az, bx, by, bz, cx, cy, cz, ny = 1) {
    this.pos.push(ax, ay, az, bx, by, bz, cx, cy, cz);
    for (let i = 0; i < 3; i++) { this.nor.push(0, ny, 0); this.uv.push(ax / 8, az / 8, bx / 8, bz / 8, cx / 8, cz / 8); }
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    return g;
  }
}

function ribbonInto(batch, pts, width, y, vScale = 4) {
  for (let i = 0; i < pts.length - 1; i++) {
    const [x1, z1] = pts[i], [x2, z2] = pts[i + 1];
    const dx = x2 - x1, dz = z2 - z1;
    const len = Math.hypot(dx, dz) || 1;
    const nx = -dz / len * width / 2, nz = dx / len * width / 2;
    batch.quad(
      x1 + nx, y, z1 + nz, x1 - nx, y, z1 - nz,
      x2 - nx, y, z2 - nz, x2 + nx, y, z2 + nz,
      0, 0, 1, len / vScale);
  }
}

// thin strip offset to one side of a polyline (kerbs, yellow lines)
function offsetStripInto(batch, pts, offset, width, y) {
  for (let i = 0; i < pts.length - 1; i++) {
    const [x1, z1] = pts[i], [x2, z2] = pts[i + 1];
    const dx = x2 - x1, dz = z2 - z1;
    const len = Math.hypot(dx, dz) || 1;
    const px = -dz / len, pz = dx / len;
    const ox = px * offset, oz = pz * offset;
    const wx = px * width / 2, wz = pz * width / 2;
    batch.quad(
      x1 + ox - wx, y, z1 + oz - wz, x1 + ox + wx, y, z1 + oz + wz,
      x2 + ox + wx, y, z2 + oz + wz, x2 + ox - wx, y, z2 + oz - wz,
      0, 0, 1, 1);
  }
}

export class World {
  constructor(data) {
    this.data = data;
    this.group = new THREE.Group();
    this.buildingHash = new SpatialHash(30);
    this.buildings = data.buildings;
    this.graph = new StreetGraph();
    this.carRoads = [];
    this.roofTops = [];

    this._buildLighting();
    this._buildSky();
    this._buildGround();
    this._buildRoads();
    this._buildGreens();
    this._buildBuildings();
    this._buildProps();
  }

  _buildLighting() {
    const hemi = new THREE.HemisphereLight(0xd8e8ff, 0x7a7461, 1.5);
    this.hemi = hemi;
    this.sunVec = { x: -120, y: 180, z: -80 };
    this.group.add(hemi);
    const sun = new THREE.DirectionalLight(0xfff2dd, 1.8);
    sun.position.set(-120, 180, -80);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.near = 20; sun.shadow.camera.far = 500;
    const s = 120;
    sun.shadow.camera.left = -s; sun.shadow.camera.right = s;
    sun.shadow.camera.top = s; sun.shadow.camera.bottom = -s;
    sun.shadow.bias = -0.0006;
    this.sun = sun;
    this.sunTarget = new THREE.Object3D();
    this.group.add(sun, this.sunTarget);
    sun.target = this.sunTarget;
    const amb = new THREE.AmbientLight(0x525f78, 0.85);
    this.amb = amb;
    this.group.add(amb);
  }

  _buildSky() {
    const geo = new THREE.SphereGeometry(760, 24, 16);
    const mat = new THREE.MeshBasicMaterial({ map: skyTexture(), side: THREE.BackSide, fog: false });
    this.sky = new THREE.Mesh(geo, mat);
    this.group.add(this.sky);
  }

  updateSun(px, pz) {
    // the clock steers sunVec through the day; default is late morning
    this.sun.position.set(px + this.sunVec.x, this.sunVec.y, pz + this.sunVec.z);
    this.sunTarget.position.set(px, 0, pz);
    this.sky.position.set(px, 0, pz);
  }

  _buildGround() {
    const geo = new THREE.PlaneGeometry(1600, 1600);
    const tex = pavementTexture();
    tex.repeat.set(420, 420);
    const mat = new THREE.MeshStandardMaterial({ color: 0xd8d4cb, map: tex, roughness: 1 });
    const m = new THREE.Mesh(geo, mat);
    m.rotation.x = -Math.PI / 2;
    m.position.y = -0.05;
    m.receiveShadow = true;
    this.group.add(m);
  }

  _buildRoads() {
    const roadBatch = new GeoBatch();
    const paveBatch = new GeoBatch();
    const markBatch = new GeoBatch();
    const kerbBatch = new GeoBatch();
    const yellowBatch = new GeoBatch();

    for (const r of this.data.roads) {
      const pts = r.p;
      this.graph.addPolyline(pts);
      if (r.c) this.carRoads.push(r);
      const paveW = r.w + (r.c ? 4.5 : 2.5);
      ribbonInto(paveBatch, pts, paveW, 0.03, 2.2);
      ribbonInto(roadBatch, pts, r.w, 0.06);
      // kerb stones both sides of carriageways
      if (r.c) {
        offsetStripInto(kerbBatch, pts, r.w / 2 + 0.14, 0.3, 0.075);
        offsetStripInto(kerbBatch, pts, -(r.w / 2 + 0.14), 0.3, 0.075);
        // double yellows — Westminster's finest
        for (const side of [1, -1]) {
          offsetStripInto(yellowBatch, pts, side * (r.w / 2 - 0.35), 0.09, 0.085);
          offsetStripInto(yellowBatch, pts, side * (r.w / 2 - 0.55), 0.09, 0.085);
        }
      }
      if (r.c && r.w >= 6) {
        for (let i = 0; i < pts.length - 1; i++) {
          const [x1, z1] = pts[i], [x2, z2] = pts[i + 1];
          const len = Math.hypot(x2 - x1, z2 - z1);
          const ux = (x2 - x1) / len, uz = (z2 - z1) / len;
          const nx = -uz * 0.1, nz = ux * 0.1;
          for (let d = 1.5; d + 2 < len; d += 7) {
            const sx = x1 + ux * d, sz = z1 + uz * d;
            const ex = x1 + ux * (d + 2.2), ez = z1 + uz * (d + 2.2);
            markBatch.quad(sx + nx, 0.09, sz + nz, sx - nx, 0.09, sz - nz, ex - nx, 0.09, ez - nz, ex + nx, 0.09, ez + nz, 0, 0, 1, 1);
          }
        }
      }
    }

    const paveTex = pavementTexture();
    const pave = new THREE.Mesh(paveBatch.build(), new THREE.MeshStandardMaterial({ map: paveTex, color: 0xd0cdc5, roughness: 0.95 }));
    pave.receiveShadow = true;
    const roadTex = asphaltTexture();
    const road = new THREE.Mesh(roadBatch.build(), new THREE.MeshStandardMaterial({ map: roadTex, color: 0x9aa0a8, roughness: 0.92 }));
    road.receiveShadow = true;
    const marks = new THREE.Mesh(markBatch.build(), new THREE.MeshBasicMaterial({ color: 0xcfcfc8 }));
    const kerbs = new THREE.Mesh(kerbBatch.build(), new THREE.MeshStandardMaterial({ color: 0xb5b2aa, roughness: 0.8 }));
    kerbs.receiveShadow = true;
    const yellows = new THREE.Mesh(yellowBatch.build(), new THREE.MeshBasicMaterial({ color: 0xd8b93a }));
    this.group.add(pave, road, marks, kerbs, yellows);
  }

  _buildGreens() {
    if (!this.data.greens) return;
    const batch = new GeoBatch();
    for (const gr of this.data.greens) {
      const p = [...gr.p];
      if (polygonArea(p) < 0) p.reverse();
      const tris = triangulate(p);
      for (let i = 0; i < tris.length; i += 3) {
        const a = p[tris[i]], b = p[tris[i + 1]], c = p[tris[i + 2]];
        batch.tri(a[0], 0.05, a[1], b[0], 0.05, b[1], c[0], 0.05, c[1]);
      }
    }
    const tex = grassTexture();
    const mesh = new THREE.Mesh(batch.build(), new THREE.MeshStandardMaterial({ map: tex, color: 0x86a86f, roughness: 1 }));
    mesh.receiveShadow = true;
    this.group.add(mesh);
    this.greenPolys = this.data.greens.map(g => g.p);
  }

  _buildBuildings() {
    const wallBatches = FACADES.map(() => new GeoBatch());
    const shopBatches = SHOPS.map(() => new GeoBatch());
    const roofBatches = [new GeoBatch(), new GeoBatch()];
    const SHOP_H = 4.2;

    this.buildings.forEach((b, bi) => {
      const p = b.p;
      if (polygonArea(p) < 0) p.reverse();
      let minX = 1e9, minZ = 1e9, maxX = -1e9, maxZ = -1e9;
      for (const [x, z] of p) { minX = Math.min(minX, x); minZ = Math.min(minZ, z); maxX = Math.max(maxX, x); maxZ = Math.max(maxZ, z); }
      b.bbox = [minX, minZ, maxX, maxZ];
      b.cx = (minX + maxX) / 2; b.cz = (minZ + maxZ) / 2;
      this.buildingHash.insertBBox(minX - 2, minZ - 2, maxX + 2, maxZ + 2, bi);

      const batch = wallBatches[bi % FACADES.length];
      const h = b.h;
      const shopHere = h > SHOP_H + 2.5; // taller buildings get street-level shopfronts
      const shopBatch = shopBatches[bi % SHOPS.length];

      for (let i = 0; i < p.length; i++) {
        const [x1, z1] = p[i], [x2, z2] = p[(i + 1) % p.length];
        const len = Math.hypot(x2 - x1, z2 - z1);
        if (len < 0.3) continue;
        if (shopHere && len > 3.5) {
          // ground floor: shopfront band
          const units = Math.max(1, Math.round(len / 4.5));
          shopBatch.quad(x1, 0, z1, x2, 0, z2, x2, SHOP_H, z2, x1, SHOP_H, z1, 0, 0, units, 1);
          // upper floors: facade
          const floors = Math.max(1, Math.round((h - SHOP_H) / 3.3));
          const tiles = Math.max(1, Math.round(len / 3.6));
          batch.quad(x1, SHOP_H, z1, x2, SHOP_H, z2, x2, h, z2, x1, h, z1, 0, 0, tiles, floors);
        } else {
          const floors = Math.max(1, Math.round(h / 3.3));
          const tiles = Math.max(1, Math.round(len / 3.6));
          batch.quad(x1, 0, z1, x2, 0, z2, x2, h, z2, x1, h, z1, 0, 0, tiles, floors);
        }
      }
      const tris = triangulate(p);
      const rb = roofBatches[bi % 2];
      for (let i = 0; i < tris.length; i += 3) {
        const a = p[tris[i]], b2 = p[tris[i + 1]], c = p[tris[i + 2]];
        rb.tri(a[0], h, a[1], b2[0], h, b2[1], c[0], h, c[1]);
      }
      if (h >= 14 && Math.abs(polygonArea(p)) > 80) this.roofTops.push(bi);
    });

    // DoubleSide everywhere: self-intersecting OSM footprints wind some walls
    // inward — single-sided rendering is what made buildings look "open at the back"
    wallBatches.forEach((batch, i) => {
      const tex = facadeTexture(FACADES[i]);
      const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.92, side: THREE.DoubleSide });
      const mesh = new THREE.Mesh(batch.build(), mat);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.group.add(mesh);
    });
    shopBatches.forEach((batch, i) => {
      const tex = shopfrontTexture(SHOPS[i].fascia, SHOPS[i].awning);
      const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6, side: THREE.DoubleSide });
      const mesh = new THREE.Mesh(batch.build(), mat);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.group.add(mesh);
    });
    const roofMats = [0x4a4642, 0x5c544c];
    roofBatches.forEach((rb, i) => {
      const roof = new THREE.Mesh(rb.build(), new THREE.MeshStandardMaterial({ color: roofMats[i], roughness: 1, side: THREE.DoubleSide }));
      roof.receiveShadow = true; roof.castShadow = true;
      this.group.add(roof);
    });
  }

  _buildProps() {
    const nodes = this.graph.nodes;
    const m4 = new THREE.Matrix4();

    // street lamps
    const lampGeo = new THREE.CylinderGeometry(0.07, 0.1, 5.4, 6);
    const lampMat = new THREE.MeshStandardMaterial({ color: 0x22262b, roughness: 0.6, metalness: 0.5 });
    const headGeo = new THREE.SphereGeometry(0.28, 8, 8);
    const headMat = new THREE.MeshStandardMaterial({ color: 0xfff1c4, emissive: 0xffdf9e, emissiveIntensity: 0.9 });
    this.lampHeadMat = headMat; // the clock turns these up after dark
    const lampCount = Math.min(160, Math.floor(nodes.length / 14));
    const lamps = new THREE.InstancedMesh(lampGeo, lampMat, lampCount);
    const heads = new THREE.InstancedMesh(headGeo, headMat, lampCount);
    let li = 0;
    for (let i = 0; i < nodes.length && li < lampCount; i += 14) {
      const n = nodes[i];
      m4.setPosition(n.x + 2.2, 2.7, n.z + 2.2);
      lamps.setMatrixAt(li, m4);
      m4.setPosition(n.x + 2.2, 5.5, n.z + 2.2);
      heads.setMatrixAt(li, m4);
      li++;
    }
    lamps.castShadow = true;
    this.group.add(lamps, heads);

    // K2 phone boxes
    const boxGeo = new THREE.BoxGeometry(1.05, 2.5, 1.05);
    const boxMat = new THREE.MeshStandardMaterial({ color: 0xc41e25, roughness: 0.5 });
    const capGeo = new THREE.BoxGeometry(1.15, 0.25, 1.15);
    const boxes = new THREE.InstancedMesh(boxGeo, boxMat, 14);
    const caps = new THREE.InstancedMesh(capGeo, boxMat, 14);
    let pi = 0;
    for (let i = 7; i < nodes.length && pi < 14; i += Math.floor(nodes.length / 14)) {
      const n = nodes[i];
      m4.setPosition(n.x - 2.5, 1.25, n.z - 2.5);
      boxes.setMatrixAt(pi, m4);
      m4.setPosition(n.x - 2.5, 2.6, n.z - 2.5);
      caps.setMatrixAt(pi, m4);
      pi++;
    }
    boxes.castShadow = true;
    this.group.add(boxes, caps);

    // trees: real surveyed street trees + extras scattered in the parks
    const spots = (this.data.trees || []).map(t => [t[0], t[1]]);
    if (this.greenPolys) {
      for (const poly of this.greenPolys) {
        let minX = 1e9, minZ = 1e9, maxX = -1e9, maxZ = -1e9;
        for (const [x, z] of poly) { minX = Math.min(minX, x); minZ = Math.min(minZ, z); maxX = Math.max(maxX, x); maxZ = Math.max(maxZ, z); }
        let placed = 0, tries = 0;
        const want = Math.min(14, Math.floor(Math.abs(polygonArea(poly)) / 260));
        while (placed < want && tries++ < 80) {
          const x = minX + Math.random() * (maxX - minX);
          const z = minZ + Math.random() * (maxZ - minZ);
          if (pointInPolygon(x, z, poly)) { spots.push([x, z]); placed++; }
        }
      }
    }
    const trunkGeo = new THREE.CylinderGeometry(0.16, 0.24, 3.0, 6);
    trunkGeo.translate(0, 1.5, 0);
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5a4632, roughness: 1 });
    const canGeo = new THREE.SphereGeometry(2.1, 9, 7);
    canGeo.scale(1, 0.82, 1);
    canGeo.translate(0, 4.1, 0);
    const canMat = new THREE.MeshStandardMaterial({ color: 0x55803f, roughness: 1 });
    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, spots.length);
    const cans = new THREE.InstancedMesh(canGeo, canMat, spots.length);
    const q = new THREE.Quaternion(), v = new THREE.Vector3(), sc = new THREE.Vector3();
    spots.forEach(([x, z], i) => {
      const s = 0.8 + ((i * 137) % 100) / 100 * 0.7;
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), (i * 197) % 628 / 100);
      v.set(x, 0, z);
      sc.set(s, s * (0.9 + ((i * 61) % 40) / 100), s);
      m4.compose(v, q, sc);
      trunks.setMatrixAt(i, m4);
      cans.setMatrixAt(i, m4);
    });
    trunks.castShadow = true;
    cans.castShadow = true;
    this.group.add(trunks, cans);
    this.treeSpots = spots;
  }

  // ---------- physics queries (unchanged API) ----------
  buildingAt(x, z) {
    for (const bi of this.buildingHash.query(x, z)) {
      const b = this.buildings[bi];
      const [minX, minZ, maxX, maxZ] = b.bbox;
      if (x < minX || x > maxX || z < minZ || z > maxZ) continue;
      if (pointInPolygon(x, z, b.p)) return bi;
    }
    return -1;
  }

  collide(x, z, radius = 0.45) {
    let hit = false, wallNX = 0, wallNZ = 0, hitBi = -1;
    for (let iter = 0; iter < 2; iter++) {
      const bi = this.buildingAt(x, z);
      let bestD = radius, bestPX = 0, bestPZ = 0, edgeBi = -1;
      if (bi >= 0) {
        const b = this.buildings[bi];
        let bd = Infinity, bpx = 0, bpz = 0;
        for (let i = 0; i < b.p.length; i++) {
          const [x1, z1] = b.p[i], [x2, z2] = b.p[(i + 1) % b.p.length];
          const s = segClosest(x, z, x1, z1, x2, z2);
          if (s.d < bd) { bd = s.d; bpx = s.px; bpz = s.pz; }
        }
        const ux = (bpx - x) / (bd || 1e-6), uz = (bpz - z) / (bd || 1e-6);
        x = bpx + ux * radius; z = bpz + uz * radius;
        hit = true; wallNX = ux; wallNZ = uz; hitBi = bi;
        continue;
      }
      for (const cbi of this.buildingHash.queryRadius(x, z, radius + 1)) {
        const b = this.buildings[cbi];
        for (let i = 0; i < b.p.length; i++) {
          const [x1, z1] = b.p[i], [x2, z2] = b.p[(i + 1) % b.p.length];
          const s = segClosest(x, z, x1, z1, x2, z2);
          if (s.d < bestD) { bestD = s.d; bestPX = s.px; bestPZ = s.pz; edgeBi = cbi; }
        }
      }
      if (edgeBi >= 0) {
        const ux = (x - bestPX) / (bestD || 1e-6), uz = (z - bestPZ) / (bestD || 1e-6);
        x = bestPX + ux * radius; z = bestPZ + uz * radius;
        hit = true; wallNX = -ux; wallNZ = -uz; hitBi = edgeBi;
      }
      break;
    }
    return { x, z, hit, wallNX, wallNZ, bi: hitBi };
  }

  // Nearest guaranteed-walkable point: spiral out until clear of all buildings.
  // Rescue hatch for anyone wedged where overlapping footprints meet.
  freeSpot(x, z) {
    if (this.buildingAt(x, z) < 0) return { x, z };
    for (let r = 1.2; r <= 18; r += 1.4) {
      for (let a = 0; a < 12; a++) {
        const ang = (a / 12) * Math.PI * 2 + r;
        const sx = x + Math.cos(ang) * r, sz = z + Math.sin(ang) * r;
        if (this.buildingAt(sx, sz) < 0) return { x: sx, z: sz };
      }
    }
    const n = this.graph.nodes[this.graph.nearest(x, z)];
    return { x: n.x, z: n.z };
  }

  // heading (radians) of the nearest road segment — for spawning cars
  // pointing along the street rather than nose-first into a shopfront
  nearestRoadDir(x, z) {
    let best = 0, bd = Infinity;
    for (const r of this.data.roads) {
      for (let i = 0; i < r.p.length - 1; i++) {
        const s = segClosest(x, z, r.p[i][0], r.p[i][1], r.p[i + 1][0], r.p[i + 1][1]);
        if (s.d < bd) {
          bd = s.d;
          best = Math.atan2(r.p[i + 1][0] - r.p[i][0], r.p[i + 1][1] - r.p[i][1]);
        }
      }
    }
    return best;
  }

  nearestStreetName(x, z) {
    let best = '', bd = 45 * 45;
    for (const r of this.data.roads) {
      if (!r.n) continue;
      for (let i = 0; i < r.p.length - 1; i++) {
        const s = segClosest(x, z, r.p[i][0], r.p[i][1], r.p[i + 1][0], r.p[i + 1][1]);
        const d2 = s.d * s.d;
        if (d2 < bd) { bd = d2; best = r.n; }
      }
    }
    return best;
  }
}
