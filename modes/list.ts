// All modes of the game, in the order of the start panel. The first one is what a new room starts with.
// Every mode is one file next to this one, with all its rules. The rest of the game asks the mode what its rules are, and never which mode it is.
// The server reads these files too, so there is no drawing code here.

/** The rules of one mode. */
export interface ModeInfo {
  /** The name of the file. It is sent to the players, so never change it later. */
  id: string;
  /** What players see in the start panel. */
  name: string;
  /** What you do in it, in one short sentence. */
  text: string;
  /** What the keys do. */
  keys: string;
  /** How to play it, in one line below the keys. */
  tip: string;
  /** The words for a dead zombie: next to your number under the timer, when the round starts, and when nobody has got one. */
  words: { score: string; go: string; none: string };
  /** How many zombies there are at most. frenzy: it is the wild last part of a round. */
  zombies(players: number, frenzy: boolean): number;
  /** Quiet moments and big attacks. Without this line zombies stay near their hiding places until a car comes close. */
  attacks?: AttackRules;
  /** Zombies have health and die when it is gone. Without this line one fast hit with a car is enough. How much each type has is in its info.ts. */
  health?: HealthRules;
  /** Killing is shared work: whoever did the most damage gets the kill, and everyone else who helped gets an assist. Without this line the last hit gets the kill. Only in modes with health. */
  assists?: boolean;
  /** Every car has a gun on its roof. The mouse aims it, R reloads, and T brings the car back to the road instead of R. Only in modes with health. */
  gun?: GunRules;
  /** Every car has health, and zombies take it away. At 0 it is a wreck, and its player gets a new one. Without this line nothing can happen to a car. How much each type of zombie does is in its info.ts. Only in modes with health. */
  car?: CarRules;
  /** For hundreds of zombies: the server moves them 10 times a second instead of 20, as often as players hear about them. That takes half the work. */
  huge?: boolean;
}
/** Two numbers are the least and the most. Times are in seconds, distances in metres. */
export interface AttackRules {
  /** When the first attack begins, how long it is quiet between two attacks, and how long an attack takes. The wild last part of a round is one long attack. */
  first: [number, number]; quiet: [number, number]; attack: [number, number];
  /** How many of the zombies there are in quiet moments: 0.5 is half of them. */
  calm: number;
  /** How many come together. */
  group: [number, number];
  /** A new group appears at least near away from every car. In an attack it is at most far away from the one it goes for, and everyone who is closer than that joins in. */
  near: number; far: number;
}

/** weapon: the id of one from weapons/list.ts. crates: how many ammo crates stand on the island. back: seconds until one that was taken is there again. */
export interface GunRules { weapon: string; crates: number; back: number }

/** The same for every car. Times are in seconds. */
export interface CarRules {
  /** The health of a new car. */
  health: number;
  /** The most that all zombies with `hurts` together do to one car in a second, however many there are. Those with a punch come on top. */
  most: number;
  /** A damaged car drives worse. One step for each line, from the first to the worst: `below` this part of its health (0.6 is 60%), `power` is what is left of the engine, and `pull` how far the car steers by itself to the side that was hit most (0.04 is 4% of a full turn of the wheel). */
  weak: { below: number; power: number; pull: number }[];
  /** After `wait` without damage it repairs itself: this much health a second, but only up to this part of it (0.5 is half). */
  repair: { wait: number; speed: number; to: number };
  /** How much health an ammo crate gives back. */
  crate: number;
  /** After a wreck: how long it takes until the new car comes, and how long nothing can hurt that one. */
  back: { wait: number; safe: number };
}

/** Speeds are in m/s, times in seconds. */
export interface HealthRules {
  /** Everyone has this many times the health in their info.ts. */
  times: number;
  /** A hit in the head does this many times the damage. */
  head: number;
  /** A hit in the leg: how fast it still is (0.45 is less than half as fast), and for how long. */
  leg: { pace: number; time: number };
  /** The damage of a car: [speed, damage], from slow to fast, and in between for speeds in between. Slower than the first one does nothing. */
  ram: [number, number][];
}

/** One line for every mode. */
export const MODES: ModeInfo[] = [];
import normal from "./normal"; MODES.push(normal);
import battlefield from "./battlefield"; MODES.push(battlefield);

/** The rules of one mode. An id that doesn't exist becomes the first mode. */
export const modeInfo = (id: string) => MODES.find((m) => m.id === id) ?? MODES[0];
