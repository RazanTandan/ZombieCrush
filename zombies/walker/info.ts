import type { ZombieInfo } from "../list";

export default {
  id: "walker",
  name: "Walker",
  r: 0.45, scale: 1, speed: 4.2,
  crush: 10, knock: 3, health: 100, hurts: 10, worth: 1, weight: 1, grip: 1,
  voice: { call: ["groan"], death: ["walker"] },
} satisfies ZombieInfo;
