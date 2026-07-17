// Transport layer: hail black cabs (destination fast-travel along real
// streets), ride buses, and buy/drive/park your own cars — with London's
// congestion charge and ULEZ taken off your balance like the real thing.
import * as THREE from 'three';
import { carMesh } from './traffic.js';
import { CARS, FARES } from './state.js';

export const DESTINATIONS = [
  { key: '1', name: 'Soho Square', x: 222, z: -287 },
  { key: '2', name: 'Carnaby Street', x: -164, z: -12 },
  { key: '3', name: 'Chinatown (Gerrard St)', x: 92, z: 300 },
  { key: '4', name: 'Golden Square', x: -222, z: 66 },
];

export class Vehicles {
  constructor(world, scene, traffic, player, state) {
    this.world = world;
    this.scene = scene;
    this.traffic = traffic;
    this.player = player;
    this.state = state;
    this.mode = null;      // null | {type:'cabwait'|'cabmenu'|'cab'|'bus'|'car', ...}
    this.ownMeshes = {};   // carId -> mesh
    this.carPhys = null;   // {id, x, z, heading, speed}
    // spawn meshes for already-owned parked cars
    for (const o of state.owned) this._spawnOwned(o);
  }

  _spawnOwned(o) {
    const def = CARS[o.id];
    const mesh = carMesh(o.id === 'ev' ? 'car' : 'car', def.color);
    mesh.position.set(o.x, 0.02, o.z);
    mesh.rotation.y = o.heading || 0;
    this.scene.add(mesh);
    this.ownMeshes[o.id] = mesh;
  }

  addOwned(id, x, z, heading = 0) {
    const rec = { id, x, z, heading };
    this.state.owned.push(rec);
    this._spawnOwned(rec);
    this.state.save();
  }

  get inVehicle() { return this.mode && ['cab', 'bus', 'car', 'cabwait', 'cabmenu'].includes(this.mode.type) && this.mode.type !== 'cabwait'; }

  // ---------- finding nearby things ----------
  nearestTaxi(maxD = 26) {
    let best = null, bd = maxD;
    for (const c of this.traffic.cars) {
      if (c.kind !== 'taxi' || c.locked) continue;
      const d = Math.hypot(c.mesh.position.x - this.player.pos.x, c.mesh.position.z - this.player.pos.z);
      if (d < bd) { bd = d; best = c; }
    }
    return best;
  }
  nearestBus(maxD = 7) {
    let best = null, bd = maxD;
    for (const c of this.traffic.cars) {
      if (c.kind !== 'bus' || c.locked) continue;
      const d = Math.hypot(c.mesh.position.x - this.player.pos.x, c.mesh.position.z - this.player.pos.z);
      if (d < bd) { bd = d; best = c; }
    }
    return best;
  }
  nearestOwnCar(maxD = 4.5) {
    let best = null, bd = maxD;
    for (const o of this.state.owned) {
      const d = Math.hypot(o.x - this.player.pos.x, o.z - this.player.pos.z);
      if (d < bd) { bd = d; best = o; }
    }
    return best;
  }

  // ---------- actions ----------
  hailCab() {
    const cab = this.nearestTaxi();
    if (!cab) return 'NO CAB IN SIGHT';
    if (!this.state.canAfford(FARES.cab)) return `NEED £${FARES.cab} FOR THE FARE`;
    cab.hailed = true;
    this.mode = { type: 'cabwait', cab };
    return null;
  }

  chooseDestination(dest) {
    const m = this.mode;
    if (!m || m.type !== 'cabmenu') return;
    const cab = m.cab;
    this.state.pay(FARES.cab);
    this.state.stats.cab++;
    // path along the real street graph
    const g = this.world.graph;
    const from = g.nearest(cab.mesh.position.x, cab.mesh.position.z);
    const to = g.nearest(dest.x, dest.z);
    const prev = g.bfsFrom(to);
    const path = [from];
    let n = from, guard = 0;
    while (n !== to && guard++ < 4000) {
      n = prev[n];
      if (n < 0) break;
      path.push(n);
    }
    if (n !== to) { // unreachable — refund, release
      this.state.earn(FARES.cab);
      this.cancelCab();
      return 'ROAD CLOSED — FARE REFUNDED';
    }
    cab.locked = true;
    cab.hailed = false;
    this.mode = { type: 'cab', cab, path, pi: 0, dest };
    this.player.inVehicle = true;
    this.player.root.visible = false;
    return null;
  }

  cancelCab() {
    if (this.mode && (this.mode.type === 'cabwait' || this.mode.type === 'cabmenu')) {
      this.mode.cab.hailed = false;
      this.mode = null;
    }
  }

  boardBus() {
    const bus = this.nearestBus();
    if (!bus) return 'NO BUS CLOSE ENOUGH';
    if (!this.state.pay(FARES.bus)) return `NEED £${FARES.bus.toFixed(2)} FOR THE BUS`;
    this.state.stats.bus++;
    this.mode = { type: 'bus', bus };
    this.player.inVehicle = true;
    this.player.root.visible = false;
    return null;
  }

  enterCar(rec) {
    const def = CARS[rec.id];
    // road user charging: once per day per car
    if (this.state.chargedDay[rec.id] !== this.state.day) {
      this.state.chargedDay[rec.id] = this.state.day;
      let charges = [];
      if (!def.ev) { this.state.charge(FARES.congestion); charges.push(`£${FARES.congestion} CONGESTION`); }
      if (!def.ulez) { this.state.charge(FARES.ulez); charges.push(`£${FARES.ulez.toFixed(2)} ULEZ`); }
      this._chargeToast = charges.length ? charges.join(' + ') + ' CHARGED' : 'EV — NO ROAD CHARGES';
    } else this._chargeToast = null;
    this.mode = { type: 'car', rec, def };
    this.carPhys = { id: rec.id, x: rec.x, z: rec.z, heading: rec.heading || 0, speed: 0 };
    this.player.inVehicle = true;
    this.player.root.visible = false;
    this.state.save();
  }

  exitCurrent() {
    const m = this.mode;
    if (!m) return;
    const p = this.player;
    if (m.type === 'bus') {
      const b = m.bus.mesh.position;
      const side = this.world.collide(b.x + Math.cos(m.bus.mesh.rotation.y) * 3.4, b.z - Math.sin(m.bus.mesh.rotation.y) * 3.4, 0.45);
      p.pos.set(side.x, 0, side.z);
    } else if (m.type === 'car') {
      m.rec.x = this.carPhys.x; m.rec.z = this.carPhys.z; m.rec.heading = this.carPhys.heading;
      const side = this.world.collide(this.carPhys.x + Math.cos(this.carPhys.heading) * 2.2, this.carPhys.z - Math.sin(this.carPhys.heading) * 2.2, 0.45);
      p.pos.set(side.x, 0, side.z);
      this.state.save();
      this.carPhys = null;
    } else if (m.type === 'cabmenu' || m.type === 'cabwait') {
      // stepping back out before the ride starts — release the cab
      m.cab.locked = false;
      m.cab.hailed = false;
      const c = this.world.collide(m.cab.mesh.position.x + 2.2, m.cab.mesh.position.z + 2.2, 0.45);
      p.pos.set(c.x, 0, c.z);
    } else if (m.type === 'cab') {
      m.cab.locked = false;
      // cab rejoins its patrol at the closest point of its own route
      let bd = Infinity, bestD = 0, acc = 0;
      const rp = m.cab.route.p;
      for (let i = 0; i < rp.length - 1; i++) {
        const seg = Math.hypot(rp[i + 1][0] - rp[i][0], rp[i + 1][1] - rp[i][1]);
        const s = this._closestOnSeg(m.cab.mesh.position.x, m.cab.mesh.position.z, rp[i], rp[i + 1]);
        if (s.d < bd) { bd = s.d; bestD = acc + s.t * seg; }
        acc += seg;
      }
      m.cab.d = bestD;
      p.pos.set(m.cab.mesh.position.x + 2.2, 0, m.cab.mesh.position.z + 2.2);
      const col = this.world.collide(p.pos.x, p.pos.z, 0.45);
      p.pos.x = col.x; p.pos.z = col.z;
    }
    p.inVehicle = false;
    p.root.visible = true;
    p.invuln = Math.max(p.invuln, 2.5);
    p.vel.set(0, 0, 0);
    p.roofBi = -1; p.groundY = 0; p.pos.y = 0;
    this.mode = null;
  }

  _closestOnSeg(x, z, a, b) {
    const dx = b[0] - a[0], dz = b[1] - a[1];
    const l2 = dx * dx + dz * dz || 1e-9;
    let t = ((x - a[0]) * dx + (z - a[1]) * dz) / l2;
    t = Math.max(0, Math.min(1, t));
    return { d: Math.hypot(x - (a[0] + dx * t), z - (a[1] + dz * t)), t };
  }

  // ---------- per-frame ----------
  update(dt, input, cbs) {
    const m = this.mode;
    if (!m) return;
    const p = this.player;
    const nodes = this.world.graph.nodes;

    if (m.type === 'cabwait') {
      const cab = m.cab;
      const d = Math.hypot(cab.mesh.position.x - p.pos.x, cab.mesh.position.z - p.pos.z);
      if (d > 45) { this.cancelCab(); cbs.toast('THE CAB GAVE UP ON YOU'); return; }
      // pulled up close and slow — get in and pick a destination
      if (d < 7.5) {
        cab.locked = true;
        this.mode = { type: 'cabmenu', cab };
        p.inVehicle = true;
        p.root.visible = false;
        cbs.openCabMenu();
      }
    } else if (m.type === 'cabmenu') {
      p.pos.set(m.cab.mesh.position.x, 0, m.cab.mesh.position.z);
      p.speed = 0;
    } else if (m.type === 'cab') {
      const cab = m.cab;
      const tn = nodes[m.path[m.pi]];
      const cx = cab.mesh.position.x, cz = cab.mesh.position.z;
      const dx = tn.x - cx, dz = tn.z - cz;
      const dist = Math.hypot(dx, dz);
      const sp = 13.5;
      if (dist < 1.2) {
        m.pi++;
        if (m.pi >= m.path.length) {
          cbs.toast(`ARRIVED — ${m.dest.name.toUpperCase()}`);
          this.exitCurrent();
          return;
        }
      } else {
        cab.mesh.position.x += (dx / dist) * sp * dt;
        cab.mesh.position.z += (dz / dist) * sp * dt;
        const want = Math.atan2(dx, dz);
        let dr = want - cab.mesh.rotation.y;
        while (dr > Math.PI) dr -= 2 * Math.PI;
        while (dr < -Math.PI) dr += 2 * Math.PI;
        cab.mesh.rotation.y += dr * Math.min(1, dt * 6);
      }
      p.pos.set(cab.mesh.position.x, 0, cab.mesh.position.z);
      p.heading = cab.mesh.rotation.y;
      p.speed = sp; // camera FOV reacts to the ride
    } else if (m.type === 'bus') {
      const b = m.bus.mesh;
      p.pos.set(b.position.x, 0, b.position.z);
      p.heading = b.rotation.y;
      p.speed = m.bus.speed;
    } else if (m.type === 'car') {
      const c = this.carPhys, def = m.def;
      // arcade car: throttle, brake/reverse, speed-scaled steering
      const throttle = input.f ? 1 : 0;
      const brake = input.b ? 1 : 0;
      c.speed += (throttle * (def.ev ? 14 : 9) - brake * 16 - Math.sign(c.speed) * 2.5) * dt;
      c.speed = THREE.MathUtils.clamp(c.speed, -5, def.top);
      if (Math.abs(c.speed) < 0.15 && !throttle && !brake) c.speed = 0;
      const steer = (input.l ? 1 : 0) - (input.r ? 1 : 0);
      c.heading += steer * THREE.MathUtils.clamp(Math.abs(c.speed) / 6, 0, 1) * 1.9 * dt * Math.sign(c.speed || 1);
      let nx = c.x + Math.sin(c.heading) * c.speed * dt;
      let nz = c.z + Math.cos(c.heading) * c.speed * dt;
      const col = this.world.collide(nx, nz, 1.15);
      if (col.hit) c.speed *= 0.4; // scrape the wall, lose pace
      c.x = col.x; c.z = col.z;
      // traffic bump — nudge apart, kill speed
      for (const tc of this.traffic.cars) {
        const d = Math.hypot(tc.mesh.position.x - c.x, tc.mesh.position.z - c.z);
        const reach = tc.kind === 'bus' ? 4.6 : 2.6;
        if (d < reach) {
          const ux = (c.x - tc.mesh.position.x) / (d || 1e-6), uz = (c.z - tc.mesh.position.z) / (d || 1e-6);
          c.x += ux * (reach - d) * 0.6; c.z += uz * (reach - d) * 0.6;
          c.speed *= 0.5;
        }
      }
      const mesh = this.ownMeshes[c.id];
      mesh.position.set(c.x, 0.02, c.z);
      mesh.rotation.y = c.heading;
      p.pos.set(c.x, 0, c.z);
      p.heading = c.heading;
      p.speed = Math.abs(c.speed);
      // munch pellets from the driver's seat
      cbs.carEats(c.x, c.z);
      if (this._chargeToast) { cbs.toast(this._chargeToast); this._chargeToast = null; }
    }
  }
}
