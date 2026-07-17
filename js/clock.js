// The living clock: starts at real London time, runs at one game-minute per
// real second, and drives a full day cycle — sun position, light colour,
// sky, fog, street lamps, exposure. Dawn, day, dusk, night.
import * as THREE from 'three';

// keyframes across 24h: [hour, sun intensity, sun colour, hemi, ambient,
// sky tint, fog colour, lamp glow, exposure]
const KEYS = [
  [0.0, 0.10, 0x8fa8d8, 0.30, 0.28, 0x232c44, 0x141a28, 2.2, 0.88],
  [4.5, 0.10, 0x8fa8d8, 0.30, 0.28, 0x232c44, 0x141a28, 2.2, 0.88],
  [6.5, 0.85, 0xffb070, 0.85, 0.55, 0xd8a878, 0x8a7a88, 1.2, 0.98],
  [9.0, 1.80, 0xfff2dd, 1.50, 0.85, 0xffffff, 0xcfd9e8, 0.15, 1.05],
  [16.5, 1.80, 0xfff2dd, 1.50, 0.85, 0xffffff, 0xcfd9e8, 0.15, 1.05],
  [19.0, 1.00, 0xff9a58, 0.95, 0.60, 0xe8a070, 0x9a7a80, 1.0, 0.98],
  [21.5, 0.18, 0x8fa8d8, 0.38, 0.30, 0x2c3a5c, 0x1a2234, 2.2, 0.90],
  [24.0, 0.10, 0x8fa8d8, 0.30, 0.28, 0x232c44, 0x141a28, 2.2, 0.88],
];

const _a = new THREE.Color(), _b = new THREE.Color();
function lerpKeys(h) {
  let i = 0;
  while (i < KEYS.length - 2 && KEYS[i + 1][0] < h) i++;
  const A = KEYS[i], B = KEYS[i + 1];
  const t = THREE.MathUtils.clamp((h - A[0]) / Math.max(0.001, B[0] - A[0]), 0, 1);
  const mix = (x, y) => x + (y - x) * t;
  const col = (x, y) => _a.setHex(x).lerp(_b.setHex(y), t).getHex();
  return {
    sunI: mix(A[1], B[1]), sunC: col(A[2], B[2]),
    hemi: mix(A[3], B[3]), amb: mix(A[4], B[4]),
    sky: col(A[5], B[5]), fog: col(A[6], B[6]),
    lamp: mix(A[7], B[7]), exp: mix(A[8], B[8]),
  };
}

export class DayClock {
  constructor(world, renderer, scene, startH = -1) {
    this.world = world;
    this.renderer = renderer;
    this.scene = scene;
    if (startH >= 0) this.h = startH;
    else {
      const now = new Date();
      this.h = now.getHours() + now.getMinutes() / 60; // real local (London) time
    }
    this.lastHourMark = Math.floor(this.h);
  }

  get phase() {
    const h = this.h;
    if (h < 5.5 || h >= 21.5) return 'night';
    if (h < 8.5) return 'dawn';
    if (h < 18) return 'day';
    return 'dusk';
  }

  get hhmm() {
    const hh = Math.floor(this.h).toString().padStart(2, '0');
    const mm = Math.floor((this.h % 1) * 60).toString().padStart(2, '0');
    return hh + ':' + mm;
  }

  // returns the hour number when a new hour strikes (for church bells), else 0
  update(dt) {
    this.h = (this.h + dt / 60) % 24; // one game-minute per real second
    const k = lerpKeys(this.h);
    const w = this.world;
    w.sun.intensity = k.sunI;
    w.sun.color.setHex(k.sunC);
    w.hemi.intensity = k.hemi;
    w.amb.intensity = k.amb;
    w.sky.material.color.setHex(k.sky);
    this.scene.fog.color.setHex(k.fog);
    if (w.lampHeadMat) w.lampHeadMat.emissiveIntensity = k.lamp;
    this.renderer.toneMappingExposure = k.exp;
    // sun tracks across the sky: east at 06:00, overhead 12:00, west 18:00
    const az = ((this.h - 6) / 12) * Math.PI;
    const el = Math.max(0.12, Math.sin(az));
    w.sunVec = {
      x: -Math.cos(az) * 200,
      y: 60 + el * 160,
      z: -70,
    };
    const struck = Math.floor(this.h);
    if (struck !== this.lastHourMark) {
      this.lastHourMark = struck;
      return struck;
    }
    return 0;
  }

  // resting at home: wake at 08:00 next morning
  wakeMorning() { this.h = 8; this.lastHourMark = 8; }
}
