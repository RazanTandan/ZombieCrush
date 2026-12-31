import type { Quat, Vec3 } from "./math";
export const MAX_PLAYERS = 6, SEND_HZ = 20, NAME_MAX = 14;
/** The colours of the cars. Messages contain the position in this list. */
export const COLORS = ["#d8432b", "#2f7fd6", "#e8b021", "#3f9c52", "#9b54c8", "#e8e2d2", "#2a2c33"];
export const COLOR_NAMES = ["Red", "Blue", "Yellow", "Green", "Purple", "White", "Black"] as const;
export type ColorName = (typeof COLOR_NAMES)[number];
/** px,py,pz, qx,qy,qz,qw, vx,vy,vz, steer, slide */
export type Wire = number[];
/** car: the id of a car from cars/list.ts */
export interface Player { id: number; name: string; color: number; car: string; slot: number; kills: number }
/** until: server time when this phase ends. mode (an id from modes/list.ts) and mins: what is played now, or what the host has chosen for the next round. frenzy: length of the wild last part, in ms. */
export interface Round {
  phase: "lobby" | "countdown" | "play" | "over"; until: number; mode: string; mins: number; frenzy: number; host: number;
  results?: Pick<Player, "id" | "name" | "color" | "kills">[];
}
export const LENGTHS = [5, 10];
export type ToServer =
  /** key: a random number of this browser tab, so a player who drops out gets their kills back */
  | { t: "create"; name: string; color: number; car: string; key: string }
  | { t: "join"; code: string; name: string; color: number; car: string; key: string; rejoin?: boolean }
  /** seen: the server time of the zombies on this player's screen */
  | { t: "s"; s: Wire; seen: number; reset?: boolean }
  /** the host chooses in the start panel, and everyone sees it. The same again when the round starts. */
  | { t: "choose" | "start"; mode: string; mins: number }
  | { t: "ping"; at: number };
export type ToClient =
  | { t: "welcome"; id: number; code: string; players: Player[] }
  | { t: "players"; players: Player[] }
  | { t: "round"; at: number; round: Round }
  /** kind: the id of a type from zombies/list.ts */
  | { t: "hit"; z: number; kind: string; by: number; kills: number }
  /** a rare one has appeared */
  | { t: "rare"; kind: string }
  /** z: nearby zombies, 7 numbers each (see Horde.wire). Only in every second message. */
  | { t: "snap"; at: number; cars: [number, Wire][]; z?: number[] }
  | { t: "fix"; s: Wire }
  | { t: "pong"; at: number }
  | { t: "error"; msg: string };

const r = (v: number, k: number) => Math.round(v * k) / k;
export const pack = (p: Vec3, q: Quat, v: Vec3, steer: number, slide: number): Wire =>
  [...p.map((x) => r(x, 100)), ...q.map((x) => r(x, 10000)), ...v.map((x) => r(x, 100)), r(steer, 100), r(slide, 10)];
export const unpack = (s: Wire) => ({
  p: [s[0], s[1], s[2]] as Vec3, q: [s[3], s[4], s[5], s[6]] as Quat, v: [s[7], s[8], s[9]] as Vec3, steer: s[10], slide: s[11],
});
