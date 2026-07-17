// Ghostlings — the Pokémon GO layer. Rare creatures spawn on real streets
// under light beacons; walk into them to catch. Catch all eight species.
import * as THREE from 'three';

export const SPECIES = [
  { key: 'pigeon',  name: 'PIGEON PECK',      pay: 15,  weight: 30, color: 0x9aa2ad, glow: 0xc9d2dd },
  { key: 'fox',     name: 'SOHO FOX',         pay: 25,  weight: 18, color: 0xd4722c, glow: 0xffa050 },
  { key: 'brolly',  name: 'BROLLY SPRITE',    pay: 25,  weight: 18, color: 0x2e4a8c, glow: 0x6a8ce8 },
  { key: 'teacup',  name: 'TEACUP IMP',       pay: 40,  weight: 11, color: 0xe8ddc4, glow: 0xfff2cc },
  { key: 'corgi',   name: 'CORGI GHOST',      pay: 40,  weight: 11, color: 0xc8a05a, glow: 0xf0cc88 },
  { key: 'beefeater', name: 'BEEFEATER WISP', pay: 60,  weight: 6,  color: 0xc42430, glow: 0xff5a5a },
  { key: 'mouse',   name: 'TUBE MOUSE',       pay: 60,  weight: 6,  color: 0x6a5644, glow: 0xb09a80 },
  { key: 'drake',   name: 'CROWN JEWEL DRAKE', pay: 100, weight: 3, color: 0xd8a818, glow: 0xffd23e },
];

function pickSpecies() {
  const total = SPECIES.reduce((s, x) => s + x.weight, 0);
  let r = Math.random() * total;
  for (const s of SPECIES) { r -= s.weight; if (r <= 0) return s; }
  return SPECIES[0];
}

function creatureMesh(sp) {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: sp.color, roughness: 0.4, emissive: sp.color, emissiveIntensity: 0.35 });
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.55, 12, 10), mat);
  body.position.y = 0.8;
  body.scale.set(1, 0.9, 1);
  const earGeo = new THREE.ConeGeometry(0.16, 0.42, 6);
  for (const s of [-1, 1]) {
    const ear = new THREE.Mesh(earGeo, mat);
    ear.position.set(0.28 * s, 1.35, 0);
    ear.rotation.z = -0.25 * s;
    g.add(ear);
  }
  const eyeMat = new THREE.MeshStandardMaterial({ color: 0x14161a });
  for (const s of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.07, 6, 6), eyeMat);
    eye.position.set(0.2 * s, 0.92, 0.46);
    g.add(eye);
  }
  const tail = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 6), mat);
  tail.position.set(0, 0.62, -0.55);
  g.add(body, tail);
  // light beacon column — visible across the district, Pokéstop style
  const beamMat = new THREE.MeshBasicMaterial({ color: sp.glow, transparent: true, opacity: 0.16, depthWrite: false, blending: THREE.AdditiveBlending });
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.3, 42, 10, 1, true), beamMat);
  beam.position.y = 21;
  g.add(beam);
  g.traverse(o => { if (o.isMesh && o !== beam) o.castShadow = true; });
  return { group: g, beam };
}

export class Creatures {
  constructor(world, scene, activeCount = 3) {
    this.world = world;
    this.scene = scene;
    this.active = [];       // {sp, mesh, beam, node, target, pos, bobT}
    this.respawnQueue = []; // timestamps
    for (let i = 0; i < activeCount; i++) this._spawn();
  }

  _spawn(awayFrom) {
    const nodes = this.world.graph.nodes;
    let node = -1;
    for (let tries = 0; tries < 40; tries++) {
      const n = Math.floor(Math.random() * nodes.length);
      if (!this.world.graph.adj[n].length) continue;
      if (awayFrom && Math.hypot(nodes[n].x - awayFrom.x, nodes[n].z - awayFrom.z) < 120) continue;
      node = n; break;
    }
    if (node < 0) node = Math.floor(Math.random() * nodes.length);
    const sp = pickSpecies();
    const { group, beam } = creatureMesh(sp);
    group.position.set(nodes[node].x, 0, nodes[node].z);
    this.scene.add(group);
    this.active.push({
      sp, mesh: group, beam,
      node, target: node,
      pos: new THREE.Vector3(nodes[node].x, 0, nodes[node].z),
      bobT: Math.random() * 6,
    });
  }

  update(dt, player, onCatch) {
    const t = performance.now() / 1000;
    const nodes = this.world.graph.nodes;

    // respawns
    while (this.respawnQueue.length && t > this.respawnQueue[0]) {
      this.respawnQueue.shift();
      this._spawn(player.pos);
    }

    for (let i = this.active.length - 1; i >= 0; i--) {
      const c = this.active[i];
      // gentle wander along the street graph
      const tn = nodes[c.target];
      const dx = tn.x - c.pos.x, dz = tn.z - c.pos.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 0.4) {
        const opts = this.world.graph.adj[c.target];
        if (opts.length) c.target = opts[Math.floor(Math.random() * opts.length)];
      } else {
        c.pos.x += (dx / dist) * 1.1 * dt;
        c.pos.z += (dz / dist) * 1.1 * dt;
      }
      c.mesh.position.set(c.pos.x, Math.abs(Math.sin(t * 2.4 + c.bobT)) * 0.25, c.pos.z);
      c.mesh.rotation.y = Math.atan2(dx, dz);
      c.beam.rotation.y = t * 0.4;
      c.beam.material.opacity = 0.12 + Math.sin(t * 2 + c.bobT) * 0.05;

      // catch on contact at street level
      if (player.pos.y < 2 && !player.inVehicle) {
        const d = Math.hypot(c.pos.x - player.pos.x, c.pos.z - player.pos.z);
        if (d < 2.2) {
          this._caught(i, t, onCatch);
        }
      }
    }
  }

  _caught(i, t, onCatch) {
    const c = this.active[i];
    this.scene.remove(c.mesh);
    this.active.splice(i, 1);
    this.respawnQueue.push(t + 18 + Math.random() * 14);
    onCatch(c.sp);
  }

  // second-player catches (shared-screen co-op)
  tryCatchAt(x, z, onCatch) {
    const t = performance.now() / 1000;
    for (let i = this.active.length - 1; i >= 0; i--) {
      const c = this.active[i];
      if (Math.hypot(c.pos.x - x, c.pos.z - z) < 2.2) this._caught(i, t, onCatch);
    }
  }
}
