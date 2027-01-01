import type { ZombieInfo } from "../list";

export default {
  id: "runner",
  name: "Runner",
  share: 0.22,
  r: 0.42, scale: 0.96, speed: 8, dodges: true,
  crush: 10, knock: 3, health: 70, hurts: 8, worth: 1, weight: 1, grip: 0.8,
  voice: { call: ["screech", -3], death: ["runner", -3] },
} satisfies ZombieInfo;
