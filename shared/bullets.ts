// What a bullet hits: the island or a zombie. Shared by the server, which decides, and the browser, which shows it at once.
import type { ZombieInfo } from "../zombies/list";
import { dot, sub, type Vec3 } from "./math";
import type { World } from "./world";

export type Part = "body" | "head" | "leg";
const KNEE = 0.82, NECK = 1.47, TOP = 1.86, WIDE = 0.36, HEAD = 0.25; // of a standing zombie of size 1, in metres. A little wider than it looks, so that a good shot counts.
const LYING: [number, Part][] = [[0.25, "leg"], [0.65, "leg"], [1.05, "body"], [1.4, "body"], [1.7, "head"]], FLAT = 0.33; // of one on the ground: five balls from its feet to its head, and how big they are
export const ON_CAR = 0.35; // how high the feet of a zombie are that hangs on a car

/** How far a bullet flies from o in direction d until a hill, a house, a trunk, a rock or a wreck stops it, but never more than far. */
export function stop(world: World, o: Vec3, d: Vec3, far: number): number {
  const at = (t: number): Vec3 => [o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t], under = (t: number) => { const p = at(t); return p[1] < world.ground(p[0], p[2]).h; }; let end = far;
  if (under(0)) return 0;
  for (let t = 0; t < end;) { // hills
    const n = Math.min(t + 1, end); if (under(n)) { let a = t, b = n; for (let i = 0; i < 6; i++) { const m = (a + b) / 2; if (under(m)) b = m; else a = m; } end = b; break; } t = n;
  }
  const flat = Math.hypot(d[0], d[2]);
  for (let s = 0; s <= end + 4; s += 4) { // solid things: the island lists them by squares, always with some metres to spare
    const p = at(s); for (const c of world.collidersNear(p[0], p[2])) {
      const x = o[0] - c.x, z = o[2] - c.z; let from: number, to: number; // where the bullet goes in and out, seen from above
      if (c.kind === "circle") {
        const mid = -(x * d[0] + z * d[2]) / (flat * flat || 1e-9), miss = Math.abs(x * d[2] - z * d[0]) / (flat || 1e-9); if (miss >= c.r) continue;
        const half = Math.sqrt(c.r * c.r - miss * miss) / flat; from = mid - half; to = mid + half;
      } else {
        const cs = Math.cos(c.yaw), sn = Math.sin(c.yaw); from = -1e9; to = 1e9;
        for (const [a, b, h] of [[x * cs - z * sn, d[0] * cs - d[2] * sn, c.hx], [x * sn + z * cs, d[0] * sn + d[2] * cs, c.hz]]) {
          if (Math.abs(b) < 1e-9) { if (Math.abs(a) > h) to = -1e9; continue; }
          const u = (-h - a) / b, v = (h - a) / b; from = Math.max(from, Math.min(u, v)); to = Math.min(to, Math.max(u, v));
        }
      }
      from = Math.max(0, from); if (to <= from || from >= end) continue;
      const y = o[1] + d[1] * from; if (y < c.top) end = from; else if (o[1] + d[1] * to < c.top) end = Math.min(end, (c.top - o[1]) / d[1]); // into its side, or down onto its top
    }
  }
  return end;
}

/** A zombie as a bullet needs it. h: how high its feet are. */
export interface Target { kind: ZombieInfo; x: number; z: number; h: number; yaw: number; down: boolean }
/** Where a bullet from o in direction d meets a zombie: after how many metres, and which part. Nothing if it misses. */
export function meets(world: World, o: Vec3, d: Vec3, { kind, x, z, h, yaw, down }: Target): { t: number; part: Part } | null {
  const s = kind.scale, px = x - o[0], pz = z - o[2], flat = Math.hypot(d[0], d[2]), mid = (px * d[0] + pz * d[2]) / (flat * flat || 1e-9);
  if (!down) {
    const miss = Math.abs(px * d[2] - pz * d[0]) / (flat || 1e-9), half = Math.sqrt(Math.max(0, (WIDE * s) ** 2 - miss * miss)) / (flat || 1e-9); if (miss >= WIDE * s || mid + half < 0) return null;
    const y = (t: number) => (o[1] + d[1] * t - h) / s, m = y(mid), a = y(Math.max(0, mid - half)), b = y(mid + half);
    if (m >= NECK && m < TOP && miss < HEAD * s) return { t: Math.max(0, mid - half), part: "head" };
    if (Math.max(a, b) < 0 || Math.min(a, b) >= NECK) return null;
    return { t: Math.max(0, mid - half), part: Math.min(NECK, Math.max(0, m)) < KNEE ? "leg" : "body" };
  }
  if (Math.abs(px * d[2] - pz * d[0]) > 2.1 * s * flat) return null;
  let best: { t: number; part: Part } | null = null, close = FLAT * s;
  for (const [along, part] of LYING) {
    const cx = x - Math.sin(yaw) * along * s, cz = z - Math.cos(yaw) * along * s, c = sub([cx, world.ground(cx, cz).h + 0.2 * s, cz], o), t = dot(c, d); if (t < 0) continue;
    const miss = Math.sqrt(Math.max(0, dot(c, c) - t * t)); if (miss < close) { close = miss; best = { t: Math.max(0, t - Math.sqrt((FLAT * s) ** 2 - miss * miss)), part }; }
  }
  return best;
}
/** The place after t metres. */
export const along = (o: Vec3, d: Vec3, t: number): Vec3 => [o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t];
