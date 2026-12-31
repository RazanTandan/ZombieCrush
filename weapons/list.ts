// All weapons of the game. A mode chooses the one that is on every car: see `gun` in modes/list.ts.
// To add one: copy a folder next to this file, change it, and add one line at the end of the list below. CONTRIBUTING.md explains every step.
// The server reads this file too, so there is no drawing code here. That is in the model.ts of each weapon.

/** What every info.ts must contain: all numbers of a weapon. Two numbers are the least and the most. Times are in seconds, distances in metres, angles in degrees. */
export interface WeaponInfo {
  /** The name of the folder, never change it later. */
  id: string;
  /** What players see. */
  name: string;
  /** Shots a second while the button is held down. */
  rate: number;
  /** What one bullet takes from the health of a zombie. */
  damage: number;
  /** How far a bullet flies. Up to `near` it does its full damage, from there on less and less, and at the end of its way `far` of it (0.4 is less than half). */
  range: number; near: number; far: number;
  /** Bullets in one magazine, how many more the car carries, and how long it takes to change the magazine. */
  magazine: number; spare: number; reload: number;
  /** How far a bullet can go off the aim: a short burst, and a very long one. */
  spread: [number, number];
  /** A long burst: how many shots stay accurate, how many it takes until the spread is at its most, and how long the gun then needs to calm down. */
  burst: { calm: number; wild: number; rest: number };
  /** Driving adds to the spread: a bump (for each m/s that the car is thrown up or down at once), a full drift, and never more than `most`. */
  shake: { bump: number; drift: number; most: number };
  /** How far the gun can look down and up, measured from the roof. */
  tilt: [number, number];
  /** How high its joint is above the roof, and how far the end of the barrel is in front of it. */
  height: number; barrel: number;
  /** Which recordings it plays when it fires, is reloaded, or has no bullets. "heavy": a big old machine gun. They are in sounds/. */
  sound: "heavy";
}

/** One line for every weapon. */
export const WEAPONS: WeaponInfo[] = [];
import machinegun from "./machinegun/info"; WEAPONS.push(machinegun);

/** The numbers of one weapon. An id that doesn't exist becomes the first weapon. */
export const weaponInfo = (id: string) => WEAPONS.find((w) => w.id === id) ?? WEAPONS[0];
