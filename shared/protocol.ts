import type { Quat, Vec3 } from "./math";
/** Count this up when a page from before can't understand the messages any more. Whoever still has it open is then asked to reload it. */
export const VERSION = 3;
export const MAX_PLAYERS = 6, SEND_HZ = 20, NAME_MAX = 14;
/** The colours of the cars. Messages contain the position in this list. */
export const COLORS = ["#d8432b", "#2f7fd6", "#e8b021", "#3f9c52", "#9b54c8", "#e8e2d2", "#2a2c33"];
export const COLOR_NAMES = ["Red", "Blue", "Yellow", "Green", "Purple", "White", "Black"] as const;
export type ColorName = (typeof COLOR_NAMES)[number];
/** px,py,pz, qx,qy,qz,qw, vx,vy,vz, steer, slide */
export type Wire = number[];
/** car: the id of a car from cars/list.ts. assists, and deaths (how often their car was destroyed): always 0 in modes without them. */
export interface Player { id: number; name: string; color: number; car: string; slot: number; kills: number; assists: number; deaths: number }
/** until: server time when this phase ends. mode (an id from modes/list.ts) and mins: what is played now, or what the host has chosen for the next round. frenzy: length of the wild last part, in ms. */
export interface Round {
  phase: "lobby" | "countdown" | "play" | "over"; until: number; mode: string; mins: number; frenzy: number; host: number;
  results?: Pick<Player, "id" | "name" | "color" | "kills" | "assists" | "deaths">[];
}
/** The gun of a player, see shared/gun.ts. Times are in ms on the server's clock. at: the last position message it has seen. ready: when it can fire again. full: when the new magazine is in, 0 = not reloading. heat: 0 to 1 in a long burst. shots: how many so far. */
export interface GunState { at: number; loaded: number; spare: number; ready: number; full: number; heat: number; shots: number }
/** What friends see of a gun: which way it aims and how high (in thousandths of a radian), how many shots so far, and 1 while it reloads. */
export type GunView = [number, number, number, 0 | 1];
export const LENGTHS = [5, 10];
export type ToServer =
  /** v: see VERSION. key: a random number of this browser tab, so a player who drops out gets their kills back */
  | { t: "create"; v: number; name: string; color: number; car: string; key: string }
  | { t: "join"; v: number; code: string; name: string; color: number; car: string; key: string; rejoin?: boolean }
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
  /** A car is destroyed. deaths: how many times now. back: the server time when its player gets a new one. */
  | { t: "wreck"; id: number; deaths: number; back: number }
  /** Your new car stands here. Put it there and say so with reset: until then it is still a wreck for everyone. */
  | { t: "born"; p: Vec3; yaw: number }
  /** Something heavy ran into your car: it gets this much faster, along x and z. */
  | { t: "shove"; v: [number, number] }
  /** All ammo crates: x, z, and 1 if it is there. */
  | { t: "crates"; list: [number, number, 0 | 1][] }
  /** a rare one has appeared */
  | { t: "rare"; kind: string }
  /** z: nearby zombies, 7 numbers each (see Horde.wire). Only in every second message. This one travels as bytes, see packSnap, and without the player's own car.
   *  mine, and the last one for each car: how much health it has, from 0 for a wreck to 255. Only in modes in which cars have health, and only during a round.
   *  side: which side of the player's own car was hit most, 1 left and -1 right. Not there if none was. */
  | { t: "snap"; at: number; cars: [number, Wire, GunView?, number?][]; z?: number[]; mine?: number; side?: number }
  | { t: "fix"; s: Wire }
  | { t: "pong"; at: number }
  | { t: "error"; msg: string };

/** All cars, and with every second message the zombies: where they are at one moment. */
export type Snap = Extract<ToClient, { t: "snap" }>;
/** The same as bytes, a third of the text: 24 for each car, 6 more for its gun and 1 for its health. Usually 6 for each zombie, 1 more if it has lost health and 3 more if it hangs on a car. The zombies must be in the order of their ids. */
export function packSnap({ at, cars, z, mine, side }: Snap): Uint8Array {
  const n = z?.length ?? 0, d = new DataView(new ArrayBuffer(14 + cars.length * 31 + (n / 7) * 11)), small = (v: number, k: number, most: number) => Math.max(-most, Math.min(most, Math.round(v * k)));
  let o = 9; d.setFloat64(0, at); d.setUint8(8, cars.length + (mine === undefined ? 0 : 64 + (side ? (side > 0 ? 16 : 32) : 0)) + (z ? 128 : 0)); if (mine !== undefined) d.setUint8(o++, mine);
  for (const [id, w, gun, health] of cars) {
    d.setUint16(o, id); o += 2; for (let i = 0; i < 10; i++, o += 2) d.setInt16(o, small(w[i], SCALE[i], 32767));
    d.setInt8(o, small(w[10], SCALE[10], 127)); d.setUint8(o + 1, Math.max(0, small(w[11], SCALE[11], 63)) + (gun ? 64 : 0) + (gun?.[3] ? 128 : 0)); o += 2;
    if (gun) { d.setInt16(o, gun[0]); d.setInt16(o + 2, gun[1]); d.setUint16(o + 4, gun[2]); o += 6; }
    if (mine !== undefined) d.setUint8(o++, health ?? 0);
  }
  if (z) {
    let west = 1e9, north = 1e9, last = 0; for (let i = 0; i < n; i += 7) { west = Math.min(west, z[i + 2]); north = Math.min(north, z[i + 3]); }
    d.setInt16(o, west); d.setInt16(o + 2, north); o += 4;
    for (let i = 0; i < n; i += 7) {
      const step = z[i] - last, look = z[i + 4], x = z[i + 2] - west, y = z[i + 3] - north; last = z[i]; // zombies come from at most 150 metres around one player, so 12 bits are enough for each of x and y
      if (step > 127) d.setUint8(o++, 128 + (step >> 8)); d.setUint8(o, step); d.setUint8(o + 1, z[i + 1]); d.setUint8(o + 2, Math.min(look, 128 + (look & 127)));
      d.setUint8(o + 3, x >> 4); d.setUint8(o + 4, ((x & 15) << 4) + (y >> 8)); d.setUint8(o + 5, y); o += 6;
      if (look > 127) d.setUint8(o++, look >> 7);
      if (z[i + 5]) { d.setUint16(o, z[i + 5]); d.setUint8(o + 2, z[i + 6]); o += 3; }
    }
  }
  return new Uint8Array(d.buffer, 0, o);
}
export function unpackSnap(b: ArrayBuffer): Snap {
  const d = new DataView(b), what = d.getUint8(8), cars: Snap["cars"] = [], at = d.getFloat64(0), hurt = !!(what & 64); let o = 9; const mine = hurt ? { mine: d.getUint8(o++), ...(what & 48 ? { side: what & 16 ? 1 : -1 } : {}) } : {};
  for (let i = 0; i < (what & 15); i++) {
    const id = d.getUint16(o), w: Wire = []; o += 2; for (let k = 0; k < 10; k++, o += 2) w.push(d.getInt16(o) / SCALE[k]);
    const rest = d.getUint8(o + 1); w.push(d.getInt8(o) / SCALE[10], (rest & 63) / SCALE[11]); o += 2;
    const c: Snap["cars"][number] = [id, w]; if (rest & 64) { c[2] = [d.getInt16(o), d.getInt16(o + 2), d.getUint16(o + 4), rest > 127 ? 1 : 0]; o += 6; }
    if (hurt) { c[2] ??= undefined; c[3] = d.getUint8(o++); } cars.push(c);
  }
  if (what < 128) return { t: "snap", at, cars, ...mine };
  const west = d.getInt16(o), north = d.getInt16(o + 2), z: number[] = []; let id = 0; o += 4;
  while (o < b.byteLength) {
    let step = d.getUint8(o++); if (step > 127) step = (step - 128) * 256 + d.getUint8(o++);
    const kind = d.getUint8(o), look = d.getUint8(o + 1), middle = d.getUint8(o + 3), x = west + d.getUint8(o + 2) * 16 + (middle >> 4), y = north + (middle & 15) * 256 + d.getUint8(o + 4); o += 5;
    const all = look > 127 ? (look & 127) + 128 * d.getUint8(o++) : look, held = (kind & 7) === 3; // 3: HOLD in zombies.ts
    z.push(id += step, kind, x, y, all, held ? d.getUint16(o) : 0, held ? d.getUint8(o + 2) : 0); if (held) o += 3;
  }
  return { t: "snap", at, cars, z, ...mine };
}

/** How exact each number of a Wire is: 100 = two digits after the point. */
const SCALE = [100, 100, 100, 10000, 10000, 10000, 10000, 100, 100, 100, 100, 10];
export const pack = (p: Vec3, q: Quat, v: Vec3, steer: number, slide: number): Wire => [...p, ...q, ...v, steer, slide].map((x, i) => Math.round(x * SCALE[i]) / SCALE[i]);
export const unpack = (s: Wire) => ({
  p: [s[0], s[1], s[2]] as Vec3, q: [s[3], s[4], s[5], s[6]] as Quat, v: [s[7], s[8], s[9]] as Vec3, steer: s[10], slide: s[11],
});
