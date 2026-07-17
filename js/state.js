// Story-mode state: money, day, clock, energy, missions, daily challenges,
// owned cars, ghostling collection — persisted per player profile.
const PROFILES_KEY = 'munchminster_profiles_v1';
const ACTIVE_KEY = 'munchminster_active_v1';

export function listProfiles() {
  try { return JSON.parse(localStorage.getItem(PROFILES_KEY)) || []; } catch (e) { return []; }
}
export function saveProfiles(list) {
  try { localStorage.setItem(PROFILES_KEY, JSON.stringify(list)); } catch (e) {}
}
export function addProfile(name) {
  const list = listProfiles();
  if (!list.find(p => p.name === name)) list.push({ name, best: 0, day: 1 });
  saveProfiles(list);
}
export function setActiveProfile(name) { try { localStorage.setItem(ACTIVE_KEY, name); } catch (e) {} }
export function getActiveProfile() { try { return localStorage.getItem(ACTIVE_KEY); } catch (e) { return null; } }

export class GameState {
  constructor(profile = 'PLAYER 1') {
    this.profile = profile;
    this.key = 'munchminster_save_v4_' + profile.replace(/[^A-Za-z0-9 _-]/g, '');
    this.reset();
  }

  reset() {
    this.money = 20;
    this.day = 1;
    this.clockH = -1;        // -1 = start from real London time
    this.energy = 100;
    this.missionIdx = 0;
    this.owned = [];
    this.collection = {};
    this.chargedDay = {};
    this.lessons = {};       // one-time educational moments already shown
    this.stats = { pellets: 0, ghosts: 0, crowns: 0, bus: 0, cab: 0, tube: 0, rested: 0, creatures: 0 };
    this.dailyDay = 0;       // which day the daily counters belong to
    this.dailyCounters = {};
    this.dailyDone = {};     // taskId -> true for today
  }

  load() {
    try {
      const j = JSON.parse(localStorage.getItem(this.key));
      if (j && typeof j.money === 'number') {
        Object.assign(this, {
          money: j.money, day: j.day || 1, clockH: j.clockH ?? -1, energy: j.energy ?? 100,
          missionIdx: j.missionIdx || 0, owned: j.owned || [], collection: j.collection || {},
          chargedDay: j.chargedDay || {}, lessons: j.lessons || {},
          dailyDay: j.dailyDay || 0, dailyCounters: j.dailyCounters || {}, dailyDone: j.dailyDone || {},
        });
        this.stats = Object.assign(this.stats, j.stats);
        return true;
      }
    } catch (e) { /* corrupt save — start fresh */ }
    return false;
  }

  save() {
    try {
      localStorage.setItem(this.key, JSON.stringify({
        money: this.money, day: this.day, clockH: this.clockH, energy: this.energy,
        missionIdx: this.missionIdx, owned: this.owned, collection: this.collection,
        chargedDay: this.chargedDay, lessons: this.lessons, stats: this.stats,
        dailyDay: this.dailyDay, dailyCounters: this.dailyCounters, dailyDone: this.dailyDone,
      }));
      // leaderboard entry
      const list = listProfiles();
      const p = list.find(x => x.name === this.profile);
      if (p) { p.best = Math.max(p.best || 0, Math.round(this.money)); p.day = this.day; saveProfiles(list); }
    } catch (e) { /* storage unavailable */ }
  }

  wipe() { try { localStorage.removeItem(this.key); } catch (e) {} }

  earn(a) { this.money += a; }
  canAfford(a) { return this.money >= a - 1e-9; }
  pay(a) { if (!this.canAfford(a)) return false; this.money -= a; return true; }
  charge(a) { this.money = Math.max(0, this.money - a); }
}

export const CARS = {
  banger: { id: 'banger', name: "'98 Steel Banger", price: 500, ulez: false, ev: false, top: 17, color: 0x8a3a2e },
  hatch:  { id: 'hatch',  name: "'16 City Hatch",   price: 1400, ulez: true,  ev: false, top: 21, color: 0x2e5fc2 },
  ev:     { id: 'ev',     name: 'Electric Runner',  price: 2600, ulez: true,  ev: true,  top: 25, color: 0x2ea58c },
};

export const FARES = { cab: 8, bus: 1.75, tube: 2.8, congestion: 15, ulez: 12.5, meal: 6 };
