import type { ObjectInfo } from "../list";

export default {
  id: "rock",
  solid: (s) => ({ r: 0.95 * s, top: s }),
  made: "stone",
} satisfies ObjectInfo;
