// Camera director: chase, shoulder, cinematic orbit and retro top-down,
// with mouse orbit, wheel zoom and smooth spring follow.
import * as THREE from 'three';

export const CAM_MODES = ['CHASE CAM', 'SHOULDER CAM', 'CINEMATIC', 'RETRO TOP-DOWN'];

export class CameraRig {
  constructor(camera, dom, world) {
    this.camera = camera;
    this.world = world;
    this.mode = 0;
    this.yaw = Math.PI;      // orbit yaw around player
    this.pitch = 0.32;
    this.dist = 9;
    this.smoothPos = new THREE.Vector3();
    this.smoothLook = new THREE.Vector3();
    this._drag = null;

    dom.addEventListener('mousedown', e => { this._drag = { x: e.clientX, y: e.clientY }; });
    window.addEventListener('mouseup', () => { this._drag = null; });
    window.addEventListener('mousemove', e => {
      if (!this._drag) return;
      this.yaw -= (e.clientX - this._drag.x) * 0.005;
      this.pitch = THREE.MathUtils.clamp(this.pitch + (e.clientY - this._drag.y) * 0.004, -0.1, 1.2);
      this._drag = { x: e.clientX, y: e.clientY };
    });
    dom.addEventListener('wheel', e => {
      this.dist = THREE.MathUtils.clamp(this.dist + e.deltaY * 0.01, 4, 26);
    }, { passive: true });
  }

  cycle() { this.mode = (this.mode + 1) % CAM_MODES.length; return CAM_MODES[this.mode]; }

  update(dt, player) {
    const p = player.pos;
    const t = performance.now() / 1000;
    let want = new THREE.Vector3(), look = new THREE.Vector3();

    switch (this.mode) {
      case 0: { // chase
        const d = this.dist;
        want.set(
          p.x - Math.sin(this.yaw) * Math.cos(this.pitch) * d,
          p.y + 1.6 + Math.sin(this.pitch) * d,
          p.z - Math.cos(this.yaw) * Math.cos(this.pitch) * d);
        look.set(p.x, p.y + 1.5, p.z);
        break;
      }
      case 1: { // shoulder — tight, over right shoulder
        const yaw = this.yaw;
        const sx = Math.cos(yaw) * 0.9, sz = -Math.sin(yaw) * 0.9;
        want.set(
          p.x - Math.sin(yaw) * 2.6 + sx,
          p.y + 1.9,
          p.z - Math.cos(yaw) * 2.6 + sz);
        look.set(p.x + Math.sin(yaw) * 8 + sx, p.y + 1.5, p.z + Math.cos(yaw) * 8 + sz);
        break;
      }
      case 2: { // cinematic slow orbit, wide
        const a = t * 0.14;
        want.set(p.x + Math.sin(a) * 22, p.y + 13, p.z + Math.cos(a) * 22);
        look.set(p.x, p.y + 2, p.z);
        break;
      }
      case 3: { // retro top-down — the original Pac-Man view over real London
        want.set(p.x, p.y + 65, p.z + 0.01);
        look.set(p.x, p.y, p.z);
        break;
      }
    }

    // occlusion: never let the camera sit inside a building — walk the ray
    // from the player's head to the wanted position and stop at the first wall
    if ((this.mode === 0 || this.mode === 1) && this.world) {
      const fx = look.x, fy = look.y, fz = look.z;
      const dx = want.x - fx, dy = want.y - fy, dz = want.z - fz;
      const dist = Math.hypot(dx, dz);
      const steps = Math.max(2, Math.ceil(dist / 0.7));
      for (let i = 2; i <= steps; i++) {
        const t = i / steps;
        const sx = fx + dx * t, sy = fy + dy * t, sz = fz + dz * t;
        const bi = this.world.buildingAt(sx, sz);
        if (bi >= 0 && sy < this.world.buildings[bi].h + 0.5) {
          const tt = Math.max(0.08, (i - 1.5) / steps);
          want.set(fx + dx * tt, Math.max(fy + dy * tt, 1.2), fz + dz * tt);
          break;
        }
      }
    }

    const k = 1 - Math.exp(-dt * (this.mode === 3 ? 4 : 7));
    this.smoothPos.lerp(want, k);
    this.smoothLook.lerp(look, 1 - Math.exp(-dt * 10));
    this.camera.position.copy(this.smoothPos);
    this.camera.lookAt(this.smoothLook);
    // the yaw that WASD should be relative to
    return this.mode === 3 ? Math.PI : Math.atan2(
      this.smoothLook.x - this.camera.position.x,
      this.smoothLook.z - this.camera.position.z);
  }
}
