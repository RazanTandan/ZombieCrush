import type { CarInfo } from "../list";

export default {
  id: "buggy",
  name: "Old Buggy",
  color: "Red",
  roof: [0, 1.03, -0.3],
  engine: { sound: "buggy", gears: [8.5, 15, 23.5, 36], idle: 28, max: 178, shift: 0.22, quick: 9, pipes: [[-0.45, -0.31, -2.3]], smoke: [0, 0.42, 1.5] },
} satisfies CarInfo;
