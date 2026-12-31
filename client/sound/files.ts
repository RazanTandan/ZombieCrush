// Loads the sound files while the menu is open. scripts/sounds.mjs makes them, and list.json says where every sound begins.
import LIST from "../../sounds/list.json";
import type { WeaponInfo } from "../../weapons/list";
import { RATE } from "./tone";

export type Group = keyof typeof LIST;
/** The voices of the zombies in sounds/zombies.mp3. Every one has several versions. */
export const VOICES = ["groan", "screech", "roar", "walker", "runner", "giant"] as const;
export type VoiceName = (typeof VOICES)[number];
/** What every gun can do: fire, lose its old box, get a new one, take in the belt, snap its bolt shut, and click without bullets. The first word of the name says which recordings, see `sound` in weapons/list.ts. */
export const GUN = ["shot", "off", "on", "belt", "bolt", "empty"] as const;
export type GunName = `${WeaponInfo["sound"]} ${(typeof GUN)[number]}`;
/** One sound: a piece of a file. at and long are in seconds. hz: explosions a second, for engines. */
export interface Clip { name: string; at: number; long: number; hz?: number; buffer: AudioBuffer }
/** done is called for every file that arrived. A file that doesn't come is left out: the game runs without it. */
export function load(done: (group: Group, clips: Clip[]) => void) {
  return Promise.all((Object.keys(LIST) as Group[]).map(async (g) => {
    try {
      const { v, sounds } = LIST[g], r = await fetch(`/sounds/${g}.mp3?v=${v}`); if (!r.ok) throw new Error(`status ${r.status}`);
      const buffer = await new OfflineAudioContext(1, 1, RATE).decodeAudioData(await r.arrayBuffer()); done(g, sounds.map((s) => ({ ...s, buffer })));
    } catch (e) { console.warn(`The sound file ${g}.mp3 is missing:`, e); }
  }));
}
