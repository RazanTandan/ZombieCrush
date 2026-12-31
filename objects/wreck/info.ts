import type { ObjectInfo } from "../list";

/** An old car that has been standing there for years. */
export default {
  id: "wreck",
  solid: (s) => ({ box: [s, 2.1 * s], top: 1.6 * s }),
  made: "metal",
} satisfies ObjectInfo;
