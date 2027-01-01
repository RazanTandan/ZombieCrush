import type { ZombieInfo } from "../list";

export default {
  id: "giant",
  name: "Giant",
  rare: { first: [60, 110], again: 60 },
  r: 0.95, scale: 2.3, speed: 3.4, big: true,
  health: 1500, tough: { ram: 0.25, slow: 0.6, angry: 2.4 },
  punch: { damage: 120, lift: 0.8, every: 2.5, charge: 150, shove: 6, rammed: 60 },
  crush: 17, crushDown: 10, knock: 7, worth: 20, weight: 2, grip: 1.8,
  voice: { call: ["roar"], death: ["giant"] },
} satisfies ZombieInfo;
