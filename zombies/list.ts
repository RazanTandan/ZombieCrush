// All types of zombies.
// To add one: copy a folder next to this file, change it, and add one line at the end of the list below. CONTRIBUTING.md explains every step.
// The server reads this file too, so there is no drawing code here. That is in the model.ts of each type. What zombies do is in server/horde.ts.
import type { VoiceName } from "../client/sound/files";

/** What every info.ts must contain: the facts about one type. The server decides with these numbers, and the browser shows a hit with the same ones. */
export interface ZombieInfo {
  /** The name of the folder. */
  id: string;
  /** What players read when it is a rare one. */
  name: string;

  /** How many of all zombies are of this type: 0.22 is 22 of 100. The first type in the list has no number: it is all the rest. */
  share?: number;
  /** Instead of a share: it comes alone, one at a time, and everyone is told. In seconds: the first one comes between the two numbers of first, the next one when the last one has been gone for as long as again. */
  rare?: { first: [number, number]; again: number };

  /** Half its width in metres, for hits. */
  r: number;
  /** Its size: 1 is a grown-up. */
  scale: number;
  /** How fast it chases a car, in m/s. */
  speed: number;
  /** It jumps out of the way of a fast car. */
  dodges?: boolean;
  /** Heavy: slow in everything it does, heard from far away, and hitting it takes much of the car's speed. */
  big?: boolean;

  /** The speed in m/s that crushes it (10 is 36 km/h), and the speed that only knocks it over. */
  crush: number; knock: number;
  /** The speed that crushes it while it lies on the ground. Without this line it is the same as crush. */
  crushDown?: number;
  /** How much damage it takes, in modes in which zombies have health. The mode multiplies it. In the other modes one fast hit is enough. */
  health: number;
  /** In modes with health: a tough one feels only a part of a car's damage (ram: 0.25 is a quarter), falls over only at its crush speed, and a hit in the head or leg is like any other. Below half of its health it gets slower, below a quarter angry and fast: slow and angry say how fast compared with speed. */
  tough?: { ram: number; slow: number; angry: number };
  /** In modes in which cars have health: how much it takes from a car each second while it hangs on, or stands next to a slow one and hits it. */
  hurts?: number;
  /** Instead of hurts, for heavy ones: it never hangs on. It stands next to a slow car, lifts its arm, and hits whoever is still there when the arm comes down. */
  punch?: Punch;
  /** How many kills it counts as. */
  worth: number;
  /** How much it drags on a car. All zombies on one car together can weigh 4. */
  weight: number;
  /** How hard it is to shake off. */
  grip: number;

  /** What it sounds like: while it lives, and when it is crushed. */
  voice: { call: Voice; death: Voice };
}
/** Times are in seconds. */
export interface Punch {
  /** How much health a punch takes, how long it lifts its arm before, and how long it takes from one punch to the next one at least. */
  damage: number; lift: number; every: number;
  /** When an angry one (see tough) runs into a car: how much that takes, and how fast the car flies to the side, in m/s. */
  charge: number; shove: number;
  /** What it costs a car to ram it at its crush speed or faster. */
  rammed: number;
}
/** A voice from VOICES in client/sound/files.ts, how much louder it is in decibels (below 0 is quieter), and how much higher (below 1 is lower). */
export type Voice = [sound: VoiceName, louder?: number, higher?: number];

/** One line for every type. */
export const ZOMBIES: ZombieInfo[] = [];
import walker from "./walker/info"; ZOMBIES.push(walker);
import runner from "./runner/info"; ZOMBIES.push(runner);
import giant from "./giant/info"; ZOMBIES.push(giant);

/** The facts about one type. An id that doesn't exist becomes the first type. */
export const zombieInfo = (id: string) => ZOMBIES.find((z) => z.id === id) ?? ZOMBIES[0];
