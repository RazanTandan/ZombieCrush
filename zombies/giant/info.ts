import type { ZombieInfo } from "../list";

export default {
  id: "giant",
  name: "Giant",
  rare: { first: [60, 110], again: 60 },
  r: 0.95, scale: 2.3, speed: 3.4, big: true,
  crush: 17, crushDown: 10, knock: 7, worth: 20, weight: 2, grip: 1.8,
  voice: { wander: ["rumble"], chase: ["roar"], hang: ["roar"], fall: ["rumble", 3, 1.35], death: ["giant"] },
} satisfies ZombieInfo;
