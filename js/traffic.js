// London traffic on the real drivable streets: cars, black cabs and
// red double-decker buses patrolling their roads. Getting hit hurts.
import * as THREE from 'three';

const CAR_COLORS = [0xc23b2e, 0x2e5fc2, 0xd8d8d8, 0x323639, 0x7a8288, 0x1f6f4a, 0xd6a437];

export function carMesh(kind, color) {
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color, roughness: 0.35, metalness: 0.4 });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x9fc4d8, roughness: 0.15, metalness: 0.6 });
  if (kind === 'bus') {
    const body = new THREE.Mesh(new THREE.BoxGeometry(2.4, 4.0, 9.6), new THREE.MeshStandardMaterial({ color: 0xc41e25, roughness: 0.4, metalness: 0.3 }));
    body.position.y = 2.3;
    const win = new THREE.Mesh(new THREE.BoxGeometry(2.44, 0.7, 8.8), glassMat);
    win.position.y = 3.4;
    const win2 = win.clone(); win2.position.y = 1.9;
    g.add(body, win, win2);
  } else {
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.62, 4.2), bodyMat);
    body.position.y = 0.62;
    const cab = new THREE.Mesh(new THREE.BoxGeometry(1.65, 0.55, kind === 'taxi' ? 2.4 : 2.0), kind === 'taxi' ? bodyMat : glassMat);
    cab.position.set(0, 1.16, kind === 'taxi' ? 0.1 : -0.2);
    const winF = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.4, 2.3), glassMat);
    winF.position.set(0, 1.18, -0.1);
    g.add(body, cab);
    if (kind === 'taxi') {
      g.add(winF);
      const sign = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.16, 0.24), new THREE.MeshStandardMaterial({ color: 0xffb400, emissive: 0xff9900, emissiveIntensity: 0.7 }));
      sign.position.set(0, 1.52, 0.2);
      g.add(sign);
    }
  }
  const wheelGeo = new THREE.CylinderGeometry(0.34, 0.34, 0.24, 10);
  wheelGeo.rotateZ(Math.PI / 2);
  const wheelMat = new THREE.MeshStandardMaterial({ color: 0x14161a, roughness: 0.9 });
  const wz = kind === 'bus' ? 3.2 : 1.35;
  const wx = kind === 'bus' ? 1.05 : 0.85;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const wm = new THREE.Mesh(wheelGeo, wheelMat);
    wm.position.set(wx * sx, 0.34, wz * sz);
    g.add(wm);
  }
  g.traverse(o => { if (o.isMesh) o.castShadow = true; });
  return g;
}

export class Traffic {
  constructor(world, scene, count = 26) {
    this.world = world;
    this.safeZones = []; // [{x, z, r}] — no running people over on their own doorstep
    this.cars = [];
    // pick the longest drivable roads for traffic routes
    const roads = [...world.carRoads]
      .map(r => ({ r, len: this._len(r.p) }))
      .filter(o => o.len > 60)
      .sort((a, b) => b.len - a.len);
    const routes = roads.slice(0, Math.max(10, Math.min(28, roads.length)));
    for (let i = 0; i < count && routes.length; i++) {
      const route = routes[i % routes.length].r;
      const kind = i % 9 === 0 ? 'bus' : i % 3 === 0 ? 'taxi' : 'car';
      const color = kind === 'taxi' ? 0x17181c : CAR_COLORS[i % CAR_COLORS.length];
      const mesh = carMesh(kind, color);
      scene.add(mesh);
      this.cars.push({
        mesh, route, kind,
        d: Math.random() * this._len(route.p),   // distance along road
        dir: Math.random() < 0.5 ? 1 : -1,
        speed: kind === 'bus' ? 6.5 : 9 + Math.random() * 3.5,
        side: 1.6, // drive on the left
      });
    }
  }

  _len(p) {
    let l = 0;
    for (let i = 0; i < p.length - 1; i++) l += Math.hypot(p[i + 1][0] - p[i][0], p[i + 1][1] - p[i][1]);
    return l;
  }

  _sample(p, d) {
    let acc = 0;
    for (let i = 0; i < p.length - 1; i++) {
      const seg = Math.hypot(p[i + 1][0] - p[i][0], p[i + 1][1] - p[i][1]);
      if (acc + seg >= d) {
        const t = (d - acc) / seg;
        const x = p[i][0] + (p[i + 1][0] - p[i][0]) * t;
        const z = p[i][1] + (p[i + 1][1] - p[i][1]) * t;
        const ux = (p[i + 1][0] - p[i][0]) / seg, uz = (p[i + 1][1] - p[i][1]) / seg;
        return { x, z, ux, uz };
      }
      acc += seg;
    }
    const i = p.length - 2;
    const seg = Math.hypot(p[i + 1][0] - p[i][0], p[i + 1][1] - p[i][1]) || 1;
    return { x: p[i + 1][0], z: p[i + 1][1], ux: (p[i + 1][0] - p[i][0]) / seg, uz: (p[i + 1][1] - p[i][1]) / seg };
  }

  update(dt, player, onHit) {
    for (const c of this.cars) {
      if (c.locked) continue; // a ride (cab fare, bus boarding) is controlling this vehicle
      const total = this._len(c.route.p);
      // slow near the player (they do try to brake); a hailed cab pulls up fully
      const pd = Math.hypot(c.mesh.position.x - player.pos.x, c.mesh.position.z - player.pos.z);
      let brake = pd < 10 ? 0.35 : pd < 20 ? 0.7 : 1;
      if (c.hailed) brake = pd < 7 ? 0 : Math.min(brake, 0.4);
      c.d += c.speed * brake * c.dir * dt;
      if (c.d > total) { c.d = total; c.dir = -1; }
      if (c.d < 0) { c.d = 0; c.dir = 1; }
      const s = this._sample(c.route.p, c.d);
      // left-side offset relative to travel direction
      const nx = -s.uz * c.side * c.dir, nz = s.ux * c.side * c.dir;
      c.mesh.position.set(s.x + nx, 0.02, s.z + nz);
      const targetRot = Math.atan2(s.ux * c.dir, s.uz * c.dir);
      c.mesh.rotation.y = targetRot;

      // hit check at street level (never while riding a vehicle, never a
      // pulled-up cab, never inside a safe zone like your own doorstep)
      if (player.pos.y < 1.5 && player.invuln <= 0 && !player.inVehicle && !c.hailed) {
        let safe = false;
        for (const z of this.safeZones) {
          if (Math.hypot(player.pos.x - z.x, player.pos.z - z.z) < z.r) { safe = true; break; }
        }
        if (!safe) {
          const hx = c.mesh.position.x - player.pos.x, hz = c.mesh.position.z - player.pos.z;
          const reach = c.kind === 'bus' ? 3.8 : 2.2;
          if (hx * hx + hz * hz < reach * reach) onHit(c);
        }
      }
    }
  }
}
