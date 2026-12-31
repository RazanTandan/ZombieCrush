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
}

/** One line for every mode. */
export const MODES: ModeInfo[] = [];
import normal from "./normal"; MODES.push(normal);
import battlefield from "./battlefield"; MODES.push(battlefield);

/** The rules of one mode. An id that doesn't exist becomes the first mode. */
export const modeInfo = (id: string) => MODES.find((m) => m.id === id) ?? MODES[0];
