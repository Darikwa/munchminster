// MUNCHMINSTER — Pac-Man loose on the real streets of Soho, London.
// Bootstrap, input, game state machine and the main loop.
import * as THREE from 'three';
import { World } from './world.js';
import { Player } from './player.js';
import { Ghosts } from './ghosts.js';
import { Traffic } from './traffic.js';
import { Pellets } from './pellets.js';
import { CameraRig, CAM_MODES } from './camera.js';
import { HUD } from './hud.js';
import { Sound } from './audio.js';

const app = document.getElementById('app');
const overlay = document.getElementById('overlay');
const startBtn = document.getElementById('startBtn');
const loadingEl = document.getElementById('loading');

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
app.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x9db8d8);
scene.fog = new THREE.Fog(0x9db8d8, 140, 520);

const camera = new THREE.PerspectiveCamera(62, innerWidth / innerHeight, 0.1, 900);
camera.position.set(0, 40, 60);

window.addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

// ---------- input ----------
const input = { f: 0, b: 0, l: 0, r: 0, sprint: 0, jump: 0, jumpHeld: 0 };
const sound = new Sound();
let rig = null, hudRef = null;
window.addEventListener('keydown', e => {
  if (e.repeat) return;
  if (e.code.startsWith('Arrow')) e.preventDefault();
  switch (e.code) {
    case 'KeyW': case 'ArrowUp': input.f = 1; break;
    case 'KeyS': case 'ArrowDown': input.b = 1; break;
    case 'KeyA': case 'ArrowLeft': input.l = 1; break;
    case 'KeyD': case 'ArrowRight': input.r = 1; break;
    case 'ShiftLeft': case 'ShiftRight': input.sprint = 1; break;
    case 'Space': input.jump = 1; input.jumpHeld = 1; e.preventDefault(); break;
    case 'KeyC': if (rig && hudRef) hudRef.setCam(rig.cycle()); break;
    case 'KeyM': sound.muted = !sound.muted; break;
  }
});
window.addEventListener('keyup', e => {
  switch (e.code) {
    case 'KeyW': case 'ArrowUp': input.f = 0; break;
    case 'KeyS': case 'ArrowDown': input.b = 0; break;
    case 'KeyA': case 'ArrowLeft': input.l = 0; break;
    case 'KeyD': case 'ArrowRight': input.r = 0; break;
    case 'ShiftLeft': case 'ShiftRight': input.sprint = 0; break;
    case 'Space': input.jump = 0; input.jumpHeld = 0; break;
  }
});
// A keyup can be lost when the tab/app loses focus mid-press — the character
// would then run into a corner forever and new presses seem to do nothing.
// Any focus loss releases every key.
function releaseAllInput() {
  input.f = input.b = input.l = input.r = 0;
  input.sprint = input.jump = input.jumpHeld = 0;
}
window.addEventListener('blur', releaseAllInput);
document.addEventListener('visibilitychange', () => { if (document.hidden) releaseAllInput(); });

// ---------- game ----------
const game = {
  state: 'loading', // loading | title | playing | dead | over | won
  score: 0,
  lives: 3,
};

let world, player, ghosts, traffic, pellets, hud;

async function boot() {
  const res = await fetch('./data/london.json');
  const data = await res.json();

  world = new World(data);
  scene.add(world.group);

  // spawn: Soho Square garden; ghost home: Golden Square
  const spawnNode = world.graph.nearest(222, -287);
  const sn = world.graph.nodes[spawnNode];
  player = new Player(world, { x: sn.x, z: sn.z });
  scene.add(player.root);

  ghosts = new Ghosts(world, scene, { x: -222, z: 66 });
  traffic = new Traffic(world, scene, 26);
  pellets = new Pellets(world, scene);
  hud = new HUD(world);
  hudRef = hud;
  rig = new CameraRig(camera, renderer.domElement, world);
  rig.smoothPos.set(sn.x, 30, sn.z + 40);
  rig.smoothLook.set(sn.x, 0, sn.z);

  loadingEl.style.display = 'none';
  startBtn.style.display = 'inline-block';
  game.state = 'title';

  // debug/testing hook (harmless in production)
  window.__mm = { game, get player() { return player; }, get ghosts() { return ghosts; }, get pellets() { return pellets; }, get world() { return world; }, get rig() { return rig; }, get traffic() { return traffic; }, input };
}

startBtn.addEventListener('click', () => {
  overlay.style.display = 'none';
  sound._ac(); // unlock audio on user gesture
  if (game.state === 'over' || game.state === 'won') resetGame();
  game.state = 'playing';
  hud.toast('EAT SOHO', 1600);
});

function resetGame() {
  game.score = 0;
  game.lives = 3;
  location.reload(); // simplest clean slate — everything rebuilds from data
}

function loseLife(reason) {
  sound.hurt();
  game.lives--;
  hud.toast(reason, 2000);
  if (game.lives <= 0) {
    game.state = 'over';
    showOverlay('GAME OVER',
      `The ghosts of Soho got you. Final score: ${game.score.toLocaleString()}.`,
      'TRY AGAIN');
  } else {
    player.respawn();
  }
}

function showOverlay(title, body, btn) {
  overlay.style.display = 'flex';
  overlay.querySelector('h1').textContent = title;
  overlay.querySelector('h2').textContent = 'MUNCHMINSTER · SOHO, LONDON';
  document.getElementById('overlay-body').textContent = body;
  document.getElementById('overlay-keys').textContent = '';
  startBtn.textContent = btn;
  startBtn.style.display = 'inline-block';
}

const cbs = {
  pellet() { game.score += 10; sound.pellet(); },
  orb() {
    game.score += 50;
    sound.orb();
    ghosts.frighten();
    hud.toast('GHOSTS FRIGHTENED — HUNT THEM DOWN', 2200);
  },
  crown() { game.score += 500; sound.crown(); hud.toast('ROOFTOP CROWN +500', 1600); },
};

let last = performance.now();
function tick(now) {
  requestAnimationFrame(tick);
  const dt = Math.min((now - last) / 1000, 0.05);
  last = now;
  window.__fps = Math.round(1 / Math.max(dt, 1e-4)); // instantaneous, for perf checks
  if (!world) return;

  if (game.state === 'playing') {
    try {
    const camYaw = rig.update(dt, player);
    player.update(dt, input, camYaw);
    world.updateSun(player.pos.x, player.pos.z);
    pellets.update(dt, player, cbs);
    ghosts.update(dt, player,
      () => loseLife('CAUGHT BY ' + ghosts.ghosts.find(g => Math.hypot(g.pos.x - player.pos.x, g.pos.z - player.pos.z) < 3)?.def.name || 'A GHOST'),
      (g, chain) => {
        const pts = 200 * Math.pow(2, chain - 1);
        game.score += pts;
        sound.ghost();
        hud.toast(g.def.name + ' EATEN +' + pts, 1500);
      });
    traffic.update(dt, player, () => loseLife('HIT BY TRAFFIC'));
    if (player.rescued) {
      player.rescued = false;
      hud.toast('UNSTUCK — BACK ON THE STREET', 1800);
    }
    hud.update(dt, { score: game.score, lives: game.lives, pellets, player, ghosts });

    if (pellets.remaining === 0) {
      game.state = 'won';
      sound.win();
      showOverlay('LONDON CLEARED',
        `You ate every pellet in Soho. Final score: ${game.score.toLocaleString()}. The West End is yours.`,
        'PLAY AGAIN');
    }
    } catch (err) {
      // one bad frame must never freeze the whole game
      if (!window.__mmErrLogged) { console.error('frame error:', err); window.__mmErrLogged = true; }
    }
  } else if (game.state === 'title' || game.state === 'over' || game.state === 'won') {
    // idle cinematic drift behind the overlay
    const t = now / 1000;
    camera.position.set(Math.sin(t * 0.08) * 180, 90, Math.cos(t * 0.08) * 180);
    camera.lookAt(0, 10, 0);
  }

  renderer.render(scene, camera);
}

boot().catch(err => {
  loadingEl.textContent = 'FAILED TO LOAD: ' + err.message;
  console.error(err);
});
requestAnimationFrame(tick);
