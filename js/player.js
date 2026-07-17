// The playable action figure: an articulated humanoid with fully procedural
// animation — weight, foot planting, counter-swinging arms, lean into turns,
// breathing at idle, wall climbing. No robotic tweens: everything is eased.
import * as THREE from 'three';
import { pointInPolygon } from './geo.js';

const SKIN = 0xd9a066, JEANS = 0x2c4a70, SHOE = 0xf2f2f2, HAIR = 0x2b2118;

function limb(w, h, d, color, ox = 0, oy = 0, oz = 0) {
  const g = new THREE.Group();
  const geo = new THREE.BoxGeometry(w, h, d, 1, 1, 1);
  geo.translate(ox, oy, oz);
  const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color, roughness: 0.75 }));
  m.castShadow = true;
  g.add(m);
  g.mesh = m;
  return g;
}

export class Player {
  constructor(world, spawn, opts = {}) {
    this.world = world;
    this.spawn = { ...spawn };
    this.HOODIE = opts.hoodie || 0xffc627;   // player 2 gets their own colour
    this.HOOD_TRIM = opts.trim || 0xe0a915;
    this.energyMul = 1;                       // low energy slows you down
    this.pos = new THREE.Vector3(spawn.x, 0, spawn.z);
    this.vel = new THREE.Vector3();
    this.heading = 0;           // facing angle
    this.speed = 0;             // smoothed planar speed
    this.groundY = 0;
    this.roofBi = -1;
    this.state = 'ground';      // ground | air | climb
    this.climbBi = -1;
    this.phase = 0;             // walk cycle phase
    this.lean = 0;
    this.stumble = 0;
    this.invuln = 3; // spawn protection
    this.inVehicle = false;

    this._build();
  }

  _build() {
    const root = new THREE.Group();
    this.root = root;

    this.pelvis = new THREE.Group();
    this.pelvis.position.y = 0.96;
    root.add(this.pelvis);

    const hips = limb(0.4, 0.22, 0.26, JEANS, 0, 0, 0);
    this.pelvis.add(hips);

    this.torso = new THREE.Group();
    this.torso.position.y = 0.12;
    this.pelvis.add(this.torso);
    const chest = limb(0.48, 0.52, 0.3, this.HOODIE, 0, 0.28, 0);
    this.torso.add(chest);
    this.chest = chest;
    // hood detail
    const hood = limb(0.34, 0.12, 0.18, this.HOOD_TRIM, 0, 0.52, -0.1);
    this.torso.add(hood);

    this.neck = new THREE.Group();
    this.neck.position.y = 0.58;
    this.torso.add(this.neck);
    const head = limb(0.26, 0.28, 0.26, SKIN, 0, 0.16, 0);
    this.neck.add(head);
    const hair = limb(0.28, 0.1, 0.28, HAIR, 0, 0.32, -0.01);
    this.neck.add(hair);
    // simple face: eyes so the camera reads direction
    const eyeGeo = new THREE.BoxGeometry(0.045, 0.05, 0.02);
    const eyeMat = new THREE.MeshStandardMaterial({ color: 0x1a1a1a });
    for (const s of [-1, 1]) {
      const e = new THREE.Mesh(eyeGeo, eyeMat);
      e.position.set(0.065 * s, 0.18, 0.135);
      this.neck.add(e);
    }

    const mkArm = (side) => {
      const shoulder = new THREE.Group();
      shoulder.position.set(0.31 * side, 0.5, 0);
      this.torso.add(shoulder);
      const upper = limb(0.14, 0.34, 0.15, this.HOODIE, 0, -0.17, 0);
      shoulder.add(upper);
      const elbow = new THREE.Group();
      elbow.position.y = -0.34;
      shoulder.add(elbow);
      const fore = limb(0.12, 0.3, 0.13, SKIN, 0, -0.15, 0);
      elbow.add(fore);
      const hand = limb(0.11, 0.1, 0.12, SKIN, 0, -0.34, 0);
      elbow.add(hand);
      return { shoulder, elbow };
    };
    this.armL = mkArm(-1);
    this.armR = mkArm(1);

    const mkLeg = (side) => {
      const hip = new THREE.Group();
      hip.position.set(0.13 * side, -0.08, 0);
      this.pelvis.add(hip);
      const thigh = limb(0.17, 0.42, 0.19, JEANS, 0, -0.21, 0);
      hip.add(thigh);
      const knee = new THREE.Group();
      knee.position.y = -0.44;
      hip.add(knee);
      const shin = limb(0.14, 0.4, 0.16, JEANS, 0, -0.2, 0);
      knee.add(shin);
      const foot = limb(0.15, 0.1, 0.28, SHOE, 0, -0.44, 0.06);
      knee.add(foot);
      return { hip, knee };
    };
    this.legL = mkLeg(-1);
    this.legR = mkLeg(1);
  }

  respawn() {
    this.pos.set(this.spawn.x, 0, this.spawn.z);
    this.vel.set(0, 0, 0);
    this.state = 'ground';
    this.roofBi = -1;
    this.groundY = 0;
    this.invuln = 2.5;
    this.inVehicle = false;
    this.root.visible = true;
  }

  update(dt, input, camYaw) {
    const w = this.world;
    if (this.invuln > 0) this.invuln -= dt;
    if (this.stumble > 0) this.stumble -= dt;

    // --- movement intent relative to camera ---
    let ix = 0, iz = 0;
    if (input.f) { ix += Math.sin(camYaw); iz += Math.cos(camYaw); }
    if (input.b) { ix -= Math.sin(camYaw); iz -= Math.cos(camYaw); }
    if (input.l) { ix += Math.cos(camYaw); iz -= Math.sin(camYaw); }
    if (input.r) { ix -= Math.cos(camYaw); iz += Math.sin(camYaw); }
    const mag = Math.hypot(ix, iz);
    if (mag > 0) { ix /= mag; iz /= mag; }
    // two honest gaits: a human walking pace, and a proper sprint you have to
    // wind up into — the difference is meant to be felt, not implied
    const WALK = 3.0, SPRINT = 9.8;
    const wantSpeed = mag > 0 ? (input.sprint ? SPRINT : WALK) * (this.stumble > 0 ? 0.4 : 1) * (this.energyMul || 1) : 0;

    if (this.state === 'climb') {
      this._updateClimb(dt, input, ix, iz);
    } else {
      // exponential approach: quick to walking pace, a gathering ~0.8s build
      // to full sprint, firm two-step stop
      let k;
      if (wantSpeed > this.speed) k = this.speed < WALK + 0.5 ? 9 : 3.6;
      else k = 7.5;
      this.speed += (wantSpeed - this.speed) * Math.min(1, k * dt);
      if (Math.abs(wantSpeed - this.speed) < 0.02) this.speed = wantSpeed;
      if (mag > 0) {
        const target = Math.atan2(ix, iz);
        let d = target - this.heading;
        while (d > Math.PI) d -= 2 * Math.PI;
        while (d < -Math.PI) d += 2 * Math.PI;
        // sprinting carves wider turns — you cannot pivot at 10 m/s
        const turnRate = THREE.MathUtils.lerp(11, 4.5, THREE.MathUtils.clamp((this.speed - WALK) / (SPRINT - WALK), 0, 1));
        const turn = Math.min(Math.abs(d), dt * turnRate) * Math.sign(d);
        this.heading += turn;
        this.lean += (THREE.MathUtils.clamp(d * this.speed * 0.05, -0.3, 0.3) - this.lean) * Math.min(1, dt * 6);
      } else {
        this.lean *= Math.max(0, 1 - dt * 6);
      }

      const stepX = Math.sin(this.heading) * this.speed * dt;
      const stepZ = Math.cos(this.heading) * this.speed * dt;
      let nx = this.pos.x + stepX, nz = this.pos.z + stepZ;

      // roof walking: constrain to rooftop, fall off edges
      if (this.roofBi >= 0) {
        const b = w.buildings[this.roofBi];
        // check against OUR roof polygon directly — OSM footprints overlap,
        // so buildingAt() can legitimately return a different building here
        const inside = pointInPolygon(nx, nz, b.p);
        if (!inside) {
          // walked off the roof edge
          this.roofBi = -1;
          this.groundY = 0;
        }
        this.pos.x = nx; this.pos.z = nz;
      } else {
        const col = w.collide(nx, nz, 0.45);
        this.pos.x = col.x; this.pos.z = col.z;
        // overlapping footprints can defeat the push-out and wedge us inside
        // a wall — if we're still inside a building, snap to the nearest
        // clear spot instead of jittering in the corner forever
        if (col.hit && w.buildingAt(this.pos.x, this.pos.z) >= 0) {
          const free = w.freeSpot(this.pos.x, this.pos.z);
          this.pos.x = free.x; this.pos.z = free.z;
        }
        this.wallHit = col.hit ? { nx: col.wallNX, nz: col.wallNZ, bi: col.bi } : null;
        // start climbing: pushing into a wall while holding jump (works from ground or mid-air)
        if (col.hit && input.jumpHeld && mag > 0 && col.bi >= 0) {
          const b = w.buildings[col.bi];
          if (b.h <= 40 && this.pos.y < b.h - 0.5) { // climbable
            this.state = 'climb';
            this.climbBi = col.bi;
            this.climbN = { x: col.wallNX, z: col.wallNZ };
            this.vel.y = 0;
            input.jump = false;
          }
        }
      }

      // vertical
      const onGround = this.pos.y <= this.groundY + 0.001;
      if (input.jump && onGround && this.state !== 'climb') {
        this.vel.y = 6.4;
        input.jump = false;
      }
      if (this.state !== 'climb') {
        this.vel.y -= 22 * dt;
        this.pos.y += this.vel.y * dt;
        // falling onto a rooftop (terrace parkour): land on any building
        // whose roof we pass through this frame
        if (this.vel.y < 0 && this.roofBi < 0 && this.pos.y > 0.5) {
          const bi = w.buildingAt(this.pos.x, this.pos.z);
          if (bi >= 0) {
            const bh = w.buildings[bi].h;
            if (this.pos.y <= bh && this.pos.y > bh - 2.2) {
              this.roofBi = bi;
              this.groundY = bh;
              this.pos.y = bh;
              this.vel.y = 0;
            }
          }
        }
        if (this.pos.y <= this.groundY) {
          if (this.vel.y < -14) this.stumble = 0.7; // heavy landing
          this.pos.y = this.groundY;
          this.vel.y = 0;
        }
        this.state = this.pos.y > this.groundY + 0.05 ? 'air' : 'ground';
      }

      // falling from a roof: once below old roof height over street, ground is street
      if (this.roofBi < 0 && this.groundY > 0) this.groundY = 0;
      if (this.roofBi >= 0) this.groundY = w.buildings[this.roofBi].h;
    }

    // stuck watchdog: pressing movement but not actually moving for a couple
    // of seconds means we're wedged in geometry — rescue to the nearest street
    if (mag > 0 && this.state === 'ground') {
      const moved = Math.hypot(this.pos.x - (this._lastX ?? this.pos.x), this.pos.z - (this._lastZ ?? this.pos.z));
      if (moved < 0.012 && this.speed > 1) {
        this._stuckT = (this._stuckT || 0) + dt;
        if (this._stuckT > 2.2) {
          const n = this.world.graph.nodes[this.world.graph.nearest(this.pos.x, this.pos.z)];
          this.pos.x = n.x; this.pos.z = n.z;
          this.roofBi = -1; this.groundY = 0; this.pos.y = 0; this.vel.y = 0;
          this._stuckT = 0;
          this.rescued = true; // main.js shows a toast
        }
      } else this._stuckT = 0;
    } else this._stuckT = 0;
    this._lastX = this.pos.x; this._lastZ = this.pos.z;

    // gait phase driven by distance travelled, so feet plant believably;
    // sprint strides are much longer, so cadence-per-metre drops
    const runBlend = THREE.MathUtils.clamp((this.speed - 3.0) / 6.8, 0, 1);
    this.phase += this.speed * dt * THREE.MathUtils.lerp(1.85, 1.05, runBlend);
    this.runBlend = runBlend;

    this._pose(dt);
    this.root.position.copy(this.pos);
    this.root.rotation.y = this.heading;
    this.root.rotation.z = -this.lean;
  }

  _updateClimb(dt, input, ix, iz) {
    const w = this.world;
    const b = w.buildings[this.climbBi];
    this.speed = 0;
    // ascend
    this.pos.y += 2.6 * dt;
    this.phase += dt * 6;
    // face the wall
    const face = Math.atan2(this.climbN.x, this.climbN.z);
    this.heading = face;
    // hug the wall
    const col = w.collide(this.pos.x + this.climbN.x * 0.2, this.pos.z + this.climbN.z * 0.2, 0.42);
    this.pos.x = col.x; this.pos.z = col.z;
    if (this.pos.y >= b.h + 0.05) {
      // mantle onto the roof
      this.pos.x += this.climbN.x * 1.1;
      this.pos.z += this.climbN.z * 1.1;
      if (pointInPolygon(this.pos.x, this.pos.z, b.p)) {
        this.roofBi = this.climbBi;
        this.groundY = b.h;
        this.pos.y = b.h;
      } else {
        this.pos.y = b.h; // edge case: fell back outside
      }
      this.state = 'ground';
      this.vel.y = 0;
    } else if (input.b) {
      // let go
      this.state = 'air';
      this.vel.y = 0;
    }
  }

  // ---------- procedural posing ----------
  _pose(dt) {
    const t = performance.now() / 1000;
    const ph = this.phase;
    const spd = this.speed;
    const run = this.runBlend || 0;
    const walk = THREE.MathUtils.clamp(spd / 3, 0, 1);

    if (this.state === 'climb') {
      // alternating reach, knees driving
      const c = Math.sin(ph * 2.2);
      this.armL.shoulder.rotation.x = -2.6 + c * 0.5;
      this.armR.shoulder.rotation.x = -2.6 - c * 0.5;
      this.armL.elbow.rotation.x = 0.5; this.armR.elbow.rotation.x = 0.5;
      this.legL.hip.rotation.x = -0.9 + Math.max(0, -c) * 0.9;
      this.legR.hip.rotation.x = -0.9 + Math.max(0, c) * 0.9;
      this.legL.knee.rotation.x = 1.2; this.legR.knee.rotation.x = 1.2;
      this.torso.rotation.x = 0.35;
      this.pelvis.position.y = 0.96;
      this.neck.rotation.x = -0.5;
      return;
    }

    if (this.state === 'air') {
      // tucked jump
      this.legL.hip.rotation.x = -0.7; this.legR.hip.rotation.x = -0.4;
      this.legL.knee.rotation.x = 1.1; this.legR.knee.rotation.x = 0.9;
      this.armL.shoulder.rotation.x = -0.9; this.armR.shoulder.rotation.x = -0.9;
      this.armL.elbow.rotation.x = -0.5; this.armR.elbow.rotation.x = -0.5;
      this.torso.rotation.x = 0.15;
      return;
    }

    if (walk < 0.03) {
      // idle: breathing, micro-sway — alive, not frozen
      const br = Math.sin(t * 1.9);
      this.pelvis.position.y = 0.96 + Math.sin(t * 1.9) * 0.008;
      this.torso.rotation.x = 0.02 + br * 0.012;
      this.torso.rotation.y = Math.sin(t * 0.4) * 0.05;
      this.chest.scale.set(1, 1 + br * 0.015, 1 + br * 0.02);
      this.armL.shoulder.rotation.x = 0.06 + br * 0.02;
      this.armR.shoulder.rotation.x = 0.06 - br * 0.02;
      this.armL.shoulder.rotation.z = 0.1; this.armR.shoulder.rotation.z = -0.1;
      this.armL.elbow.rotation.x = -0.14; this.armR.elbow.rotation.x = -0.14;
      this.legL.hip.rotation.x = 0; this.legR.hip.rotation.x = 0;
      this.legL.knee.rotation.x = 0.03; this.legR.knee.rotation.x = 0.03;
      this.neck.rotation.y = Math.sin(t * 0.31) * 0.22; // glances around
      this.neck.rotation.x = Math.sin(t * 0.23) * 0.05;
      return;
    }

    // two distinct gaits blended by run factor:
    // walk — upright, relaxed arms, short strides, gentle bob
    // sprint — deep forward lean, pumping bent arms, high knees, long strides
    const stride = THREE.MathUtils.lerp(0.42 * walk, 1.02, run);
    const sL = Math.sin(ph), sR = Math.sin(ph + Math.PI);
    this.legL.hip.rotation.x = sL * stride;
    this.legR.hip.rotation.x = sR * stride;
    // knee flexes on the swing-through, near-straight at plant; high heels at sprint
    const kneeAmp = THREE.MathUtils.lerp(0.75, 1.7, run) * walk;
    this.legL.knee.rotation.x = Math.max(0.05, -Math.cos(ph)) * kneeAmp;
    this.legR.knee.rotation.x = Math.max(0.05, Math.cos(ph)) * kneeAmp;
    // arms counter-swing; walking arms hang, sprint arms pump from the shoulder
    const armAmp = THREE.MathUtils.lerp(0.3 * walk, 0.9, run);
    this.armL.shoulder.rotation.x = sR * armAmp;
    this.armR.shoulder.rotation.x = sL * armAmp;
    this.armL.shoulder.rotation.z = 0.08 + run * 0.06; this.armR.shoulder.rotation.z = -0.08 - run * 0.06;
    const elbowBase = THREE.MathUtils.lerp(-0.22, -1.5, run);
    this.armL.elbow.rotation.x = elbowBase - Math.max(0, sR) * 0.25 * walk * (1 - run);
    this.armR.elbow.rotation.x = elbowBase - Math.max(0, sL) * 0.25 * walk * (1 - run);
    // vertical bob: two footfalls per cycle; sprint bounces, walk barely dips
    const bobAmp = THREE.MathUtils.lerp(0.035, 0.095, run);
    const bob = Math.abs(Math.cos(ph)) * bobAmp;
    this.pelvis.position.y = 0.96 - bobAmp + bob + run * 0.03;
    // pelvis counter-rotation + torso twist — the human signature
    this.pelvis.rotation.y = Math.sin(ph) * THREE.MathUtils.lerp(0.09, 0.17, run) * walk;
    this.torso.rotation.y = -Math.sin(ph) * THREE.MathUtils.lerp(0.14, 0.26, run) * walk;
    this.torso.rotation.x = THREE.MathUtils.lerp(0.04 * walk, 0.34, run) + (this.stumble > 0 ? 0.3 : 0);
    // head stays level, eyes on where you're going
    this.neck.rotation.y = Math.sin(ph) * 0.06 * walk;
    this.neck.rotation.x = -0.04 - run * 0.16;
    this.chest.scale.set(1, 1, 1);
  }
}
