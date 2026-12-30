import type { ZombieModel } from "../../client/graphics/undead";

export default {
  // Faded colours. Not brown, which disappears against this island, and not green, which looks like bare skin.
  shirts: [[0.44, 0.54, 0.64], [0.76, 0.76, 0.72], [0.36, 0.48, 0.52], [0.58, 0.54, 0.66], [0.64, 0.58, 0.36], [0.27, 0.31, 0.38], [0.66, 0.70, 0.74], [0.32, 0.45, 0.62], [0.70, 0.67, 0.61], [0.42, 0.44, 0.47]],
  plainShirts: [[0.24, 0.3, 0.42], [0.36, 0.33, 0.27], [0.42, 0.42, 0.45], [0.25, 0.35, 0.27], [0.44, 0.36, 0.44]],
  tall: [0.96, 0.15], broad: [1, 0.24],
} satisfies ZombieModel;
