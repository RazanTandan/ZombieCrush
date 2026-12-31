import type { Quat, Vec3 } from "./math";
export const MAX_PLAYERS = 6, SEND_HZ = 20, NAME_MAX = 14;
/** The colours of the cars. Messages contain the position in this list. */
export const COLORS = ["#d8432b", "#2f7fd6", "#e8b021", "#3f9c52", "#9b54c8", "#e8e2d2", "#2a2c33"];
export const COLOR_NAMES = ["Red", "Blue", "Yellow", "Green", "Purple", "White", "Black"] as const;
export type ColorName = (typeof COLOR_NAMES)[number];
/** px,py,pz, qx,qy,qz,qw, vx,vy,vz, steer, slide */
export type Wire = number[];
/** car: the id of a car from cars/list.ts. assists: always 0 in modes without them. */
export interface Player { id: number; name: string; color: number; car: string; slot: number; kills: number; assists: number }
/** until: server time when this phase ends. mode (an id from modes/list.ts) and mins: what is played now, or what the host has chosen for the next round. frenzy: length of the wild last part, in ms. */
export interface Round {
  phase: "lobby" | "countdown" | "play" | "over"; until: number; mode: string; mins: number; frenzy: number; host: number;
  results?: Pick<Player, "id" | "name" | "color" | "kills" | "assists">[];
}
/** The gun of a player, see shared/gun.ts. Times are in ms on the server's clock. at: the last position message it has seen. ready: when it can fire again. full: when the new magazine is in, 0 = not reloading. heat: 0 to 1 in a long burst. shots: how many so far. */
export interface GunState { at: number; loaded: number; spare: number; ready: number; full: number; heat: number; shots: number }
/** What friends see of a gun: which way it aims and how high (in thousandths of a radian), how many shots so far, and 1 while it reloads. */
export type GunView = [number, number, number, 0 | 1];
export const LENGTHS = [5, 10];
export type ToServer =
  /** key: a random number of this browser tab, so a player who drops out gets their kills back */
  | { t: "create"; name: string; color: number; car: string; key: string }
  | { t: "join"; code: string; name: string; color: number; car: string; key: string; rejoin?: boolean }
  /** seen: the server time of the zombies on this player's screen. gun: only in modes with a gun: [which way the player aims, how high, 1 = fires, 1 = wants to reload, bullets loaded, bullets spare] */
  | { t: "s"; s: Wire; seen: number; gun?: number[]; reset?: boolean }
  /** the host chooses in the start panel, and everyone sees it. The same again when the round starts. */
  | { t: "choose" | "start"; mode: string; mins: number }
  | { t: "ping"; at: number };
export type ToClient =
  | { t: "welcome"; id: number; code: string; players: Player[] }
  | { t: "players"; players: Player[] }
  | { t: "round"; at: number; round: Round }
  /** A zombie is dead. kind: the id of a type from zombies/list.ts. by: who gets the kill, and kills: how many they have now. way: which way the bullet flew that killed it, if it was one. last: whose car or bullet it was in the end, if that is somebody else. help: who gets an assist, and how many they have now. */
  | { t: "hit"; z: number; kind: string; by: number; kills: number; way?: number; last?: number; help?: [number, number][] }
  /** Your gun, when a crate has filled it up or when your screen shows something else than the server knows. */
  | ({ t: "gun" } & GunState)
  /** All ammo crates: x, z, and 1 if it is there. */
  | { t: "crates"; list: [number, number, 0 | 1][] }
  /** a rare one has appeared */
  | { t: "rare"; kind: string }
  /** z: nearby zombies, 7 numbers each (see Horde.wire). Only in every second message, and not in modes with a huge horde: there packCrowd sends them on their own. */
  | { t: "snap"; at: number; cars: [number, Wire, GunView?][]; z?: number[] }
  | { t: "fix"; s: Wire }
  | { t: "pong"; at: number }
  | { t: "error"; msg: string };

/** Nearby zombies as bytes: 8 for each one, 1 more if it has lost health, and 3 more if it hangs on a car. at: the server's time. list: see Horde.wire. */
export function packCrowd(at: number, list: number[]): Uint8Array {
  const d = new DataView(new ArrayBuffer(8 + (list.length / 7) * 12)); let o = 8; d.setFloat64(0, at);
  for (let i = 0; i < list.length; i += 7) {
    d.setUint16(o, list[i]); d.setUint8(o + 2, list[i + 1]); d.setUint8(o + 3, Math.min(list[i + 4], 128 + (list[i + 4] & 127))); d.setInt16(o + 4, list[i + 2]); d.setInt16(o + 6, list[i + 3]); o += 8;
    if (list[i + 4] > 127) d.setUint8(o++, list[i + 4] >> 7);
    if (list[i + 5]) { d.setUint16(o, list[i + 5]); d.setUint8(o + 2, list[i + 6]); o += 3; }
  }
  return new Uint8Array(d.buffer, 0, o);
}
export function unpackCrowd(b: ArrayBuffer): { at: number; list: number[] } {
  const d = new DataView(b), list: number[] = []; let o = 8;
  while (o < b.byteLength) {
    const what = d.getUint8(o + 2), look = d.getUint8(o + 3), hurt = look > 127 ? 1 : 0, more = o + 8 + hurt, held = (what & 7) === 3; // 3: HOLD in zombies.ts
    list.push(d.getUint16(o), what, d.getInt16(o + 4), d.getInt16(o + 6), hurt ? (look & 127) + 128 * d.getUint8(o + 8) : look, held ? d.getUint16(more) : 0, held ? d.getUint8(more + 2) : 0); o = more + (held ? 3 : 0);
  }
  return { at: d.getFloat64(0), list };
}

const r = (v: number, k: number) => Math.round(v * k) / k;
export const pack = (p: Vec3, q: Quat, v: Vec3, steer: number, slide: number): Wire =>
  [...p.map((x) => r(x, 100)), ...q.map((x) => r(x, 10000)), ...v.map((x) => r(x, 100)), r(steer, 100), r(slide, 10)];
export const unpack = (s: Wire) => ({
  p: [s[0], s[1], s[2]] as Vec3, q: [s[3], s[4], s[5], s[6]] as Quat, v: [s[7], s[8], s[9]] as Vec3, steer: s[10], slide: s[11],
});
