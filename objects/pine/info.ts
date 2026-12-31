import type { ObjectInfo } from "../list";

export default {
  id: "pine",
  solid: (s) => ({ r: 0.32 * s, top: 5 * s }),
  tree: true,
  made: "wood",
} satisfies ObjectInfo;
