// Builds the 3D city of Soho from baked OpenStreetMap data:
// merged building meshes with tiled facade windows, road ribbons with markings,
// pavements, props (lamps, phone boxes), lighting, sky and fog.
import * as THREE from 'three';
import { triangulate, polygonArea, SpatialHash, StreetGraph, segClosest, pointInPolygon } from './geo.js';

// ---------- facade textures (procedural canvas) ----------
function facadeTexture({ base, brick, winLit }) {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = base; g.fillRect(0, 0, 256, 256);
  // subtle brick noise
  g.globalAlpha = 0.18;
  for (let i = 0; i < 300; i++) {
    g.fillStyle = Math.random() < 0.5 ? brick : '#00000022';
    g.fillRect(Math.random() * 256, Math.random() * 256, 14, 4);
  }
  g.globalAlpha = 1;
  // one window per tile, tile mapped to ~3.6m x 3.3m of wall
  const wx = 88, wy = 64, ww = 80, wh = 116;
  g.fillStyle = '#1c2733';
  g.fillRect(wx - 8, wy - 8, ww + 16, wh + 16); // frame recess
  const lit = Math.random() < winLit;
  const grad = g.createLinearGradient(wx, wy, wx + ww, wy + wh);
  if (lit) { grad.addColorStop(0, '#ffe9b0'); grad.addColorStop(1, '#c89b4b'); }
  else { grad.addColorStop(0, '#9fb6c8'); grad.addColorStop(1, '#5d7386'); }
  g.fillStyle = grad; g.fillRect(wx, wy, ww, wh);
  // glazing bars
  g.strokeStyle = '#22303d'; g.lineWidth = 6;
  g.strokeRect(wx, wy, ww, wh);
  g.beginPath();
  g.moveTo(wx + ww / 2, wy); g.lineTo(wx + ww / 2, wy + wh);
  g.moveTo(wx, wy + wh / 2); g.lineTo(wx + ww, wy + wh / 2);
  g.stroke();
  // sill
  g.fillStyle = '#d8d2c4'; g.fillRect(wx - 12, wy + wh + 8, ww + 24, 10);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

const FACADES = [
  { base: '#8a6a52', brick: '#6d4f3a', winLit: 0.25 }, // london stock brick
  { base: '#b04a3a', brick: '#8c352a', winLit: 0.2 },  // red brick
  { base: '#d9d0bd', brick: '#b8ae98', winLit: 0.3 },  // cream stucco
  { base: '#9aa0a6', brick: '#7c8288', winLit: 0.25 }, // portland stone grey
  { base: '#5d6672', brick: '#464e58', winLit: 0.4 },  // dark modern
];

// ---------- merged-geometry helpers ----------
class GeoBatch {
  constructor() { this.pos = []; this.nor = []; this.uv = []; }
  quad(ax, ay, az, bx, by, bz, cx, cy, cz, dx, dy, dz, u0, v0, u1, v1) {
    // two triangles a-b-c, a-c-d ; normal from edge cross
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
    for (let i = 0; i < 3; i++) { this.nor.push(0, ny, 0); this.uv.push(0, 0, 0, 0, 0, 0); }
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    return g;
  }
}

function ribbonGeometry(pts, width, y) {
  // triangle-strip style ribbon along a polyline
  const batch = new GeoBatch();
  for (let i = 0; i < pts.length - 1; i++) {
    const [x1, z1] = pts[i], [x2, z2] = pts[i + 1];
    const dx = x2 - x1, dz = z2 - z1;
    const len = Math.hypot(dx, dz) || 1;
    const nx = -dz / len * width / 2, nz = dx / len * width / 2;
    batch.quad(
      x1 + nx, y, z1 + nz, x1 - nx, y, z1 - nz,
      x2 - nx, y, z2 - nz, x2 + nx, y, z2 + nz,
      0, 0, 1, len / 4);
  }
  return batch;
}

export class World {
  constructor(data) {
    this.data = data;
    this.group = new THREE.Group();
    this.buildingHash = new SpatialHash(30);
    this.buildings = data.buildings; // [{h, n, p}]
    this.graph = new StreetGraph();
    this.carRoads = [];
    this.roofTops = [];

    this._buildLighting();
    this._buildGround();
    this._buildRoads();
    this._buildBuildings();
    this._buildProps();
  }

  _buildLighting() {
    const hemi = new THREE.HemisphereLight(0xd8e8ff, 0x7a7461, 1.5);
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
    this.group.add(amb);
  }

  updateSun(px, pz) {
    // keep the shadow frustum centred on the player so shadows stay crisp
    this.sun.position.set(px - 120, 180, pz - 80);
    this.sunTarget.position.set(px, 0, pz);
  }

  _buildGround() {
    const geo = new THREE.PlaneGeometry(1600, 1600);
    const mat = new THREE.MeshStandardMaterial({ color: 0x5c6068, roughness: 1 });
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

    for (const r of this.data.roads) {
      const pts = r.p;
      this.graph.addPolyline(pts);
      if (r.c) this.carRoads.push(r);
      // pavement under-ribbon then asphalt
      const paveW = r.w + (r.c ? 4.5 : 2.5);
      const pb = ribbonGeometry(pts, paveW, 0.03);
      paveBatch.pos.push(...pb.pos); paveBatch.nor.push(...pb.nor); paveBatch.uv.push(...pb.uv);
      const rb = ribbonGeometry(pts, r.w, 0.06);
      roadBatch.pos.push(...rb.pos); roadBatch.nor.push(...rb.nor); roadBatch.uv.push(...rb.uv);
      // centre dashes on drivable roads
      if (r.c && r.w >= 6) {
        for (let i = 0; i < pts.length - 1; i++) {
          const [x1, z1] = pts[i], [x2, z2] = pts[i + 1];
          const len = Math.hypot(x2 - x1, z2 - z1);
          const ux = (x2 - x1) / len, uz = (z2 - z1) / len;
          const nx = -uz * 0.12, nz = ux * 0.12;
          for (let d = 1.5; d + 2 < len; d += 6) {
            const sx = x1 + ux * d, sz = z1 + uz * d;
            const ex = x1 + ux * (d + 2.4), ez = z1 + uz * (d + 2.4);
            markBatch.quad(sx + nx, 0.09, sz + nz, sx - nx, 0.09, sz - nz, ex - nx, 0.09, ez - nz, ex + nx, 0.09, ez + nz, 0, 0, 1, 1);
          }
        }
      }
    }

    const pave = new THREE.Mesh(paveBatch.build(), new THREE.MeshStandardMaterial({ color: 0x8e8b84, roughness: 0.95 }));
    pave.receiveShadow = true;
    const road = new THREE.Mesh(roadBatch.build(), new THREE.MeshStandardMaterial({ color: 0x2e3136, roughness: 0.9 }));
    road.receiveShadow = true;
    const marks = new THREE.Mesh(markBatch.build(), new THREE.MeshBasicMaterial({ color: 0xd8d8d0 }));
    this.group.add(pave, road, marks);
  }

  _buildBuildings() {
    const wallBatches = FACADES.map(() => new GeoBatch());
    const roofBatch = new GeoBatch();

    this.buildings.forEach((b, bi) => {
      const p = b.p;
      // ensure CCW so walls face outward
      if (polygonArea(p) < 0) p.reverse();
      let minX = 1e9, minZ = 1e9, maxX = -1e9, maxZ = -1e9;
      for (const [x, z] of p) { minX = Math.min(minX, x); minZ = Math.min(minZ, z); maxX = Math.max(maxX, x); maxZ = Math.max(maxZ, z); }
      b.bbox = [minX, minZ, maxX, maxZ];
      b.cx = (minX + maxX) / 2; b.cz = (minZ + maxZ) / 2;
      this.buildingHash.insertBBox(minX - 2, minZ - 2, maxX + 2, maxZ + 2, bi);

      const batch = wallBatches[bi % FACADES.length];
      const h = b.h;
      const floors = Math.max(1, Math.round(h / 3.3));
      for (let i = 0; i < p.length; i++) {
        const [x1, z1] = p[i], [x2, z2] = p[(i + 1) % p.length];
        const len = Math.hypot(x2 - x1, z2 - z1);
        if (len < 0.3) continue;
        const tiles = Math.max(1, Math.round(len / 3.6));
        batch.quad(x1, 0, z1, x2, 0, z2, x2, h, z2, x1, h, z1, 0, 0, tiles, floors);
      }
      // roof
      const tris = triangulate(p);
      for (let i = 0; i < tris.length; i += 3) {
        const a = p[tris[i]], b2 = p[tris[i + 1]], c = p[tris[i + 2]];
        roofBatch.tri(a[0], h, a[1], b2[0], h, b2[1], c[0], h, c[1]);
      }
      if (h >= 14 && Math.abs(polygonArea(p)) > 80) this.roofTops.push(bi);
    });

    wallBatches.forEach((batch, i) => {
      const tex = facadeTexture(FACADES[i]);
      const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.92 });
      const mesh = new THREE.Mesh(batch.build(), mat);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.group.add(mesh);
    });
    const roof = new THREE.Mesh(roofBatch.build(), new THREE.MeshStandardMaterial({ color: 0x4a4642, roughness: 1 }));
    roof.receiveShadow = true; roof.castShadow = true;
    this.group.add(roof);
  }

  _buildProps() {
    // street lamps + red phone boxes at a sample of graph nodes, instanced
    const nodes = this.graph.nodes;
    const lampGeo = new THREE.CylinderGeometry(0.07, 0.1, 5.4, 6);
    const lampMat = new THREE.MeshStandardMaterial({ color: 0x22262b, roughness: 0.6, metalness: 0.5 });
    const headGeo = new THREE.SphereGeometry(0.28, 8, 8);
    const headMat = new THREE.MeshStandardMaterial({ color: 0xfff1c4, emissive: 0xffdf9e, emissiveIntensity: 0.9 });
    const lampCount = Math.min(160, Math.floor(nodes.length / 14));
    const lamps = new THREE.InstancedMesh(lampGeo, lampMat, lampCount);
    const heads = new THREE.InstancedMesh(headGeo, headMat, lampCount);
    const m4 = new THREE.Matrix4();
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

    // K2 phone boxes — a London must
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
  }

  // ---------- physics queries ----------
  buildingAt(x, z) {
    for (const bi of this.buildingHash.query(x, z)) {
      const b = this.buildings[bi];
      const [minX, minZ, maxX, maxZ] = b.bbox;
      if (x < minX || x > maxX || z < minZ || z > maxZ) continue;
      if (pointInPolygon(x, z, b.p)) return bi;
    }
    return -1;
  }

  // Push (x,z) out of any building it is inside; returns {x, z, hit, wallNX, wallNZ, bi}
  collide(x, z, radius = 0.45) {
    let hit = false, wallNX = 0, wallNZ = 0, hitBi = -1;
    for (let iter = 0; iter < 2; iter++) {
      const bi = this.buildingAt(x, z);
      let bestD = radius, bestPX = 0, bestPZ = 0, edgeBi = -1;
      if (bi >= 0) {
        // inside: push to nearest edge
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
      // near-edge repel (so the capsule doesn't clip walls)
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
