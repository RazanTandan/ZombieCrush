import type { ZombieModel } from "../../client/graphics/undead";

export default {
  shirts: [[0.72, 0.12, 0.08]], plainShirts: [[0.85, 0.24, 0.1]], // always red, so players can tell it from the others
  tall: [0.96, 0.15], broad: [1, 0.24],
  runs: true,
} satisfies ZombieModel;
