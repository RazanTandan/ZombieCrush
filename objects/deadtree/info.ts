import type { ObjectInfo } from "../list";

export default {
  id: "deadtree",
  solid: (s) => ({ r: 0.32 * s, top: 5 * s }),
  tree: true,
  made: "wood",
} satisfies ObjectInfo;
