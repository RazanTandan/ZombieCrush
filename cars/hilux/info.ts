import type { CarInfo } from "../list";

export default {
  id: "hilux",
  name: "Toyota Hilux",
  color: "White",
  roof: [0, 1.02, -0.25],
  engine: { sound: "hilux", diesel: true, gears: [7, 12.5, 19.5, 28, 39], idle: 24.3, max: 124, shift: 0.26, quick: 7.5, pipes: [[-0.55, -0.42, -2.3]], smoke: [0, 0.44, 1.5] },
} satisfies CarInfo;
