// All cars of the game, in the order of the menu.
// To add one: copy a folder next to this file, change it, and add one line at the end of the list below. CONTRIBUTING.md explains every step.
// The server reads this file too, so there is no drawing code here. That is in the model.ts of each car.
import type { Vec3 } from "../shared/math";
import type { ColorName } from "../shared/protocol";

/** What every info.ts must contain: the facts about a car. All cars drive and hit exactly the same, so nobody has an advantage. */
export interface CarInfo {
  /** The name of the folder. It is sent to the other players and remembered by the browser, so never change it later. */
  id: string;
  /** What players see in the menu. */
  name: string;
  /** The colour it has until the player picks another. */
  color: ColorName;
  /** Where a gun stands on its roof, in modes with guns: the middle of the roof, in metres from the middle of the car. */
  roof: Vec3;
  /** null: an electric car. It has one gear, whines instead of roaring, and never smokes. */
  engine: Engine | null;
}
/** An engine that burns fuel. It only decides how the car sounds and smokes. */
export interface Engine {
  /** Which engine it sounds like. "buggy": a small, rough petrol engine. "truck": a heavy diesel. "hilux": a pickup diesel. "v8": a big, uneven petrol engine. The recordings are in sounds/. */
  sound: "hilux" | "buggy" | "truck" | "v8";
  /** A diesel smokes a little more. */
  diesel?: boolean;
  /** The speed in m/s where each gear is at its highest. */
  gears: number[];
  /** Explosions a second, standing still and at the most. */
  idle: number; max: number;
  /** Seconds without power while it changes gear. */
  shift: number;
  /** How quickly it gains and loses speed. */
  quick: number;
  /** Where the exhaust pipes end, because smoke comes out there: under the rear bumper, where the owner wants it. */
  pipes: Vec3[];
  /** Where smoke comes out when the engine is damaged. */
  smoke: Vec3;
}

/** One line for every car. */
export const CARS: CarInfo[] = [];
import buggy from "./buggy/info"; CARS.push(buggy);
import sanku from "./sanku/info"; CARS.push(sanku);
import dusti from "./dusti/info"; CARS.push(dusti);
import hilux from "./hilux/info"; CARS.push(hilux);
import ghost from "./ghost/info"; CARS.push(ghost);

/** The facts about one car. An id that doesn't exist (a browser with an older or newer game) becomes the first car. */
export const carInfo = (id: string) => CARS.find((c) => c.id === id) ?? CARS[0];
