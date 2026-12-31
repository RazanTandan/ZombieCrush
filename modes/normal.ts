// Normal: the game as it was before there were modes. The owner wants it to stay exactly like this: test/normal.test.ts watches over it.
import type { ModeInfo } from "./list";

export default {
  id: "normal",
  name: "Normal",
  text: "Crush zombies with your car.",
  keys: "W A S D or arrow keys to drive. Space: handbrake. C: look back. R: back to the road. M: sound on or off.",
  tip: "Hit zombies at 36 km/h or more to crush them. Slow down and they grab you.",
  words: { score: "crushed", go: "CRUSH THEM!", none: "Not a single zombie was crushed." },
  zombies: (players, frenzy) => (34 + 6 * players) * (frenzy ? 1.5 : 1),
} satisfies ModeInfo;
