// MUNCHMINSTER — an educational London life sim wearing a Pac-Man costume.
// Real streets, real time of day, real costs. Earn, budget, travel, learn.
// Family friendly (6+): nobody gets hurt in Soho — only spooked.
import * as THREE from 'three';
import { World } from './world.js';
import { Player } from './player.js';
import { Ghosts } from './ghosts.js';
import { Traffic } from './traffic.js';
import { Pellets } from './pellets.js';
import { CameraRig, CAM_MODES } from './camera.js';
import { HUD } from './hud.js';
import { Sound } from './audio.js';
import { GameState, CARS, FARES, listProfiles, addProfile, setActiveProfile, getActiveProfile } from './state.js';
import { Creatures, SPECIES } from './creatures.js';
import { Vehicles, DESTINATIONS } from './vehicles.js';
import { Places } from './places.js';
import { Missions } from './missions.js';
import { Tube, STATIONS } from './tube.js';
import { DayClock } from './clock.js';
import { Daily } from './daily.js';

const app = document.getElementById('app');
const overlay = document.getElementById('overlay');
const startBtn = document.getElementById('startBtn');
const contBtn = document.getElementById('contBtn');
const loadingEl = document.getElementById('loading');
const profileBox = document.getElementById('profilebox');
const cabMenuEl = document.getElementById('cabmenu');
const garageMenuEl = document.getElementById('garagemenu');
const homeMenuEl = document.getElementById('homemenu');
const musicPanel = document.getElementById('musicpanel');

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

// ---------- input (P1 = WASD, P2 = arrows when co-op is on) ----------
const input = { f: 0, b: 0, l: 0, r: 0, sprint: 0, jump: 0, jumpHeld: 0 };
const input2 = { f: 0, b: 0, l: 0, r: 0, sprint: 0, jump: 0, jumpHeld: 0 };
const sound = new Sound();
let rig = null, hudRef = null;
let menuOpen = null;
let p2Active = false;

window.addEventListener('keydown', e => {
  if (e.repeat) return;
  if (e.code.startsWith('Arrow')) e.preventDefault();
  if (menuOpen) {
    if (e.code === 'Escape') { closeMenus(true); return; }
    if (e.code.startsWith('Digit')) { menuDigit(Number(e.code.slice(5))); return; }
    return;
  }
  const arrowsToP2 = p2Active;
  switch (e.code) {
    case 'KeyW': input.f = 1; break;
    case 'KeyS': input.b = 1; break;
    case 'KeyA': input.l = 1; break;
    case 'KeyD': input.r = 1; break;
    case 'ArrowUp': (arrowsToP2 ? input2 : input).f = 1; break;
    case 'ArrowDown': (arrowsToP2 ? input2 : input).b = 1; break;
    case 'ArrowLeft': (arrowsToP2 ? input2 : input).l = 1; break;
    case 'ArrowRight': (arrowsToP2 ? input2 : input).r = 1; break;
    case 'ShiftLeft': input.sprint = 1; break;
    case 'ShiftRight': (arrowsToP2 ? input2 : input).sprint = 1; break;
    case 'Space': input.jump = 1; input.jumpHeld = 1; e.preventDefault(); break;
    case 'Enter': if (arrowsToP2) { input2.jump = 1; input2.jumpHeld = 1; } break;
    case 'KeyC': if (rig && hudRef) hudRef.setCam(rig.cycle()); break;
    case 'KeyM': sound.muted = !sound.muted; sound.setAmbienceLevel(1); break;
    case 'KeyN': toggleMusic(); break;
    case 'KeyP': toggleP2(); break;
    case 'KeyE': interact(); break;
  }
});
window.addEventListener('keyup', e => {
  const arrowsToP2 = p2Active;
  switch (e.code) {
    case 'KeyW': input.f = 0; break;
    case 'KeyS': input.b = 0; break;
    case 'KeyA': input.l = 0; break;
    case 'KeyD': input.r = 0; break;
    case 'ArrowUp': input.f = 0; input2.f = 0; break;
    case 'ArrowDown': input.b = 0; input2.b = 0; break;
    case 'ArrowLeft': input.l = 0; input2.l = 0; break;
    case 'ArrowRight': input.r = 0; input2.r = 0; break;
    case 'ShiftLeft': input.sprint = 0; break;
    case 'ShiftRight': input.sprint = 0; input2.sprint = 0; break;
    case 'Space': input.jump = 0; input.jumpHeld = 0; break;
    case 'Enter': input2.jump = 0; input2.jumpHeld = 0; break;
  }
});
function releaseAllInput() {
  for (const i of [input, input2]) {
    i.f = i.b = i.l = i.r = 0;
    i.sprint = i.jump = i.jumpHeld = 0;
  }
}
window.addEventListener('blur', releaseAllInput);
document.addEventListener('visibilitychange', () => { if (document.hidden) releaseAllInput(); });

// ---------- game ----------
const game = { state: 'loading', lives: 3 };
let gs = new GameState('PLAYER 1');
let world, player, player2, ghosts, traffic, pellets, hud, creatures, vehicles, places, missions, tube, clock, daily;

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
  rig = new CameraRig(camera, renderer.domElement, world);
  rig.smoothPos.set(places.home.x, 30, places.home.z + 40);
  rig.smoothLook.set(places.home.x, 0, places.home.z);
  clock = new DayClock(world, renderer, scene);

  traffic.safeZones.push({ x: places.home.x, z: places.home.z, r: 7 }, { x: places.garage.x, z: places.garage.z, r: 7 });
  for (const s of STATIONS) traffic.safeZones.push({ x: s.x, z: s.z, r: 6 });

  loadingEl.style.display = 'none';
  buildProfileUI();
  game.state = 'title';

  window.__mm = { game, get gs() { return gs; }, get player() { return player; }, get player2() { return player2; }, get ghosts() { return ghosts; }, get pellets() { return pellets; }, get world() { return world; }, get rig() { return rig; }, get traffic() { return traffic; }, get vehicles() { return vehicles; }, get creatures() { return creatures; }, get places() { return places; }, get missions() { return missions; }, get tube() { return tube; }, get clock() { return clock; }, get daily() { return daily; }, input, input2 };
}

// ---------- profiles ----------
function buildProfileUI() {
  const profiles = listProfiles();
  profileBox.style.display = 'block';
  const list = document.getElementById('profile-list');
  list.innerHTML = profiles.length ? profiles.map(p =>
    `<button data-name="${p.name}">${p.name} — best £${p.best || 0}</button>`).join('') : '';
  for (const b of list.querySelectorAll('button')) {
    b.addEventListener('click', () => startAs(b.dataset.name));
  }
  const leaders = [...profiles].sort((a, b) => (b.best || 0) - (a.best || 0)).slice(0, 5);
  document.getElementById('leaders').innerHTML = leaders.length
    ? 'TOP MUNCHERS: ' + leaders.map((p, i) => `${i + 1}. ${p.name} £${p.best || 0}`).join(' · ')
    : 'First player in — your name goes on the board.';
  const last = getActiveProfile();
  if (last && profiles.find(p => p.name === last)) {
    contBtn.style.display = 'inline-block';
    contBtn.textContent = 'CONTINUE AS ' + last;
  }
}

function startAs(name) {
  addProfile(name);
  setActiveProfile(name);
  gs = new GameState(name);
  const had = gs.load();
  missions = new Missions(gs);
  if (!vehicles) vehicles = new Vehicles(world, scene, traffic, player, gs);
  else {
    // profile switch: rebind state, swap parked-car meshes
    vehicles.state = gs;
    for (const id in vehicles.ownMeshes) { scene.remove(vehicles.ownMeshes[id]); delete vehicles.ownMeshes[id]; }
    for (const o of gs.owned) vehicles._spawnOwned(o);
  }
  if (!tube) tube = new Tube(world, scene, player, gs);
  else tube.state = gs;
  daily = new Daily(gs);
  if (gs.clockH >= 0) { clock.h = gs.clockH; clock.lastHourMark = Math.floor(gs.clockH); }
  game.lives = 3;
  player.pos.set(places.home.x, 0, places.home.z);
  overlay.style.display = 'none';
  sound._ac();
  sound.startAmbience();
  game.state = 'playing';
  hud.setMission(missions.done ? 'FREE PLAY — SOHO IS YOURS' : missions.current.text);
  hud.toast((had ? 'WELCOME BACK, ' : 'WELCOME TO SOHO, ') + name, 2200);
  if (!had) hud.lesson('This is Soho on real London time. Everything costs money and everything teaches you something. Start munching.');
}

startBtn.addEventListener('click', () => {
  const name = (document.getElementById('newname').value || 'PLAYER 1').trim().toUpperCase().slice(0, 14) || 'PLAYER 1';
  startAs(name);
});
contBtn.addEventListener('click', () => { const n = getActiveProfile(); if (n) startAs(n); });

// ---------- two-player ----------
function toggleP2() {
  if (game.state !== 'playing') return;
  if (!p2Active) {
    if (!player2) {
      player2 = new Player(world, { x: player.pos.x + 1.5, z: player.pos.z }, { hoodie: 0x54c8ff, trim: 0x2f9be0 });
      scene.add(player2.root);
    }
    player2.pos.set(player.pos.x + 1.5, 0, player.pos.z);
    player2.roofBi = -1; player2.groundY = 0; player2.pos.y = 0;
    player2.invuln = 3;
    player2.root.visible = true;
    p2Active = true;
    hud.toast('PLAYER 2 IN — ARROWS + ENTER + RIGHT SHIFT', 2600);
  } else {
    p2Active = false;
    if (player2) player2.root.visible = false;
    hud.toast('PLAYER 2 OUT', 1400);
  }
}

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
  if (menuOpen === 'cab' && userCancelled) vehicles.exitCurrent();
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
    else {
      hud.toast('TO ' + dest.name.toUpperCase());
      lesson('cab', 'Black cabs are door to door but pricey. £8 here buys almost three tube rides. Convenience always has a price.');
    }
  } else if (menuOpen === 'garage') {
    const car = Object.values(CARS)[n - 1];
    if (!car) return;
    if (gs.owned.some(o => o.id === car.id)) { hud.toast('YOU OWN THAT ONE ALREADY'); return; }
    if (!gs.pay(car.price)) {
      hud.toast('NOT ENOUGH SAVED YET');
      lesson('save', 'Big purchases need saving up. Set a goal, watch the pot grow, buy when you are ready — not before.');
      return;
    }
    const spot = world.freeSpot(places.forecourt.x, places.forecourt.z);
    vehicles.addOwned(car.id, spot.x, spot.z, world.nearestRoadDir(spot.x, spot.z));
    sound.crown();
    hud.toast(car.name.toUpperCase() + ' — PARKED OUTSIDE');
    closeMenus(false);
    if (car.ev) lesson('ev', 'EVs cost more to buy but nothing in city charges here. Total cost of ownership beats sticker price.');
    else if (!car.ulez) lesson('banger', 'Cheap to buy is not cheap to own: this one pays £27.50 in charges every day it drives. Always check running costs.');
  } else if (menuOpen === 'tube') {
    const dest = openMenu._tubeOpts && openMenu._tubeOpts[n - 1];
    if (!dest) return;
    closeMenus(false);
    const err = tube.board(openMenu._tubeFrom, dest);
    if (err) hud.toast(err);
    else {
      sound.chime();
      const b = tube.base;
      rig.smoothPos.set(b.x - 10, b.y + 2.4, b.z + 4.5);
      rig.smoothLook.set(b.x, b.y + 1.4, b.z);
      lesson('tube', 'The Underground: £2.80 to cross town in minutes. Trains move the most people for the least money.');
    }
  } else if (menuOpen === 'home') {
    if (n === 1) {
      gs.day++;
      gs.stats.rested++;
      gs.energy = 100;
      game.lives = 3;
      clock.wakeMorning();
      gs.clockH = clock.h;
      daily.refresh();
      gs.save();
      closeMenus(false);
      hud.toast('GOOD MORNING — DAY ' + gs.day + ', 08:00. FRESH CHALLENGES UP.', 2600);
      sound.win();
      lesson('sleep', 'Sleep resets everything: energy, focus, and a fresh set of chances. Rest is not wasted time.');
    } else if (n === 2) {
      if (!gs.pay(FARES.meal)) { hud.toast('NOT ENOUGH FOR A MEAL'); return; }
      gs.energy = 100;
      sound.crown();
      closeMenus(false);
      hud.toast('PROPER MEAL — ENERGY FULL', 1800);
      lesson('fuelup', 'Bodies run on food the way cars run on fuel. A £6 meal beats grinding on empty.');
    }
  }
}

// ---------- interaction ----------
let lastInteract = 0;
function interact() {
  if (game.state !== 'playing') return;
  const now = performance.now();
  if (now - lastInteract < 300) return;
  lastInteract = now;
  if (vehicles.mode) {
    if (vehicles.mode.type === 'bus' || vehicles.mode.type === 'car') {
      vehicles.exitCurrent();
      hud.toast('BACK ON FOOT');
    } else if (vehicles.mode.type === 'cabwait') vehicles.cancelCab();
    return;
  }
  if (tube.active) return;
  if (places.nearHome(player.pos)) { openMenu('home'); return; }
  if (places.nearGarage(player.pos)) { openMenu('garage'); return; }
  const station = tube.nearestStation(player.pos);
  if (station) { openMenu._tubeFrom = station; openMenu('tube'); return; }
  const own = vehicles.nearestOwnCar();
  if (own) {
    vehicles.enterCar(own);
    const def = CARS[own.id];
    if (!def.ev) lesson('congestion', 'Driving in central London: £15 congestion charge per day before fuel. That is why locals take the bus.');
    return;
  }
  if (vehicles.nearestBus()) {
    const err = vehicles.boardBus();
    hud.toast(err || 'ON THE BUS — E TO HOP OFF');
    if (!err) lesson('bus', '£1.75 goes anywhere the bus goes, and a child fare is free with an adult. Cheapest wheels in London.');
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

// ---------- life lessons (one-time educational beats) ----------
function lesson(key, text) {
  if (gs.lessons[key]) return;
  gs.lessons[key] = true;
  gs.save();
  hud.lesson(text);
}

// ---------- spooks (6+: nobody gets hurt, only startled) ----------
function spooked(reason, roadLesson) {
  sound.hurt();
  game.lives--;
  hud.toast(reason, 2200);
  if (roadLesson) lesson('roads', 'Look right, look left, look right again. The Green Cross Code works in games and real life.');
  if (vehicles.mode) vehicles.exitCurrent();
  if (tube.active) { sound.rumbleOff(); tube.abort(); }
  closeMenus(false);
  player.respawn();
  player.pos.set(places.home.x, 0, places.home.z);
  if (game.lives <= 0) {
    gs.charge(50);
    gs.day++;
    game.lives = 3;
    daily.refresh();
    gs.save();
    hud.toast('TOO SPOOKED — YOU DASH HOME TO RECOVER. £50 ON HOT CHOCOLATE. DAY ' + gs.day, 3200);
    lesson('buffer', 'Surprises cost money — that is why you keep a cash buffer. Never spend down to zero.');
  }
}

function showOverlay(title, body, btn) {
  overlay.style.display = 'flex';
  overlay.querySelector('h1').textContent = title;
  overlay.querySelector('h2').textContent = 'MUNCHMINSTER · SOHO, LONDON';
  document.getElementById('overlay-body').textContent = body;
  document.getElementById('overlay-keys').textContent = '';
  profileBox.style.display = 'block';
  buildProfileUI();
}

// ---------- music panel ----------
let musicAudio = null, musicList = [], musicIdx = 0;
function toggleMusic() {
  musicPanel.style.display = musicPanel.style.display === 'block' ? 'none' : 'block';
}
document.getElementById('music-files').addEventListener('change', (e) => {
  musicList = [...e.target.files];
  musicIdx = 0;
  playLocalTrack();
});
function playLocalTrack() {
  if (!musicList.length) return;
  if (musicAudio) { musicAudio.pause(); }
  const f = musicList[musicIdx % musicList.length];
  musicAudio = new Audio(URL.createObjectURL(f));
  musicAudio.volume = (document.getElementById('music-vol').value || 70) / 100;
  musicAudio.play().catch(() => {});
  document.getElementById('music-now').textContent = '♪ ' + f.name;
  musicAudio.addEventListener('ended', () => { musicIdx++; playLocalTrack(); });
}
document.getElementById('music-vol').addEventListener('input', (e) => {
  if (musicAudio) musicAudio.volume = e.target.value / 100;
});
document.getElementById('spotify-url').addEventListener('change', (e) => {
  const m = e.target.value.match(/open\.spotify\.com\/(track|album|playlist|artist)\/([A-Za-z0-9]+)/);
  const holder = document.getElementById('spotify-holder');
  if (!m) { holder.innerHTML = '<span style="color:#ff8a7a;font-size:11px">That does not look like a Spotify link.</span>'; return; }
  holder.innerHTML = `<iframe style="border-radius:10px" src="https://open.spotify.com/embed/${m[1]}/${m[2]}?theme=0" width="100%" height="152" frameborder="0" allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture" loading="lazy"></iframe>`;
});

// ---------- callbacks ----------
const cbs = {
  pellet() {
    gs.earn(0.10);
    gs.stats.pellets++;
    daily.bump('pellets');
    gs.energy = Math.min(100, gs.energy + 0.35); // little snacks keep you going
    sound.pellet();
  },
  orb() {
    gs.earn(0.50);
    daily.bump('orbs');
    sound.orb();
    ghosts.frighten();
    hud.toast('GHOSTS FRIGHTENED — GO BOP THEM', 2200);
  },
  crown() { gs.earn(50); gs.stats.crowns++; daily.bump('crowns'); sound.crown(); hud.toast('ROOFTOP CROWN +£50', 1600); },
  toast(msg, ms) { hud.toast(msg, ms); },
  carEats() {},
  openCabMenu() { openMenu('cab'); },
};
const tubeCbs = { toast: (m, ms) => hud.toast(m, ms), chime: () => sound.chime(), rumbleOn: () => sound.rumbleOn(), rumbleOff: () => sound.rumbleOff() };
const onCreatureCaught = (sp) => {
  gs.earn(sp.pay);
  gs.collection[sp.key] = (gs.collection[sp.key] || 0) + 1;
  gs.stats.creatures++;
  daily.bump('creatures');
  sound.crown();
  hud.toast(`${sp.name} CAUGHT +£${sp.pay}`, 2200);
  gs.save();
};

// ---------- main loop ----------
let last = performance.now();
let saveTimer = 0;
let wasClimb = false;
function tick(now) {
  requestAnimationFrame(tick);
  const dt = Math.min((now - last) / 1000, 0.05);
  last = now;
  window.__fps = Math.round(1 / Math.max(dt, 1e-4));
  if (!world) return;

  if (game.state === 'playing') {
    try {
      // clock + world lighting + hourly bells
      const struck = clock.update(dt);
      gs.clockH = clock.h;
      if (struck && struck >= 8 && struck <= 20) sound.bell(struck % 12 || 12);
      sound.setAmbienceLevel(clock.phase === 'night' ? 0.35 : clock.phase === 'day' ? 1 : 0.7);

      // energy: drains on the move, gates the sprint
      if (!player.inVehicle) {
        const drain = player.state === 'climb' ? 1.1 : player.speed > 5 ? 0.85 : player.speed > 0.5 ? 0.14 : 0.03;
        gs.energy = Math.max(0, gs.energy - drain * dt);
      }
      player.energyMul = gs.energy <= 0 ? 0.5 : gs.energy < 25 ? 0.75 : 1;
      const effInput = input;
      if (gs.energy < 20 && input.sprint) { input.sprint = 0; lesson('fuel', 'Out of puff — you cannot sprint on an empty tank. Eat pellets, grab a meal at home, or sleep.'); }

      const camYaw = rig.update(dt, player);
      if (!player.inVehicle) player.update(dt, effInput, camYaw);
      if (player.state === 'climb' && !wasClimb) daily.bump('climbs');
      wasClimb = player.state === 'climb';
      // daily distance counters
      if (!player.inVehicle && player.speed > 0.5) {
        daily.bump(player.speed > 5 ? 'sprintM' : 'walkM', player.speed * dt);
      }

      vehicles.update(dt, input, cbs);
      tube.update(dt, tubeCbs);
      world.updateSun(player.pos.x, player.pos.z);
      pellets.update(dt, player, cbs);
      creatures.update(dt, player, onCreatureCaught);

      // player 2: shared-screen co-op
      if (p2Active && player2) {
        player2.energyMul = 1;
        player2.update(dt, input2, camYaw);
        pellets.eatFor(player2, cbs);
        creatures.tryCatchAt(player2.pos.x, player2.pos.z, onCreatureCaught);
        // ghosts: bop when frightened, spook (no heart lost) otherwise
        for (const g of ghosts.ghosts) {
          if (g.dead) continue;
          const d = Math.hypot(g.pos.x - player2.pos.x, g.pos.z - player2.pos.z);
          if (d < 1.5 && player2.pos.y < 2.5) {
            if (ghosts.frightened > 0) {
              g.dead = 1;
              ghosts.eatChain++;
              const pay = 20 * Math.pow(2, ghosts.eatChain - 1);
              gs.earn(pay);
              gs.stats.ghosts++;
              daily.bump('ghosts');
              sound.ghost();
              hud.toast('P2 BOPPED ' + g.def.name + ' +£' + pay, 1500);
            } else if (player2.invuln <= 0) {
              player2.pos.set(player.pos.x + 1.5, 0, player.pos.z);
              player2.invuln = 2.5;
              hud.toast('P2 SPOOKED — BACK WITH P1', 1500);
            }
          }
        }
        // keep the pair on one screen
        if (player2.pos.distanceTo(player.pos) > 38) {
          player2.pos.set(player.pos.x + 1.5, 0, player.pos.z);
          player2.roofBi = -1; player2.groundY = 0; player2.pos.y = 0;
          hud.toast('P2 CAUGHT UP', 1100);
        }
      }

      ghosts.update(dt, player,
        () => spooked('SPOOKED BY A GHOST — SHAKE IT OFF AT HOME'),
        (g, chain) => {
          const pay = 20 * Math.pow(2, chain - 1);
          gs.earn(pay);
          gs.stats.ghosts++;
          daily.bump('ghosts');
          sound.ghost();
          hud.toast(g.def.name + ' BOPPED +£' + pay, 1500);
        });
      traffic.update(dt, player, () => spooked('OOF — MIND THE TRAFFIC', true));
      if (player.rescued) {
        player.rescued = false;
        hud.toast('UNSTUCK — BACK ON THE STREET', 1800);
      }

      // missions + dailies
      const doneMission = missions.update();
      if (doneMission) {
        sound.win();
        hud.toast('MISSION COMPLETE' + (doneMission.reward ? ` +£${doneMission.reward}` : ''), 2600);
      }
      for (const t of daily.update()) {
        sound.win();
        hud.toast('DAILY CHALLENGE DONE +£' + t.reward, 2400);
      }
      if (gs.money < 5) lesson('lowmoney', 'Running low? Pellets are steady pennies, ghostlings pay well, and rooftop crowns pay best. Hustle smart.');

      hud.setMission(missions.done ? 'FREE PLAY — SOHO IS YOURS' : missions.current.text);
      hud.setDaily(daily);
      hud.prompt(currentPrompt());
      hud.update(dt, {
        money: gs.money, day: gs.day, lives: game.lives, pellets, player, ghosts,
        clock: clock.hhmm, energy: gs.energy,
        extras: {
          home: places.home, garage: places.garage, creatures: creatures.active, stations: STATIONS,
          cars: gs.owned.filter(o => !(vehicles.carPhys && vehicles.carPhys.id === o.id)),
          p2: p2Active ? player2 : null,
        },
      });

      saveTimer += dt;
      if (saveTimer > 12) { saveTimer = 0; gs.save(); }

      if (pellets.remaining === 0) {
        game.state = 'won';
        gs.missionIdx = Math.max(gs.missionIdx, 99);
        gs.save();
        sound.win();
        showOverlay('LONDON CLEARED',
          `${gs.profile} ate every pellet in Soho with £${gs.money.toFixed(2)} banked by day ${gs.day}. The West End is yours.`,
          'PLAY AGAIN');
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
