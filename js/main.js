// MUNCHMINSTER — story mode. Pac-Man × creature-hunting in real Soho:
// earn money, ride buses and cabs, buy cars (mind the ULEZ), go home, rest.
import * as THREE from 'three';
import { World } from './world.js';
import { Player } from './player.js';
import { Ghosts } from './ghosts.js';
import { Traffic } from './traffic.js';
import { Pellets } from './pellets.js';
import { CameraRig, CAM_MODES } from './camera.js';
import { HUD } from './hud.js';
import { Sound } from './audio.js';
import { GameState, CARS, FARES } from './state.js';
import { Creatures, SPECIES } from './creatures.js';
import { Vehicles, DESTINATIONS } from './vehicles.js';
import { Places } from './places.js';
import { Missions } from './missions.js';
import { Tube, STATIONS } from './tube.js';

const app = document.getElementById('app');
const overlay = document.getElementById('overlay');
const startBtn = document.getElementById('startBtn');
const contBtn = document.getElementById('contBtn');
const loadingEl = document.getElementById('loading');
const cabMenuEl = document.getElementById('cabmenu');
const garageMenuEl = document.getElementById('garagemenu');
const homeMenuEl = document.getElementById('homemenu');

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
scene.fog = new THREE.Fog(0xcfd9e8, 150, 540);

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
let menuOpen = null; // 'cab' | 'garage' | 'home' | null

window.addEventListener('keydown', e => {
  if (e.repeat) return;
  if (e.code.startsWith('Arrow')) e.preventDefault();
  // menu-scoped keys
  if (menuOpen) {
    if (e.code === 'Escape') { closeMenus(true); return; }
    if (e.code.startsWith('Digit')) { menuDigit(Number(e.code.slice(5))); return; }
    return;
  }
  switch (e.code) {
    case 'KeyW': case 'ArrowUp': input.f = 1; break;
    case 'KeyS': case 'ArrowDown': input.b = 1; break;
    case 'KeyA': case 'ArrowLeft': input.l = 1; break;
    case 'KeyD': case 'ArrowRight': input.r = 1; break;
    case 'ShiftLeft': case 'ShiftRight': input.sprint = 1; break;
    case 'Space': input.jump = 1; input.jumpHeld = 1; e.preventDefault(); break;
    case 'KeyC': if (rig && hudRef) hudRef.setCam(rig.cycle()); break;
    case 'KeyM': sound.muted = !sound.muted; break;
    case 'KeyE': interact(); break;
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
function releaseAllInput() {
  input.f = input.b = input.l = input.r = 0;
  input.sprint = input.jump = input.jumpHeld = 0;
}
window.addEventListener('blur', releaseAllInput);
document.addEventListener('visibilitychange', () => { if (document.hidden) releaseAllInput(); });

// ---------- game ----------
const game = { state: 'loading', lives: 3 };
const gs = new GameState();
let world, player, ghosts, traffic, pellets, hud, creatures, vehicles, places, missions, tube;

async function boot() {
  const res = await fetch('./data/london.json');
  const data = await res.json();

  world = new World(data);
  scene.add(world.group);

  places = new Places(world, scene);
  player = new Player(world, { x: places.home.x, z: places.home.z });
  scene.add(player.root);

  ghosts = new Ghosts(world, scene, { x: -222, z: 66 });
  traffic = new Traffic(world, scene, 26);
  pellets = new Pellets(world, scene);
  creatures = new Creatures(world, scene, 3);
  hud = new HUD(world);
  hudRef = hud;
  missions = new Missions(gs);
  rig = new CameraRig(camera, renderer.domElement, world);
  rig.smoothPos.set(places.home.x, 30, places.home.z + 40);
  rig.smoothLook.set(places.home.x, 0, places.home.z);

  const hasSave = gs.load();
  vehicles = new Vehicles(world, scene, traffic, player, gs);
  tube = new Tube(world, scene, player, gs);
  traffic.safeZones.push({ x: places.home.x, z: places.home.z, r: 7 }, { x: places.garage.x, z: places.garage.z, r: 7 });
  for (const s of STATIONS) traffic.safeZones.push({ x: s.x, z: s.z, r: 6 });

  loadingEl.style.display = 'none';
  startBtn.style.display = 'inline-block';
  if (hasSave) {
    contBtn.style.display = 'inline-block';
    startBtn.textContent = 'NEW GAME';
  }
  game.state = 'title';

  window.__mm = { game, gs, get player() { return player; }, get ghosts() { return ghosts; }, get pellets() { return pellets; }, get world() { return world; }, get rig() { return rig; }, get traffic() { return traffic; }, get vehicles() { return vehicles; }, get creatures() { return creatures; }, get places() { return places; }, get missions() { return missions; }, get tube() { return tube; }, input };
}

function beginPlay() {
  overlay.style.display = 'none';
  sound._ac();
  game.state = 'playing';
  hud.setMission(missions.done ? 'FREE PLAY — SOHO IS YOURS' : missions.current.text);
  hud.toast('DAY ' + gs.day + ' — SOHO', 1600);
}
startBtn.addEventListener('click', () => {
  gs.wipe(); gs.reset();
  // fresh save needs fresh parked-car meshes cleared
  for (const id in vehicles.ownMeshes) { scene.remove(vehicles.ownMeshes[id]); delete vehicles.ownMeshes[id]; }
  game.lives = 3;
  player.pos.set(places.home.x, 0, places.home.z);
  beginPlay();
});
contBtn.addEventListener('click', () => { beginPlay(); });

// ---------- menus ----------
function openMenu(which) {
  menuOpen = which;
  releaseAllInput();
  if (which === 'cab') {
    document.getElementById('cabmenu-opts').innerHTML = DESTINATIONS.map(d =>
      `<div class="opt"><span><b>${d.key}</b> ${d.name}</span><span class="price">£${FARES.cab.toFixed(2)}</span></div>`).join('');
    cabMenuEl.style.display = 'block';
  } else if (which === 'garage') {
    const opts = Object.values(CARS).map((c, i) => {
      const owned = gs.owned.some(o => o.id === c.id);
      const afford = gs.canAfford(c.price);
      const tag = owned ? '<span class="good">OWNED</span>'
        : `<span class="${afford ? 'price' : 'bad'}">£${c.price}</span>`;
      const badge = c.ev ? '<span class="good">EV · charge-free</span>' : c.ulez ? '<span class="good">ULEZ OK</span>' : '<span class="bad">NON-ULEZ</span>';
      return `<div class="opt"><span><b>${i + 1}</b> ${c.name} ${badge}</span>${tag}</div>`;
    }).join('');
    document.getElementById('garage-opts').innerHTML = opts;
    garageMenuEl.style.display = 'block';
  } else if (which === 'tube') {
    const from = openMenu._tubeFrom;
    const opts = STATIONS.filter(s => s !== from);
    openMenu._tubeOpts = opts;
    document.getElementById('tubemenu-opts').innerHTML = opts.map((s, i) =>
      `<div class="opt"><span><b>${i + 1}</b> ${s.name}</span><span class="price">£${FARES.tube.toFixed(2)}</span></div>`).join('');
    document.getElementById('tubemenu').style.display = 'block';
  } else if (which === 'home') {
    const caught = Object.keys(gs.collection).length;
    document.getElementById('collection-line').innerHTML =
      `<span><b>·</b> Ghostling collection</span><span class="price">${caught}/${SPECIES.length} species</span>`;
    homeMenuEl.style.display = 'block';
  }
}
function closeMenus(userCancelled) {
  if (menuOpen === 'cab' && userCancelled) vehicles.exitCurrent(); // step back out of the cab
  cabMenuEl.style.display = 'none';
  garageMenuEl.style.display = 'none';
  homeMenuEl.style.display = 'none';
  document.getElementById('tubemenu').style.display = 'none';
  menuOpen = null;
}
function menuDigit(n) {
  if (menuOpen === 'cab') {
    const dest = DESTINATIONS[n - 1];
    if (!dest) return;
    closeMenus(false);
    const err = vehicles.chooseDestination(dest);
    if (err) hud.toast(err);
    else hud.toast('TO ' + dest.name.toUpperCase());
  } else if (menuOpen === 'garage') {
    const car = Object.values(CARS)[n - 1];
    if (!car) return;
    if (gs.owned.some(o => o.id === car.id)) { hud.toast('YOU OWN THAT ONE ALREADY'); return; }
    if (!gs.pay(car.price)) { hud.toast('NOT ENOUGH MONEY'); return; }
    const spot = world.freeSpot(places.forecourt.x, places.forecourt.z);
    vehicles.addOwned(car.id, spot.x, spot.z, world.nearestRoadDir(spot.x, spot.z));
    sound.crown();
    hud.toast(car.name.toUpperCase() + ' — PARKED OUTSIDE');
    closeMenus(false);
  } else if (menuOpen === 'tube') {
    const dest = openMenu._tubeOpts && openMenu._tubeOpts[n - 1];
    if (!dest) return;
    closeMenus(false);
    const err = tube.board(openMenu._tubeFrom, dest);
    if (err) hud.toast(err);
    else {
      sound.chime();
      hud.toast('SOUTHBOUND-ISH — VIA SOHO', 1600);
      // snap the camera underground rather than lerping through the earth
      const b = tube.base;
      rig.smoothPos.set(b.x - 10, b.y + 2.4, b.z + 4.5);
      rig.smoothLook.set(b.x, b.y + 1.4, b.z);
    }
  } else if (menuOpen === 'home') {
    if (n === 1) {
      gs.day++;
      gs.stats.rested++;
      game.lives = 3;
      // fresh pellets overnight
      gs.save();
      closeMenus(false);
      hud.toast('DAY ' + gs.day + ' — RESTED AND SAVED', 2200);
      sound.win();
    }
  }
}

// ---------- interaction (E) ----------
let lastInteract = 0;
function interact() {
  if (game.state !== 'playing') return;
  const now = performance.now();
  if (now - lastInteract < 300) return; // debounce
  lastInteract = now;
  if (vehicles.mode) {
    if (vehicles.mode.type === 'bus' || vehicles.mode.type === 'car') {
      vehicles.exitCurrent();
      hud.toast(vehicles.mode ? '' : 'BACK ON FOOT');
    } else if (vehicles.mode.type === 'cabwait') vehicles.cancelCab();
    return;
  }
  if (tube.active) return;
  if (places.nearHome(player.pos)) { openMenu('home'); return; }
  if (places.nearGarage(player.pos)) { openMenu('garage'); return; }
  const station = tube.nearestStation(player.pos);
  if (station) { openMenu._tubeFrom = station; openMenu('tube'); return; }
  const own = vehicles.nearestOwnCar();
  if (own) { vehicles.enterCar(own); return; }
  if (vehicles.nearestBus()) {
    const err = vehicles.boardBus();
    hud.toast(err || 'ON THE BUS — E TO HOP OFF');
    return;
  }
  const err = vehicles.hailCab();
  hud.toast(err || 'CAB HAILED — IT IS PULLING UP');
}

function currentPrompt() {
  if (game.state !== 'playing' || menuOpen) return null;
  if (tube.active) return null;
  const m = vehicles.mode;
  if (m) {
    if (m.type === 'bus') return '<b>E</b> HOP OFF THE BUS';
    if (m.type === 'car') return '<b>E</b> PARK HERE';
    if (m.type === 'cabwait') return 'CAB PULLING UP… <b>E</b> CANCEL';
    return null;
  }
  if (places.nearHome(player.pos)) return '<b>E</b> GO INSIDE — HOME';
  if (places.nearGarage(player.pos)) return '<b>E</b> ENTER THE GARAGE';
  const st = tube.nearestStation(player.pos);
  if (st) return `<b>E</b> UNDERGROUND — £${FARES.tube.toFixed(2)}`;
  const own = vehicles.nearestOwnCar();
  if (own) return `<b>E</b> GET IN YOUR ${CARS[own.id].name.toUpperCase()}`;
  if (vehicles.nearestBus()) return `<b>E</b> BOARD BUS — £${FARES.bus.toFixed(2)}`;
  if (vehicles.nearestTaxi(18)) return `<b>E</b> HAIL BLACK CAB — £${FARES.cab.toFixed(2)}`;
  return null;
}

// ---------- life & death ----------
function loseLife(reason) {
  sound.hurt();
  game.lives--;
  hud.toast(reason, 2000);
  // whatever you were doing ends here: leave any vehicle, close any menu,
  // otherwise the ride state keeps dragging the respawned player around
  if (vehicles.mode) vehicles.exitCurrent();
  if (tube.active) { sound.rumbleOff(); tube.abort(); }
  closeMenus(false);
  player.respawn();
  player.pos.set(places.home.x, 0, places.home.z);
  if (game.lives <= 0) {
    // story mode: no game over — you wake at home, lighter of pocket
    gs.charge(50);
    gs.day++;
    game.lives = 3;
    gs.save();
    hud.toast('GHOSTED — YOU WAKE AT HOME, £50 LIGHTER. DAY ' + gs.day, 3200);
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
  contBtn.style.display = 'none';
}

const cbs = {
  pellet() { gs.earn(0.10); gs.stats.pellets++; sound.pellet(); },
  orb() {
    gs.earn(0.50);
    sound.orb();
    ghosts.frighten();
    hud.toast('GHOSTS FRIGHTENED — HUNT THEM DOWN', 2200);
  },
  crown() { gs.earn(50); gs.stats.crowns++; sound.crown(); hud.toast('ROOFTOP CROWN +£50', 1600); },
  toast(msg, ms) { hud.toast(msg, ms); },
  carEats() {}, // pellets are eaten via the mirrored player position
  openCabMenu() { openMenu('cab'); },
};

let last = performance.now();
let saveTimer = 0;
function tick(now) {
  requestAnimationFrame(tick);
  const dt = Math.min((now - last) / 1000, 0.05);
  last = now;
  window.__fps = Math.round(1 / Math.max(dt, 1e-4));
  if (!world) return;

  if (game.state === 'playing') {
    try {
      const camYaw = rig.update(dt, player);
      if (!player.inVehicle) player.update(dt, input, camYaw);
      vehicles.update(dt, input, cbs);
      tube.update(dt, { toast: (m, ms) => hud.toast(m, ms), chime: () => sound.chime(), rumbleOn: () => sound.rumbleOn(), rumbleOff: () => sound.rumbleOff() });
      world.updateSun(player.pos.x, player.pos.z);
      pellets.update(dt, player, cbs);
      creatures.update(dt, player, (sp) => {
        gs.earn(sp.pay);
        gs.collection[sp.key] = (gs.collection[sp.key] || 0) + 1;
        gs.stats.creatures++;
        sound.crown();
        hud.toast(`${sp.name} CAUGHT +£${sp.pay}`, 2200);
        gs.save();
      });
      ghosts.update(dt, player,
        () => loseLife('CAUGHT BY A GHOST'),
        (g, chain) => {
          const pay = 20 * Math.pow(2, chain - 1);
          gs.earn(pay);
          gs.stats.ghosts++;
          sound.ghost();
          hud.toast(g.def.name + ' EATEN +£' + pay, 1500);
        });
      traffic.update(dt, player, () => loseLife('HIT BY TRAFFIC'));
      if (player.rescued) {
        player.rescued = false;
        hud.toast('UNSTUCK — BACK ON THE STREET', 1800);
      }

      const doneMission = missions.update();
      if (doneMission) {
        sound.win();
        hud.toast('MISSION COMPLETE' + (doneMission.reward ? ` +£${doneMission.reward}` : ''), 2600);
      }
      hud.setMission(missions.done ? 'FREE PLAY — SOHO IS YOURS' : missions.current.text);
      hud.prompt(currentPrompt());
      hud.update(dt, {
        money: gs.money, day: gs.day, lives: game.lives, pellets, player, ghosts,
        extras: { home: places.home, garage: places.garage, creatures: creatures.active, stations: STATIONS, cars: gs.owned.filter(o => !(vehicles.carPhys && vehicles.carPhys.id === o.id)) },
      });

      saveTimer += dt;
      if (saveTimer > 12) { saveTimer = 0; gs.save(); }

      if (pellets.remaining === 0) {
        game.state = 'won';
        gs.missionIdx = Math.max(gs.missionIdx, 10);
        gs.save();
        sound.win();
        showOverlay('LONDON CLEARED',
          `You ate every pellet in Soho with £${gs.money.toFixed(2)} in your pocket by day ${gs.day}. The West End is yours.`,
          'NEW GAME');
      }
    } catch (err) {
      if (!window.__mmErrLogged) { console.error('frame error:', err); window.__mmErrLogged = true; }
    }
  } else if (game.state === 'title' || game.state === 'won') {
    const t = now / 1000;
    camera.position.set(Math.sin(t * 0.08) * 180, 90, Math.cos(t * 0.08) * 180);
    camera.lookAt(0, 10, 0);
  }

  renderer.render(scene, camera);
}

window.addEventListener('beforeunload', () => { if (game.state === 'playing') gs.save(); });

boot().catch(err => {
  loadingEl.textContent = 'FAILED TO LOAD: ' + err.message;
  console.error(err);
});
requestAnimationFrame(tick);
