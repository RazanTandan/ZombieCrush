import type { WeaponInfo } from "../list";

export default {
  id: "machinegun",
  name: "Machine gun",
  rate: 10, damage: 25,
  range: 120, near: 70, far: 0.4,
  magazine: 100, spare: 400, reload: 4,
  spread: [0.25, 1.8], burst: { calm: 8, wild: 35, rest: 0.9 },
  shake: { bump: 0.25, drift: 0.7, most: 1.2 },
  tilt: [-38, 60], height: 0.42, barrel: 1.12,
  sound: "heavy",
} satisfies WeaponInfo;
