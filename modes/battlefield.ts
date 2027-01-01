// Battlefield: a gun on every car against a huge horde. The numbers of the gun are in weapons/machinegun/info.ts.
import type { ModeInfo } from "./list";
import normal from "./normal";

export default {
  id: "battlefield",
  name: "Battlefield",
  text: "A gun on every car against a huge horde that attacks from all sides.",
  keys: "Mouse aims, left fires, right zooms. R: reload. T: back to the road. W A S D: drive. Space: handbrake.",
  tip: "Aim at the head. Yellow boxes on the map: ammo and repairs. You can't shoot zombies on your own car: swerve!",
  words: { score: "kills", go: "OPEN FIRE!", none: "Not a single zombie was killed." },
  zombies: (players, frenzy) => 3 * normal.zombies(players, frenzy), // up to 210, and 315 in the final minute
  attacks: { first: [10, 16], quiet: [18, 26], attack: [30, 38], calm: 0.55, group: [4, 9], near: 65, far: 115 },
  health: { times: 2, head: 2, leg: { pace: 0.45, time: 2 }, ram: [[3, 10], [10, 100], [19.4, 200]] }, // 36 km/h does 100, 70 km/h or more 200
  assists: true,
  gun: { weapon: "machinegun", crates: 5, back: 45 },
  car: {
    health: 1000, most: 40, // four walkers on a car that stands still need 25 seconds
    weak: [{ below: 0.6, power: 0.9, pull: 0 }, { below: 0.3, power: 0.75, pull: 0.04 }],
    repair: { wait: 10, speed: 10, to: 0.5 }, crate: 300, back: { wait: 5, safe: 4 },
  },
  huge: true,
} satisfies ModeInfo;
