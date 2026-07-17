// Pellets along real streets (instanced), power orbs at landmark junctions,
// and golden crowns on the rooftops for climbers.
import * as THREE from 'three';
import { triangulate, pointInPolygon } from './geo.js';

// A point guaranteed to sit inside the footprint polygon (bbox centres lie
// outside L-shaped buildings): centroid of the largest triangle of the fan.
function interiorPoint(poly) {
  const tris = triangulate(poly);
  let best = null, bestA = -1;
  for (let i = 0; i < tris.length; i += 3) {
    const a = poly[tris[i]], b = poly[tris[i + 1]], c = poly[tris[i + 2]];
    const area = Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / 2;
    if (area > bestA) { bestA = area; best = [(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3]; }
  }
  if (best && pointInPolygon(best[0], best[1], poly)) return best;
  return poly[0];
}

export class Pellets {
  constructor(world, scene) {
    this.world = world;
    this.items = [];   // {x, z, y, eaten}
    this.power = [];   // power orbs
    this.crowns = [];  // rooftop pickups

    // seed pellets along named walkable streets, ~14m spacing
    const seen = new Set();
    for (const r of world.data.roads) {
      if (!r.n && r.t !== 'pedestrian') continue;
      if (r.t === 'service' || r.t === 'steps') continue;
      for (let i = 0; i < r.p.length - 1; i++) {
        const [x1, z1] = r.p[i], [x2, z2] = r.p[i + 1];
        const len = Math.hypot(x2 - x1, z2 - z1);
        const ux = (x2 - x1) / len, uz = (z2 - z1) / len;
        for (let d = 7; d < len; d += 14) {
          const x = x1 + ux * d, z = z1 + uz * d;
          const key = Math.round(x / 7) + ':' + Math.round(z / 7);
          if (seen.has(key)) continue;
          seen.add(key);
          if (world.buildingAt(x, z) >= 0) continue;
          this.items.push({ x, z, eaten: false });
        }
      }
    }

    // power orbs: spread far apart across the district
    const orbSpots = [];
    const tryAdd = (x, z) => {
      for (const o of orbSpots) if (Math.hypot(o[0] - x, o[1] - z) < 130) return;
      if (world.buildingAt(x, z) >= 0) return;
      orbSpots.push([x, z]);
    };
    for (let i = 0; i < this.items.length && orbSpots.length < 6; i += 17) {
      const p = this.items[i];
      tryAdd(p.x, p.z);
    }
    for (const [x, z] of orbSpots) this.power.push({ x, z, eaten: false });

    // rooftop crowns on a dozen tall buildings
    const roofPick = world.roofTops.filter((_, i) => i % Math.ceil(world.roofTops.length / 12) === 0).slice(0, 12);
    for (const bi of roofPick) {
      const b = world.buildings[bi];
      const [ix, iz] = interiorPoint(b.p);
      this.crowns.push({ x: ix, z: iz, y: b.h + 0.8, bi, eaten: false });
    }

    this._buildMeshes(scene);
  }

  _buildMeshes(scene) {
    const m4 = new THREE.Matrix4();

    const pelletGeo = new THREE.SphereGeometry(0.32, 8, 8);
    const pelletMat = new THREE.MeshStandardMaterial({ color: 0xffe9a8, emissive: 0xffd23e, emissiveIntensity: 0.85, roughness: 0.4 });
    this.pelletMesh = new THREE.InstancedMesh(pelletGeo, pelletMat, this.items.length);
    this.items.forEach((p, i) => {
      m4.setPosition(p.x, 0.75, p.z);
      this.pelletMesh.setMatrixAt(i, m4);
    });
    scene.add(this.pelletMesh);

    const orbGeo = new THREE.SphereGeometry(1.0, 16, 16);
    const orbMat = new THREE.MeshStandardMaterial({ color: 0xaef0ff, emissive: 0x54c8ff, emissiveIntensity: 1.6, roughness: 0.2, transparent: true, opacity: 0.92 });
    this.orbMesh = new THREE.InstancedMesh(orbGeo, orbMat, this.power.length);
    this.power.forEach((p, i) => {
      m4.setPosition(p.x, 1.4, p.z);
      this.orbMesh.setMatrixAt(i, m4);
    });
    scene.add(this.orbMesh);

    const crownGeo = new THREE.TorusGeometry(0.55, 0.2, 8, 16);
    const crownMat = new THREE.MeshStandardMaterial({ color: 0xffd23e, emissive: 0xffaa00, emissiveIntensity: 1.2, metalness: 0.8, roughness: 0.25 });
    this.crownMesh = new THREE.InstancedMesh(crownGeo, crownMat, this.crowns.length);
    this.crowns.forEach((p, i) => {
      m4.setPosition(p.x, p.y, p.z);
      this.crownMesh.setMatrixAt(i, m4);
    });
    scene.add(this.crownMesh);

    this._zero = new THREE.Matrix4().makeScale(0, 0, 0);
  }

  get remaining() { return this.items.filter(p => !p.eaten).length; }

  update(dt, player, cb) {
    const t = performance.now() / 1000;
    const m4 = new THREE.Matrix4();
    // orb pulse
    for (let i = 0; i < this.power.length; i++) {
      const p = this.power[i];
      if (p.eaten) continue;
      const s = 1 + Math.sin(t * 4 + i) * 0.18;
      m4.makeScale(s, s, s).setPosition(p.x, 1.4 + Math.sin(t * 2 + i) * 0.2, p.z);
      this.orbMesh.setMatrixAt(i, m4);
    }
    this.orbMesh.instanceMatrix.needsUpdate = true;
    // crown spin
    for (let i = 0; i < this.crowns.length; i++) {
      const p = this.crowns[i];
      if (p.eaten) continue;
      m4.makeRotationY(t * 1.5).setPosition(p.x, p.y + Math.sin(t * 2) * 0.15, p.z);
      this.crownMesh.setMatrixAt(i, m4);
    }
    this.crownMesh.instanceMatrix.needsUpdate = true;

    this.eatFor(player, cb);
  }

  // eating pass for one runner (called for each active player)
  eatFor(player, cb) {
    const px = player.pos.x, pz = player.pos.z, py = player.pos.y;
    if (py < -3) return; // underground: the platform sits below pellet streets
    if (py < 2) {
      for (let i = 0; i < this.items.length; i++) {
        const p = this.items[i];
        if (p.eaten) continue;
        const dx = p.x - px, dz = p.z - pz;
        if (dx * dx + dz * dz < 1.44) {
          p.eaten = true;
          this.pelletMesh.setMatrixAt(i, this._zero);
          this.pelletMesh.instanceMatrix.needsUpdate = true;
          cb.pellet(p);
        }
      }
      for (let i = 0; i < this.power.length; i++) {
        const p = this.power[i];
        if (p.eaten) continue;
        const dx = p.x - px, dz = p.z - pz;
        if (dx * dx + dz * dz < 2.9) {
          p.eaten = true;
          this.orbMesh.setMatrixAt(i, this._zero);
          this.orbMesh.instanceMatrix.needsUpdate = true;
          cb.orb(p);
        }
      }
    }
    for (let i = 0; i < this.crowns.length; i++) {
      const p = this.crowns[i];
      if (p.eaten) continue;
      const dx = p.x - px, dz = p.z - pz, dy = p.y - py;
      if (dx * dx + dz * dz < 2.9 && Math.abs(dy) < 2.5) {
        p.eaten = true;
        this.crownMesh.setMatrixAt(i, this._zero);
        this.crownMesh.instanceMatrix.needsUpdate = true;
        cb.crown(p);
      }
    }
  }
}
