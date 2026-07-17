// The London Underground. Soho sits in the diamond between four real
// stations — Oxford Circus, Tottenham Court Road, Piccadilly Circus and
// Leicester Square — so each gets a roundel entrance at its true bearing.
// £2.80 contactless, down to a real platform, train in, tunnel lights past
// the windows, surface at your destination. Ghosts hate it down there.
import * as THREE from 'three';
import { FARES } from './state.js';

// real station coords projected with the bake constants, clamped into the map
const LAT0 = 51.5130, LON0 = -0.1355;
const M_LAT = 110540, M_LON = 111320 * Math.cos(LAT0 * Math.PI / 180);
const proj = (lat, lon) => ({
  x: THREE.MathUtils.clamp((lon - LON0) * M_LON, -305, 305),
  z: THREE.MathUtils.clamp((LAT0 - lat) * M_LAT, -325, 325),
});
export const STATIONS = [
  { key: '1', name: 'OXFORD CIRCUS', ...proj(51.5152, -0.1418) },
  { key: '2', name: 'TOTTENHAM COURT ROAD', ...proj(51.5165, -0.1310) },
  { key: '3', name: 'PICCADILLY CIRCUS', ...proj(51.5098, -0.1337) },
  { key: '4', name: 'LEICESTER SQUARE', ...proj(51.5113, -0.1281) },
];

function roundelTexture(label = 'UNDERGROUND') {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const g = c.getContext('2d');
  g.clearRect(0, 0, 256, 256);
  g.strokeStyle = '#dc241f';
  g.lineWidth = 34;
  g.beginPath(); g.arc(128, 128, 86, 0, Math.PI * 2); g.stroke();
  g.fillStyle = '#10069f';
  g.fillRect(8, 106, 240, 44);
  g.fillStyle = '#fff';
  g.font = '800 26px Avenir Next, sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(label, 128, 129);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function tileTexture() {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#d8d5cc'; g.fillRect(0, 0, 256, 128);
  for (let y = 0; y < 4; y++) for (let x = 0; x < 8; x++) {
    const v = 215 + Math.floor(Math.random() * 20);
    g.fillStyle = `rgb(${v},${v - 3},${v - 10})`;
    g.fillRect(x * 32 + ((y % 2) * 16) + 1, y * 32 + 1, 30, 30);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function makeTrain() {
  const train = new THREE.Group();
  const white = new THREE.MeshStandardMaterial({ color: 0xe8e6e0, roughness: 0.4, metalness: 0.2 });
  const red = new THREE.MeshStandardMaterial({ color: 0xdc241f, roughness: 0.45 });
  const blue = new THREE.MeshStandardMaterial({ color: 0x10069f, roughness: 0.5 });
  const win = new THREE.MeshStandardMaterial({ color: 0x2a3844, roughness: 0.2, metalness: 0.5 });
  for (let i = 0; i < 3; i++) {
    const car = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(7.6, 2.1, 2.5), white);
    body.position.y = 1.45;
    const roof = new THREE.Mesh(new THREE.CylinderGeometry(1.24, 1.24, 7.6, 12, 1, false, 0, Math.PI), white);
    roof.rotation.z = Math.PI / 2;
    roof.rotation.y = Math.PI / 2;
    roof.position.y = 2.5;
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(7.62, 0.22, 2.52), blue);
    stripe.position.y = 1.0;
    const windows = new THREE.Mesh(new THREE.BoxGeometry(7.0, 0.7, 2.54), win);
    windows.position.y = 1.9;
    const doorL = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.9, 2.56), red);
    doorL.position.set(-2.2, 1.35, 0);
    const doorR = doorL.clone(); doorR.position.x = 2.2;
    car.add(body, roof, stripe, windows, doorL, doorR);
    car.position.x = (i - 1) * 8.0;
    train.add(car);
  }
  // red cab front
  const nose = new THREE.Mesh(new THREE.BoxGeometry(0.6, 2.3, 2.4), red);
  nose.position.set(12.2, 1.5, 0);
  const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.14, 6, 6), new THREE.MeshStandardMaterial({ color: 0xfff2cc, emissive: 0xffe9a0, emissiveIntensity: 1.5 }));
  lamp.position.set(12.55, 1.1, 0.6);
  const lamp2 = lamp.clone(); lamp2.position.z = -0.6;
  train.add(nose, lamp, lamp2);
  return train;
}

export class Tube {
  constructor(world, scene, player, state) {
    this.world = world;
    this.scene = scene;
    this.player = player;
    this.state = state;
    this.active = null; // {phase, t, from, to}
    this.stations = STATIONS;
    this.base = { x: 205, y: -22, z: -278 }; // platform hidden under Soho Square

    // snap street entrances to the road graph + build markers
    for (const s of STATIONS) {
      const n = world.graph.nodes[world.graph.nearest(s.x, s.z)];
      s.x = n.x; s.z = n.z;
      this._entrance(s);
    }
    this._buildPlatform();
  }

  _entrance(s) {
    const g = new THREE.Group();
    const pad = new THREE.Mesh(
      new THREE.RingGeometry(1.0, 1.7, 24),
      new THREE.MeshBasicMaterial({ color: 0x10069f, transparent: true, opacity: 0.6, side: THREE.DoubleSide }));
    pad.rotation.x = -Math.PI / 2;
    pad.position.y = 0.1;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 3.4, 6), new THREE.MeshStandardMaterial({ color: 0x22262b }));
    pole.position.y = 1.7;
    const sign = new THREE.Sprite(new THREE.SpriteMaterial({ map: roundelTexture('UNDERGROUND') }));
    sign.scale.set(2.6, 2.6, 1);
    sign.position.y = 4.2;
    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.45, 0.8, 26, 10, 1, true),
      new THREE.MeshBasicMaterial({ color: 0x4a5fd0, transparent: true, opacity: 0.11, depthWrite: false, blending: THREE.AdditiveBlending }));
    beam.position.y = 13;
    g.add(pad, pole, sign, beam);
    g.position.set(s.x, 0, s.z);
    this.scene.add(g);
  }

  _buildPlatform() {
    const b = this.base;
    const g = new THREE.Group();
    const tiles = tileTexture();
    tiles.repeat.set(14, 2);
    const wallMat = new THREE.MeshStandardMaterial({ map: tiles, color: 0xcfccc2, roughness: 0.6 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x1a1c22, roughness: 1 });
    const floorMat = new THREE.MeshStandardMaterial({ color: 0x6a6e74, roughness: 0.95 });

    // platform slab, trackbed, back wall, ceiling, end caps
    const slab = new THREE.Mesh(new THREE.BoxGeometry(64, 0.6, 6), floorMat);
    slab.position.set(0, -0.3, 2.4);
    const trench = new THREE.Mesh(new THREE.BoxGeometry(64, 0.2, 4), dark);
    trench.position.set(0, -1.5, -2.2);
    const rail1 = new THREE.Mesh(new THREE.BoxGeometry(64, 0.12, 0.12), new THREE.MeshStandardMaterial({ color: 0x8a8f96, metalness: 0.8, roughness: 0.3 }));
    rail1.position.set(0, -1.32, -1.4);
    const rail2 = rail1.clone(); rail2.position.z = -3.0;
    const back = new THREE.Mesh(new THREE.BoxGeometry(64, 6, 0.4), wallMat);
    back.position.set(0, 2.6, 5.6);
    const tunnelWall = new THREE.Mesh(new THREE.BoxGeometry(64, 6, 0.4), dark);
    tunnelWall.position.set(0, 2.6, -4.4);
    const ceiling = new THREE.Mesh(new THREE.BoxGeometry(64, 0.4, 10.4), dark);
    ceiling.position.set(0, 5.4, 0.6);
    const capL = new THREE.Mesh(new THREE.BoxGeometry(0.4, 6.4, 10.4), dark);
    capL.position.set(-32, 2.6, 0.6);
    const capR = capL.clone(); capR.position.x = 32;
    // yellow line
    const yline = new THREE.Mesh(new THREE.BoxGeometry(64, 0.02, 0.18), new THREE.MeshBasicMaterial({ color: 0xd8b93a }));
    yline.position.set(0, 0.02, 0.35);
    // roundel + name board on the back wall
    const board = new THREE.Sprite(new THREE.SpriteMaterial({ map: roundelTexture('SOHO') }));
    board.scale.set(2.6, 2.6, 1);
    board.position.set(-18, 2.8, 5.0);
    const board2 = board.clone(); board2.position.x = 14;
    // benches
    const bench = new THREE.Mesh(new THREE.BoxGeometry(3, 0.5, 0.7), new THREE.MeshStandardMaterial({ color: 0x5a3b28, roughness: 0.8 }));
    bench.position.set(0, 0.55, 4.6);
    // strip lights (also serve as the moving tunnel streaks during the ride)
    this.streaks = [];
    for (let i = 0; i < 7; i++) {
      const strip = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 0.22), new THREE.MeshBasicMaterial({ color: 0xfff4d8, transparent: true, opacity: 0.9 }));
      strip.position.set(-30 + i * 10, 4.9, -4.1);
      this.streaks.push(strip);
      g.add(strip);
    }
    g.add(slab, trench, rail1, rail2, back, tunnelWall, ceiling, capL, capR, yline, board, board2, bench);
    g.position.set(b.x, b.y, b.z);
    this.scene.add(g);

    this.train = makeTrain();
    this.train.position.set(b.x - 60, b.y - 1.4, b.z - 2.2);
    this.scene.add(this.train);
  }

  nearestStation(p, d = 3.4) {
    let best = null, bd = d;
    for (const s of STATIONS) {
      const dist = Math.hypot(p.x - s.x, p.z - s.z);
      if (dist < bd) { bd = dist; best = s; }
    }
    return best;
  }

  // begin a journey: called with origin + chosen destination
  board(from, to) {
    if (!this.state.pay(FARES.tube)) return `NEED £${FARES.tube.toFixed(2)} FOR THE TUBE`;
    this.state.stats.tube++;
    const b = this.base;
    const p = this.player;
    this.active = { phase: 'walk', t: 0, from, to };
    p.inVehicle = true;
    p.root.visible = true;
    p.pos.set(b.x - 12, b.y, b.z + 3.6);
    p.heading = Math.PI / 2; // face along the platform
    this.train.position.set(b.x - 90, b.y - 1.4, b.z - 2.2);
    return null;
  }

  abort() {
    if (!this.active) return;
    const s = this.active.from;
    const p = this.player;
    p.pos.set(s.x, 0, s.z);
    p.inVehicle = false;
    p.root.visible = true;
    p.invuln = Math.max(p.invuln, 2.5);
    this.active = null;
  }

  update(dt, cbs) {
    const a = this.active;
    if (!a) return;
    const b = this.base;
    const p = this.player;
    a.t += dt;

    if (a.phase === 'walk') {
      // stroll up the platform toward the boarding mark
      const tx = b.x - 2, tz = b.z + 2.2;
      const dx = tx - p.pos.x, dz = tz - p.pos.z;
      const d = Math.hypot(dx, dz);
      if (d > 0.3) {
        p.heading = Math.atan2(dx, dz);
        p.speed = 2.4;
        p.pos.x += (dx / d) * 2.4 * dt;
        p.pos.z += (dz / d) * 2.4 * dt;
        p.phase += 2.4 * dt * 1.85;
        p._pose(dt);
      } else { p.speed = 0; p._pose(dt); }
      // train slides in
      const trainT = Math.min(1, a.t / 2.6);
      const ease = 1 - Math.pow(1 - trainT, 3);
      this.train.position.x = (b.x - 90) + ease * 90;
      if (trainT >= 1) {
        a.phase = 'doors';
        a.t = 0;
        cbs.toast('MIND THE GAP', 1400);
        cbs.chime();
      }
    } else if (a.phase === 'doors') {
      if (a.t > 0.9) {
        p.root.visible = false;
        a.phase = 'riding';
        a.t = 0;
        cbs.rumbleOn();
      }
    } else if (a.phase === 'riding') {
      // train stays, tunnel flies past: streak the lights, judder the frame
      p.pos.set(b.x + Math.sin(a.t * 31) * 0.06, b.y + 1.2, b.z + Math.sin(a.t * 23) * 0.05);
      for (const s of this.streaks) {
        s.position.x -= dt * (30 + Math.min(a.t, 2) * 25);
        if (s.position.x < -32) s.position.x += 64;
      }
      if (a.t > 4.6) {
        a.phase = 'arrive';
        a.t = 0;
        cbs.rumbleOff();
        cbs.chime();
      }
    } else if (a.phase === 'arrive') {
      if (a.t > 0.8) {
        const s = a.to;
        p.pos.set(s.x, 0, s.z);
        p.inVehicle = false;
        p.root.visible = true;
        p.invuln = Math.max(p.invuln, 2.5);
        p.speed = 0;
        this.active = null;
        cbs.toast('THIS IS ' + s.name + ' — MIND THE GAP', 2600);
      }
    }
  }
}
