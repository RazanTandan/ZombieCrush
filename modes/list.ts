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
  /** How many zombies there are at most. frenzy: it is the wild last part of a round. */
  zombies(players: number, frenzy: boolean): number;
  /** Quiet moments and big attacks. Without this line zombies stay near their hiding places until a car comes close. */
  attacks?: AttackRules;
  /** For hundreds of zombies: the server moves them 10 times a second instead of 20, as often as players hear about them, and sends them as a few bytes instead of text. That takes half the work and a third of the data. */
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

/** One line for every mode. */
export const MODES: ModeInfo[] = [];
import normal from "./normal"; MODES.push(normal);
import battlefield from "./battlefield"; MODES.push(battlefield);

/** The rules of one mode. An id that doesn't exist becomes the first mode. */
export const modeInfo = (id: string) => MODES.find((m) => m.id === id) ?? MODES[0];
