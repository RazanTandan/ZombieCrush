// All kinds of objects that stand on the island.
// To add one: copy a folder next to this file, change it, add one line at the end of the list below, and say in scatter() in shared/world.ts where it stands. CONTRIBUTING.md explains every step.
// The server reads this file too, so there is no drawing code here. That is in the model.ts of each object.

/** What every info.ts must contain: the facts about one object. */
export interface ObjectInfo {
  /** The name of the folder. */
  id: string;
  /** What cars and zombies bump into, in metres. s is the size of this one: 1 is normal. top is its height: a car that jumps higher flies over it. */
  solid(s: number): Area & { top: number };
  /** A tree: zombies hide where four or more stand together, and birds sing in it. */
  tree?: boolean;
  /** A building: zombies hide around it. */
  building?: boolean;
  /** What flies off when a bullet hits it: splinters of wood, chips of stone, or sparks from metal. Only how it looks. */
  made: "wood" | "stone" | "metal";
}
/** A piece of ground in metres, with the object in the middle: round, or a box that turns with it. */
export type Area = { r: number } | { box: [halfWide: number, halfLong: number] };

/** One line for every object. */
export const OBJECTS: ObjectInfo[] = [];
import pine from "./pine/info"; OBJECTS.push(pine);
import palm from "./palm/info"; OBJECTS.push(palm);
import deadtree from "./deadtree/info"; OBJECTS.push(deadtree);
import rock from "./rock/info"; OBJECTS.push(rock);
import house from "./house/info"; OBJECTS.push(house);
import wreck from "./wreck/info"; OBJECTS.push(wreck);

/** The facts about one object. */
export function objectInfo(id: string) {
  const o = OBJECTS.find((x) => x.id === id); if (!o) throw new Error(`There is no object "${id}" in objects/list.ts`); return o;
}
