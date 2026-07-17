// Story places: your HOME on Greek Street and the GARAGE on Brewer Street.
// Each is a real OSM building with a glowing door marker and a light beacon.
import * as THREE from 'three';
import { segClosest } from './geo.js';

function signSprite(text, color) {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 96;
  const g = c.getContext('2d');
  g.fillStyle = 'rgba(10,14,22,0.85)';
  g.beginPath();
  g.roundRect(4, 4, 248, 88, 18);
  g.fill();
  g.strokeStyle = color; g.lineWidth = 5; g.stroke();
  g.fillStyle = color;
  g.font = '800 44px Avenir Next, sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(text, 128, 50);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, depthTest: true });
  const sp = new THREE.Sprite(mat);
  sp.scale.set(7, 2.6, 1);
  return sp;
}

function doorMarker(scene, x, z, colorHex, label) {
  const group = new THREE.Group();
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(1.0, 1.6, 24),
    new THREE.MeshBasicMaterial({ color: colorHex, transparent: true, opacity: 0.65, side: THREE.DoubleSide }));
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.1;
  const beam = new THREE.Mesh(
    new THREE.CylinderGeometry(0.5, 0.9, 30, 10, 1, true),
    new THREE.MeshBasicMaterial({ color: colorHex, transparent: true, opacity: 0.12, depthWrite: false, blending: THREE.AdditiveBlending }));
  beam.position.y = 15;
  const sign = signSprite(label, '#' + colorHex.toString(16).padStart(6, '0'));
  sign.position.y = 5.5;
  group.add(ring, beam, sign);
  group.position.set(x, 0, z);
  scene.add(group);
  return group;
}

// door spot: middle of the named street, snapped to the nearest building edge
function findDoor(world, streetName, fallback) {
  const road = world.data.roads.find(r => r.n === streetName);
  const mid = road ? road.p[Math.floor(road.p.length / 2)] : [fallback.x, fallback.z];
  let best = null, bd = Infinity;
  for (const bi of world.buildingHash.queryRadius(mid[0], mid[1], 30)) {
    const b = world.buildings[bi];
    for (let i = 0; i < b.p.length; i++) {
      const [x1, z1] = b.p[i], [x2, z2] = b.p[(i + 1) % b.p.length];
      const s = segClosest(mid[0], mid[1], x1, z1, x2, z2);
      if (s.d < bd) {
        bd = s.d;
        // stand 1.6m off the wall, on the street side
        const ux = (mid[0] - s.px) / (s.d || 1e-6), uz = (mid[1] - s.pz) / (s.d || 1e-6);
        best = { x: s.px + ux * 1.6, z: s.pz + uz * 1.6, bi };
      }
    }
  }
  return best || { x: mid[0], z: mid[1], bi: -1 };
}

export class Places {
  constructor(world, scene) {
    this.world = world;
    this.home = findDoor(world, 'Greek Street', { x: 260, z: -180 });
    this.garage = findDoor(world, 'Brewer Street', { x: -140, z: 140 });
    doorMarker(scene, this.home.x, this.home.z, 0xffd23e, 'HOME');
    doorMarker(scene, this.garage.x, this.garage.z, 0x54c8ff, 'GARAGE');
    // a parking forecourt beside the garage door for newly bought cars
    const free = world.freeSpot(this.garage.x + 4, this.garage.z + 4);
    this.forecourt = free;
  }

  nearHome(p, d = 3.2) { return Math.hypot(p.x - this.home.x, p.z - this.home.z) < d; }
  nearGarage(p, d = 3.6) { return Math.hypot(p.x - this.garage.x, p.z - this.garage.z) < d; }
}
