import type { CarInfo } from "../list";

export default {
  id: "dusti",
  name: "Dusti",
  color: "Blue",
  roof: [0, 1.2, -0.3],
  engine: { sound: "truck", diesel: true, gears: [6, 10.5, 16.5, 25, 37], idle: 30.9, max: 112, shift: 0.38, quick: 5.5, pipes: [[0.45, -0.31, -2.32]], smoke: [0, 0.58, 1.45] },
} satisfies CarInfo;
