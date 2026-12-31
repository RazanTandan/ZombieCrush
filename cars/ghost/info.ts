import type { CarInfo } from "../list";

export default {
  id: "ghost",
  name: "Ghost",
  color: "Purple",
  engine: { sound: "v8", gears: [10, 17, 26, 37], idle: 48, max: 373, shift: 0.26, quick: 8, pipes: [[-0.45, -0.37, -2.3]], smoke: [0, 0.46, 1.4] },
} satisfies CarInfo;
