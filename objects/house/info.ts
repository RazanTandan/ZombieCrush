import type { ObjectInfo } from "../list";

export default {
  id: "house",
  solid: (s) => ({ box: [3.6 * s, 2.8 * s], top: 5 }),
  building: true,
  made: "stone",
} satisfies ObjectInfo;
