// Battlefield: a gun on every car against a huge horde. It is being built step by step: the guns are still missing.
import type { ModeInfo } from "./list";
import normal from "./normal";

export default {
  id: "battlefield",
  name: "Battlefield",
  text: "A huge horde that attacks from all sides. The faster you hit a zombie, the more it hurts. Not finished yet: the guns are still missing.",
  tip: "Hit zombies at 70 km/h or more to kill them at once. Slower hits only hurt them. Slow down and they grab you.",
  zombies: (players, frenzy) => 3 * normal.zombies(players, frenzy), // up to 210, and 315 in the final minute
  attacks: { first: [10, 16], quiet: [18, 26], attack: [30, 38], calm: 0.55, group: [4, 9], near: 65, far: 115 },
  health: { times: 2, head: 2, leg: { pace: 0.45, time: 2 }, ram: [[3, 10], [10, 100], [19.4, 200]] }, // 36 km/h does 100, 70 km/h or more 200
  huge: true,
} satisfies ModeInfo;
