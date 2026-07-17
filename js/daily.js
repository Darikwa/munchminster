// Daily challenges: three rotating tasks a day, each paying out on the spot.
// Deterministic per day so everyone on the same day gets the same board.
export const TASK_POOL = [
  { id: 'pellets60',  text: 'Munch 60 pellets today',            counter: 'pellets',  target: 60,   reward: 15 },
  { id: 'pellets120', text: 'Munch 120 pellets today',           counter: 'pellets',  target: 120,  reward: 28 },
  { id: 'ghostlings2', text: 'Catch 2 ghostlings today',         counter: 'creatures', target: 2,   reward: 30 },
  { id: 'tube1',      text: 'Ride the Underground today',        counter: 'tube',     target: 1,    reward: 10 },
  { id: 'bus1',       text: 'Take a bus today',                  counter: 'bus',      target: 1,    reward: 8 },
  { id: 'cab1',       text: 'Take a black cab today',            counter: 'cab',      target: 1,    reward: 12 },
  { id: 'crowns2',    text: 'Collect 2 rooftop crowns today',    counter: 'crowns',   target: 2,    reward: 25 },
  { id: 'bopped2',    text: 'Bop 2 frightened ghosts today',     counter: 'ghosts',   target: 2,    reward: 20 },
  { id: 'walk1k',     text: 'Walk 1 km today',                   counter: 'walkM',    target: 1000, reward: 10, m: true },
  { id: 'sprint400',  text: 'Sprint 400 m today',                counter: 'sprintM',  target: 400,  reward: 8,  m: true },
  { id: 'orbs2',      text: 'Grab 2 power orbs today',           counter: 'orbs',     target: 2,    reward: 12 },
  { id: 'climb3',     text: 'Climb 3 buildings today',           counter: 'climbs',   target: 3,    reward: 15 },
];

export class Daily {
  constructor(gs) { this.gs = gs; this.refresh(); }

  refresh() {
    const gs = this.gs;
    if (gs.dailyDay !== gs.day) {
      gs.dailyDay = gs.day;
      gs.dailyCounters = {};
      gs.dailyDone = {};
    }
    // three deterministic distinct picks for the day
    const picks = [];
    let seed = gs.day * 2654435761 % 4294967296;
    while (picks.length < 3) {
      seed = (seed * 1103515245 + 12345) % 4294967296;
      const t = TASK_POOL[seed % TASK_POOL.length];
      if (!picks.includes(t)) picks.push(t);
    }
    this.tasks = picks;
  }

  bump(counter, amount = 1) {
    const c = this.gs.dailyCounters;
    c[counter] = (c[counter] || 0) + amount;
  }

  // returns array of tasks completed just now (pay + toast in caller)
  update() {
    const done = [];
    for (const t of this.tasks) {
      if (this.gs.dailyDone[t.id]) continue;
      if ((this.gs.dailyCounters[t.counter] || 0) >= t.target) {
        this.gs.dailyDone[t.id] = true;
        this.gs.earn(t.reward);
        done.push(t);
      }
    }
    return done;
  }

  progressText(t) {
    const v = Math.min(this.gs.dailyCounters[t.counter] || 0, t.target);
    const shown = t.m ? Math.round(v) + '/' + t.target + 'm' : v + '/' + t.target;
    return this.gs.dailyDone[t.id] ? 'DONE +£' + t.reward : shown;
  }
}
