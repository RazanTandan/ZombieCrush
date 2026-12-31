// Battlefield: a gun on every car against a huge horde. It is being built step by step: until it has its own rules for hits and kills, it uses the ones of Normal.
import type { ModeInfo } from "./list";
import normal from "./normal";

export default {
  id: "battlefield",
  name: "Battlefield",
  text: "Three times the zombies, in big attacks. Not finished yet: the guns are still missing.",
  zombies: (players, frenzy) => 3 * normal.zombies(players, frenzy), // up to 210, and 315 in the final minute
  attacks: { first: [10, 16], quiet: [18, 26], attack: [30, 38], calm: 0.55, group: [4, 9], near: 65, far: 115 },
  huge: true,
} satisfies ModeInfo;
