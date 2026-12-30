import type { ZombieInfo } from "../list";

export default {
  id: "runner",
  name: "Runner",
  share: 0.22,
  r: 0.42, scale: 0.96, speed: 8, dodges: true,
  crush: 10, knock: 3, worth: 1, weight: 1, grip: 0.8,
  voice: { wander: ["hiss"], chase: ["shriek", -4], hang: ["shriek", -3], fall: ["grunt", 0, 1.55], death: ["runner", -4] },
} satisfies ZombieInfo;
