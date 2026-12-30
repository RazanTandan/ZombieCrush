import type { ZombieModel } from "../../client/graphics/undead";

export default {
  shirts: [[0.36, 0.17, 0.43]], plainShirts: [[0.3, 0.14, 0.34]], // purple
  tall: [1.04, 0], broad: [1.1, 0],
  grow: { chest: [1.34, 1.08, 1.4], head: [0.74, 0.86, 0.74], arms: [1.3, 1, 1.25], thighs: [1.25, 1, 1.25] },
} satisfies ZombieModel;
