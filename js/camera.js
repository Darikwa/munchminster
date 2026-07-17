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

    // speed feel: FOV opens up and the camera hangs back as the sprint builds
    const sprintF = THREE.MathUtils.clamp((player.speed - 3.2) / 6.4, 0, 1);
    const targetFov = this.mode === 3 ? 62 : 62 + sprintF * 13;
    this._fov = this._fov === undefined ? 62 : this._fov + (targetFov - this._fov) * Math.min(1, dt * 5);
    if (Math.abs(this.camera.fov - this._fov) > 0.05) {
      this.camera.fov = this._fov;
      this.camera.updateProjectionMatrix();
    }

    // riding or driving: sit higher and further back so the vehicle roof
    // never swallows the camera
    const veh = player.inVehicle ? 1 : 0;

    // underground platform: fixed interior framing — the street chase logic
    // (heights, occlusion) would climb out through the station ceiling
    if (p.y < -5) {
      want.set(p.x - 8.5, p.y + 2.7, p.z + 1.6);
      look.set(p.x + 3.5, p.y + 1.0, p.z - 2.0);
      const kk = 1 - Math.exp(-dt * 7);
      this.smoothPos.lerp(want, kk);
      this.smoothLook.lerp(look, 1 - Math.exp(-dt * 10));
      this.camera.position.copy(this.smoothPos);
      this.camera.lookAt(this.smoothLook);
      return Math.PI / 2;
    }

    switch (this.mode) {
      case 0: { // chase
        const d = this.dist + sprintF * 2.2 + veh * 3.5;
        want.set(
          p.x - Math.sin(this.yaw) * Math.cos(this.pitch) * d,
          p.y + 1.6 + veh * 2.2 + Math.sin(this.pitch) * d,
          p.z - Math.cos(this.yaw) * Math.cos(this.pitch) * d);
        look.set(p.x, p.y + 1.5 + veh * 0.8, p.z);
        break;
      }
      case 1: { // shoulder — tight, over right shoulder; hangs back at sprint
        const yaw = this.yaw;
        const back = 2.6 + sprintF * 1.6;
        const sx = Math.cos(yaw) * 0.9, sz = -Math.sin(yaw) * 0.9;
        want.set(
          p.x - Math.sin(yaw) * back + sx,
          p.y + 1.9 + sprintF * 0.3,
          p.z - Math.cos(yaw) * back + sz);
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
