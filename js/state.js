// Story-mode state: money, day, missions, owned cars, ghostling collection.
// Persists to localStorage so the game continues across sessions.
const KEY = 'munchminster_save_v3'; // v3: Underground added mid-ladder

export class GameState {
  constructor() { this.reset(); }

  reset() {
    this.money = 20;        // start with £20 in your pocket
    this.day = 1;
    this.missionIdx = 0;
    this.owned = [];        // [{id, x, z, heading}] parked cars
    this.collection = {};   // species -> count caught
    this.chargedDay = {};   // carId -> last day road charges were paid
    this.stats = { pellets: 0, ghosts: 0, crowns: 0, bus: 0, cab: 0, tube: 0, rested: 0, creatures: 0 };
  }

  load() {
    try {
      const j = JSON.parse(localStorage.getItem(KEY));
      if (j && typeof j.money === 'number') {
        this.money = j.money; this.day = j.day || 1; this.missionIdx = j.missionIdx || 0;
        this.owned = j.owned || []; this.collection = j.collection || {};
        this.chargedDay = j.chargedDay || {}; this.stats = Object.assign(this.stats, j.stats);
        return true;
      }
    } catch (e) { /* corrupt save — start fresh */ }
    return false;
  }

  save() {
    try {
      localStorage.setItem(KEY, JSON.stringify({
        money: this.money, day: this.day, missionIdx: this.missionIdx,
        owned: this.owned, collection: this.collection, chargedDay: this.chargedDay, stats: this.stats,
      }));
    } catch (e) { /* storage unavailable */ }
  }

  wipe() { try { localStorage.removeItem(KEY); } catch (e) {} }

  earn(a) { this.money += a; }
  canAfford(a) { return this.money >= a - 1e-9; }
  pay(a) { if (!this.canAfford(a)) return false; this.money -= a; return true; }
  charge(a) { this.money = Math.max(0, this.money - a); } // road charges never block you
}

export const CARS = {
  banger: { id: 'banger', name: "'98 Steel Banger", price: 500, ulez: false, ev: false, top: 17, color: 0x8a3a2e },
  hatch:  { id: 'hatch',  name: "'16 City Hatch",   price: 1400, ulez: true,  ev: false, top: 21, color: 0x2e5fc2 },
  ev:     { id: 'ev',     name: 'Electric Runner',  price: 2600, ulez: true,  ev: true,  top: 25, color: 0x2ea58c },
};

export const FARES = { cab: 8, bus: 1.75, tube: 2.8, congestion: 15, ulez: 12.5 };
