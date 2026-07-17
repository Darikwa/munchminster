// The story ladder. Each mission checks live stats/state; completing one
// pays out and reveals the next.
import { SPECIES } from './creatures.js';

export const MISSIONS = [
  { text: 'Eat 25 pellets on the streets of Soho', reward: 10,
    check: (s) => s.stats.pellets >= 25 },
  { text: 'Catch your first ghostling (follow the light beams)', reward: 25,
    check: (s) => s.stats.creatures >= 1 },
  { text: 'Ride a London bus (£1.75 — walk up and press E)', reward: 10,
    check: (s) => s.stats.bus >= 1 },
  { text: 'Hail a black cab and take a ride (£8)', reward: 10,
    check: (s) => s.stats.cab >= 1 },
  { text: 'Take the Underground (£2.80 — find a roundel)', reward: 15,
    check: (s) => s.stats.tube >= 1 },
  { text: 'Eat a frightened ghost (grab a blue orb first)', reward: 30,
    check: (s) => s.stats.ghosts >= 1 },
  { text: 'Collect 3 rooftop crowns (climb — hold SPACE at a wall)', reward: 50,
    check: (s) => s.stats.crowns >= 3 },
  { text: 'Save up and buy a car from the GARAGE on Brewer Street', reward: 0,
    check: (s) => s.owned.length >= 1 },
  { text: 'Go HOME to Greek Street and rest until tomorrow', reward: 20,
    check: (s) => s.stats.rested >= 1 },
  { text: `Catch all ${SPECIES.length} ghostling species`, reward: 200,
    check: (s) => Object.keys(s.collection).length >= SPECIES.length },
  { text: 'Clear Soho — eat every last pellet', reward: 0,
    check: () => false }, // completed by the win condition itself
];

export class Missions {
  constructor(state) { this.state = state; }
  get current() { return MISSIONS[Math.min(this.state.missionIdx, MISSIONS.length - 1)]; }
  get done() { return this.state.missionIdx >= MISSIONS.length; }
  // returns a completed mission (for toasting) or null
  update() {
    if (this.done) return null;
    const m = this.current;
    if (m.check(this.state)) {
      this.state.missionIdx++;
      if (m.reward) this.state.earn(m.reward);
      this.state.save();
      return m;
    }
    return null;
  }
}
