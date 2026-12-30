import type { CarInfo } from "../list";

export default {
  id: "buggy",
  name: "Old Buggy",
  color: "Red",
  engine: { sound: "buggy", gears: [8.5, 15, 23.5, 36], idle: 27, max: 178, shift: 0.22, quick: 9, pipes: [[-0.45, -0.31, -2.3]], smoke: [0, 0.42, 1.5] },
  rattles: true,
} satisfies CarInfo;
