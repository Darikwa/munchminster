// HUD: score, lives, frightened timer, street name, toast messages
// and a live minimap of real Soho with pellets, ghosts and the player.
export class HUD {
  constructor(world) {
    this.world = world;
    this.scoreEl = document.getElementById('score');
    this.livesEl = document.getElementById('lives');
    this.dayEl = document.getElementById('day');
    this.clockEl = document.getElementById('clock');
    this.energyFill = document.getElementById('energy-fill');
    this.missionEl = document.getElementById('mission-text');
    this.dailyList = document.getElementById('daily-list');
    this.lessonEl = document.getElementById('lesson');
    this.lessonText = document.getElementById('lesson-text');
    this._lessonTimer = null;
    this.promptEl = document.getElementById('prompt');
    this.pelletsEl = document.getElementById('pellets-left');
    this.streetEl = document.getElementById('street');
    this.frightEl = document.getElementById('fright');
    this.frightT = document.getElementById('fright-t');
    this.frightFill = document.getElementById('fright-fill');
    this.camEl = document.getElementById('camlabel');
    this.toastEl = document.getElementById('toast');
    this._toastTimer = null;
    this._streetTimer = 0;

    // pre-render the road map for the minimap
    this.mapCanvas = document.getElementById('minimap');
    this.mapCtx = this.mapCanvas.getContext('2d');
    this.base = document.createElement('canvas');
    this.base.width = this.base.height = 200;
    const g = this.base.getContext('2d');
    g.fillStyle = 'rgba(8,10,16,1)';
    g.fillRect(0, 0, 200, 200);
    this.mapScale = 200 / 760; // world is roughly ±380m
    const s = this.mapScale, ox = 100, oz = 100;
    g.strokeStyle = '#2c3648';
    for (const r of world.data.roads) {
      g.lineWidth = Math.max(1, r.w * s * 0.5);
      g.beginPath();
      r.p.forEach(([x, z], i) => { i ? g.lineTo(ox + x * s, oz + z * s) : g.moveTo(ox + x * s, oz + z * s); });
      g.stroke();
    }
  }

  toW(x) { return 100 + x * this.mapScale; }

  toast(msg, ms = 1800) {
    this.toastEl.textContent = msg;
    this.toastEl.style.opacity = 1;
    clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => { this.toastEl.style.opacity = 0; }, ms);
  }

  setCam(label) { this.camEl.textContent = label; }

  setMission(text) { this.missionEl.textContent = text; }

  setDaily(daily) {
    this.dailyList.innerHTML = daily.tasks.map(t => {
      const done = daily.gs.dailyDone[t.id];
      return `<div class="row${done ? ' done' : ''}"><span>${done ? '✓ ' : ''}${t.text}</span><span>${daily.progressText(t)}</span></div>`;
    }).join('');
  }

  lesson(text, ms = 7000) {
    this.lessonText.textContent = text;
    this.lessonEl.style.display = 'block';
    clearTimeout(this._lessonTimer);
    this._lessonTimer = setTimeout(() => { this.lessonEl.style.display = 'none'; }, ms);
  }

  prompt(html) {
    if (html) { this.promptEl.innerHTML = html; this.promptEl.style.display = 'block'; }
    else this.promptEl.style.display = 'none';
  }

  update(dt, state) {
    const { money, day, lives, pellets, player, ghosts, extras, clock, energy } = state;
    this.scoreEl.textContent = '£' + money.toFixed(2);
    this.dayEl.textContent = 'DAY ' + day;
    if (clock) this.clockEl.textContent = clock;
    if (energy !== undefined) {
      this.energyFill.style.width = Math.max(0, Math.min(100, energy)) + '%';
      this.energyFill.style.background = energy < 25
        ? 'linear-gradient(90deg,#ff8a7a,#ffb46a)'
        : 'linear-gradient(90deg,#7ee0a0,#ffd23e)';
    }
    this.livesEl.textContent = '●'.repeat(Math.max(0, lives)) + '○'.repeat(Math.max(0, 3 - lives));
    this.pelletsEl.textContent = pellets.remaining + ' pellets left';

    this._streetTimer -= dt;
    if (this._streetTimer <= 0) {
      this._streetTimer = 0.8;
      const name = this.world.nearestStreetName(player.pos.x, player.pos.z);
      this.streetEl.innerHTML = name ? `<b>${name.toUpperCase()}</b> · SOHO` : 'SOHO, LONDON';
    }

    if (ghosts.frightened > 0) {
      this.frightEl.style.display = 'block';
      this.frightT.textContent = Math.ceil(ghosts.frightened) + 's';
      this.frightFill.style.width = (ghosts.frightened / ghosts.frightTotal * 100) + '%';
    } else this.frightEl.style.display = 'none';

    // minimap
    const c = this.mapCtx;
    c.clearRect(0, 0, 200, 200);
    c.drawImage(this.base, 0, 0);
    // pellets (sampled for speed)
    c.fillStyle = '#c9a53e';
    const items = pellets.items;
    for (let i = 0; i < items.length; i += 3) {
      const p = items[i];
      if (p.eaten) continue;
      c.fillRect(this.toW(p.x) - 0.5, this.toW(p.z) - 0.5, 1.5, 1.5);
    }
    c.fillStyle = '#7ee0ff';
    for (const p of pellets.power) if (!p.eaten) { c.beginPath(); c.arc(this.toW(p.x), this.toW(p.z), 3, 0, 7); c.fill(); }
    for (const g of ghosts.ghosts) {
      c.fillStyle = g.dead ? '#8899aa' : ghosts.frightened > 0 ? '#3355ff' : '#' + g.def.color.toString(16).padStart(6, '0');
      c.beginPath(); c.arc(this.toW(g.pos.x), this.toW(g.pos.z), 3, 0, 7); c.fill();
    }
    // story-mode icons: home, garage, ghostlings, parked cars
    if (extras) {
      const t = performance.now() / 1000;
      c.font = '700 9px sans-serif';
      c.textAlign = 'center'; c.textBaseline = 'middle';
      if (extras.home) {
        c.fillStyle = '#ffd23e';
        c.fillRect(this.toW(extras.home.x) - 5, this.toW(extras.home.z) - 5, 10, 10);
        c.fillStyle = '#241a02';
        c.fillText('H', this.toW(extras.home.x), this.toW(extras.home.z) + 0.5);
      }
      if (extras.garage) {
        c.fillStyle = '#54c8ff';
        c.fillRect(this.toW(extras.garage.x) - 5, this.toW(extras.garage.z) - 5, 10, 10);
        c.fillStyle = '#04263c';
        c.fillText('G', this.toW(extras.garage.x), this.toW(extras.garage.z) + 0.5);
      }
      if (extras.creatures) {
        const pulse = 2.5 + Math.sin(t * 5) * 1.2;
        for (const cr of extras.creatures) {
          c.strokeStyle = '#fff';
          c.beginPath(); c.arc(this.toW(cr.pos.x), this.toW(cr.pos.z), pulse + 2, 0, 7); c.stroke();
          c.fillStyle = '#' + cr.sp.glow.toString(16).padStart(6, '0');
          c.beginPath(); c.arc(this.toW(cr.pos.x), this.toW(cr.pos.z), pulse, 0, 7); c.fill();
        }
      }
      if (extras.cars) {
        c.fillStyle = '#e8eefc';
        for (const o of extras.cars) c.fillRect(this.toW(o.x) - 3, this.toW(o.z) - 2, 6, 4);
      }
      if (extras.stations) {
        for (const s of extras.stations) {
          const sx = this.toW(s.x), sz = this.toW(s.z);
          c.strokeStyle = '#dc241f'; c.lineWidth = 2.5;
          c.beginPath(); c.arc(sx, sz, 4.5, 0, 7); c.stroke();
          c.fillStyle = '#4a5fd0'; c.fillRect(sx - 6, sz - 1.5, 12, 3);
        }
        c.lineWidth = 1;
      }
    }
    if (extras && extras.p2) {
      c.fillStyle = '#7ee0ff';
      c.strokeStyle = '#fff';
      c.beginPath(); c.arc(this.toW(extras.p2.pos.x), this.toW(extras.p2.pos.z), 4, 0, 7); c.fill(); c.stroke();
    }
    c.fillStyle = '#ffd23e';
    c.strokeStyle = '#fff';
    c.beginPath(); c.arc(this.toW(player.pos.x), this.toW(player.pos.z), 4, 0, 7); c.fill(); c.stroke();
  }
}
