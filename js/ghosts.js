// The four ghosts, hunting through real Soho streets on the road graph.
// Classic personalities: Blinky chases, Pinky ambushes ahead, Inky flanks,
// Clyde wanders until close. Frightened = blue, fleeing, edible.
import * as THREE from 'three';

const GHOST_DEFS = [
  { name: 'BLINKY', color: 0xff2a2a },
  { name: 'PINKY',  color: 0xffa8de },
  { name: 'INKY',   color: 0x33d5e8 },
  { name: 'CLYDE',  color: 0xff9c2e },
];
const FRIGHT_COLOR = 0x2440d8;

function ghostMesh(color) {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.35, emissive: color, emissiveIntensity: 0.25 });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(0.85, 20, 14, 0, Math.PI * 2, 0, Math.PI / 2), mat);
  dome.position.y = 1.0;
  // scalloped skirt via cone ring
  const skirt = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.92, 1.0, 20, 1, true), mat);
  skirt.position.y = 0.5;
  const frill = new THREE.Group();
  for (let i = 0; i < 7; i++) {
    const bump = new THREE.Mesh(new THREE.SphereGeometry(0.21, 8, 8), mat);
    const a = (i / 7) * Math.PI * 2;
    bump.position.set(Math.cos(a) * 0.66, 0.12, Math.sin(a) * 0.66);
    frill.add(bump);
  }
  g.add(dome, skirt, frill);
  // eyes
  const eyeW = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.2 });
  const eyeB = new THREE.MeshStandardMaterial({ color: 0x2233bb });
  const eyes = new THREE.Group();
  for (const s of [-1, 1]) {
    const w = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 10), eyeW);
    w.position.set(0.3 * s, 1.15, 0.62);
    w.scale.set(1, 1.25, 0.7);
    const p = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 8), eyeB);
    p.position.set(0.3 * s, 1.15, 0.76);
    eyes.add(w, p);
  }
  g.add(eyes);
  g.traverse(o => { if (o.isMesh) o.castShadow = true; });
  return { group: g, mat, eyes };
}

export class Ghosts {
  constructor(world, scene, home) {
    this.world = world;
    this.graph = world.graph;
    this.home = home;
    this.frightened = 0;
    this.frightTotal = 20;
    this.eatChain = 0;
    this.ghosts = [];
    for (let i = 0; i < 4; i++) {
      const def = GHOST_DEFS[i];
      const { group, mat, eyes } = ghostMesh(def.color);
      const node = this.graph.nearest(home.x + (i - 1.5) * 14, home.z + (i % 2) * 14);
      const g = {
        def, mesh: group, mat, eyes,
        node, target: node,
        pos: new THREE.Vector3(this.graph.nodes[node].x, 0, this.graph.nodes[node].z),
        speed: 5.0 + i * 0.15,
        dead: 0,          // >0 => eyes returning home
        scatterT: i * 3,
      };
      scene.add(group);
      this.ghosts.push(g);
    }
  }

  frighten() {
    this.frightened = this.frightTotal;
    this.eatChain = 0;
    for (const g of this.ghosts) if (!g.dead) this._reverse(g);
  }

  _reverse(g) {
    const tmp = g.node; g.node = g.target; g.target = tmp;
  }

  _pickNext(g, playerNode, playerPos) {
    const from = g.node;
    const options = this.graph.adj[g.target].filter(n => n !== from);
    const choices = options.length ? options : this.graph.adj[g.target];
    if (!choices.length) return g.target;
    const nodes = this.graph.nodes;
    const pt = nodes[playerNode] || { x: playerPos.x, z: playerPos.z };

    let goalX = pt.x, goalZ = pt.z;
    const t = performance.now() / 1000;
    if (this.frightened > 0 && !g.dead) {
      // flee: maximise distance from player
      let best = choices[0], bd = -1;
      for (const c of choices) {
        const d = (nodes[c].x - playerPos.x) ** 2 + (nodes[c].z - playerPos.z) ** 2;
        if (d > bd) { bd = d; best = c; }
      }
      return best;
    }
    if (g.dead > 0) { goalX = this.home.x; goalZ = this.home.z; }
    else {
      switch (g.def.name) {
        case 'BLINKY': break; // straight at the player
        case 'PINKY': { // 25m ahead of the player's heading
          goalX = playerPos.x + Math.sin(playerPos.headY || 0) * 25;
          goalZ = playerPos.z + Math.cos(playerPos.headY || 0) * 25;
          break;
        }
        case 'INKY': { // flank: mirror of Blinky through the player
          const b = this.ghosts[0];
          goalX = playerPos.x * 2 - b.pos.x;
          goalZ = playerPos.z * 2 - b.pos.z;
          break;
        }
        case 'CLYDE': { // shy: scatter when close
          const d = Math.hypot(g.pos.x - playerPos.x, g.pos.z - playerPos.z);
          if (d < 40) { goalX = this.home.x - 200; goalZ = this.home.z + 200; }
          break;
        }
      }
      // periodic scatter wave keeps them from perma-swarming
      if ((t + g.scatterT) % 27 > 20) {
        const corners = [[-280, -260], [280, -260], [-280, 200], [280, 200]];
        const c = corners[this.ghosts.indexOf(g)];
        goalX = c[0]; goalZ = c[1];
      }
    }
    let best = choices[0], bd = Infinity;
    for (const c of choices) {
      const d = (nodes[c].x - goalX) ** 2 + (nodes[c].z - goalZ) ** 2;
      if (d < bd) { bd = d; best = c; }
    }
    return best;
  }

  update(dt, player, onCatch, onEaten) {
    if (this.frightened > 0) this.frightened = Math.max(0, this.frightened - dt);
    const nodes = this.graph.nodes;
    const playerNode = -1; // avoided per-frame nearest() for perf; personalities use pos directly
    const ppos = { x: player.pos.x, z: player.pos.z, headY: player.heading };

    for (const g of this.ghosts) {
      // material state
      if (g.dead > 0) {
        g.mat.opacity = 0.25; g.mat.transparent = true;
        g.mat.color.setHex(0xbfd4ff); g.mat.emissive.setHex(0x8899ff);
      } else if (this.frightened > 0) {
        const flash = this.frightened < 5 && Math.floor(this.frightened * 4) % 2 === 0;
        g.mat.transparent = false; g.mat.opacity = 1;
        g.mat.color.setHex(flash ? 0xf2f6ff : FRIGHT_COLOR);
        g.mat.emissive.setHex(flash ? 0xaacdff : 0x1020a0);
      } else {
        g.mat.transparent = false; g.mat.opacity = 1;
        g.mat.color.setHex(g.def.color);
        g.mat.emissive.setHex(g.def.color);
      }

      // advance along edge
      const tn = nodes[g.target];
      const dx = tn.x - g.pos.x, dz = tn.z - g.pos.z;
      const dist = Math.hypot(dx, dz);
      let sp = g.dead > 0 ? 11 : this.frightened > 0 ? 3.1 : g.speed * (player.roofBi >= 0 ? 0.85 : 1);
      if (dist < 0.6) {
        g.node = g.target;
        g.target = this._pickNext(g, playerNode, ppos);
      } else {
        g.pos.x += (dx / dist) * sp * dt;
        g.pos.z += (dz / dist) * sp * dt;
        g.face = Math.atan2(dx, dz);
      }

      // bob + face movement
      const t = performance.now() / 1000;
      g.mesh.position.set(g.pos.x, Math.sin(t * 3 + g.scatterT) * 0.15 + 0.15, g.pos.z);
      if (g.face !== undefined) g.mesh.rotation.y += ((g.face - g.mesh.rotation.y + Math.PI * 3) % (Math.PI * 2) - Math.PI) * Math.min(1, dt * 8);

      // arrived home while dead => revive
      if (g.dead > 0 && Math.hypot(g.pos.x - this.home.x, g.pos.z - this.home.z) < 12) g.dead = 0;

      // player contact (only on foot at street level — vehicles are safe)
      if (player.pos.y < 2.5 && g.dead === 0 && !player.inVehicle) {
        const d = Math.hypot(g.pos.x - player.pos.x, g.pos.z - player.pos.z);
        if (d < 1.5) {
          if (this.frightened > 0) {
            g.dead = 1;
            this.eatChain++;
            onEaten(g, this.eatChain);
          } else if (player.invuln <= 0) {
            onCatch(g);
          }
        }
      }
    }
  }
}
