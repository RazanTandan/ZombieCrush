// What a hit does to the body of a zombie: it jerks where the bullet went in, and when it dies it falls the way the bullet flew. Only the picture: the server decides about hits and damage.
import type { Part } from "../shared/bullets";
import { add, clamp, cross, dot, fromYaw, mul, rotate, spin, type Quat, type Vec3 } from "../shared/math";
import type { World } from "../shared/world";
import type { ZombieInfo } from "../zombies/list";

/** How hard the parts of a body are thrown right now. back: against the way it looks, aside: to its left, twist: around itself (above 0: to its left). head: how much of that its head feels. legs: how far the left and the right knee give way. */
export interface Jolt { back: number; aside: number; twist: number; head: number; legs: [number, number] }
export const calm = (): Jolt => ({ back: 0, aside: 0, twist: 0, head: 0, legs: [0, 0] });
const MOST = 1.15;
/** A bullet hits. yaw: which way the zombie looks. at: where it went in, seen from the middle of the zombie, in metres. d: which way it flew. */
export function push(j: Jolt, part: Part, yaw: number, at: Vec3, d: Vec3, kind: ZombieInfo) {
  const sin = Math.sin(yaw), cos = Math.cos(yaw), k = (part === "leg" ? 0.3 : 0.75) * (kind.big ? 0.3 : 1), more = (a: number, b: number) => clamp(a + b * k, -MOST, MOST);
  j.back = more(j.back, -(d[0] * sin + d[2] * cos)); j.aside = more(j.aside, d[0] * cos - d[2] * sin);
  j.twist = more(j.twist, clamp((at[2] * d[0] - at[0] * d[2]) / (0.2 * kind.scale), -1, 1)); // hit on one side, it turns that way
  if (part === "head") j.head = Math.min(MOST, j.head + (kind.big ? 0.4 : 1)); if (part === "leg") { const left = at[0] * cos - at[2] * sin > 0 ? 0 : 1; j.legs[left] = Math.min(MOST, j.legs[left] + 0.8 * (kind.big ? 0.4 : 1)); }
}
/** It lost health, but nobody here has seen a bullet: somewhere in the body. */
export function shove(j: Jolt, id: number, kind: ZombieInfo) { const k = kind.big ? 0.35 : 1; j.back = 0.8 * k; j.twist = (id & 1 ? 0.7 : -0.7) * k; }
/** The zombie finds its balance again. Returns how much is left, 0 to 1. */
export function settle(j: Jolt, dt: number) {
  const left = force(j); if (left < 0.005) { if (left) Object.assign(j, calm()); return 0; } // most zombies are calm, so this has to be quick
  const k = Math.exp(-6.5 * dt), slow = Math.exp(-4 * dt); j.back *= k; j.aside *= k; j.twist *= k; j.head *= k; j.legs[0] *= slow; j.legs[1] *= slow; return left;
}
/** How much of it is left, 0 to 1. */
export const force = (j: Jolt) => Math.min(1, Math.max(Math.sqrt(j.back * j.back + j.aside * j.aside), Math.abs(j.twist), j.head, j.legs[0], j.legs[1]));

/** A dead body: a stiff rod that tumbles. p is its middle, w how fast it turns. shot: it fell to a bullet, so nothing threw it into the air. */
export interface Doll { p: Vec3; v: Vec3; q: Quat; w: Vec3; age: number; rest: number; kind: ZombieInfo; id: number; fell: boolean; shot: boolean }
const some = (by: number) => (Math.random() - 0.5) * by;
/** A car has crushed it: v is the speed of the car. The car takes the legs away, so the head swings back over it. feet: where it stood. */
export function crushed(id: number, kind: ZombieInfo, feet: Vec3, yaw: number, v: Vec3): Doll {
  const k = kind.big ? 0.55 : 1, size = kind.scale, fast = Math.hypot(v[0], v[2]), dx = fast ? v[0] / fast : 0, dz = fast ? v[2] / fast : 1, turn = Math.min(13, 3 + fast * 0.45) * (kind.big ? 0.4 : 1);
  return { p: add(feet, [0, 0.98 * size, 0]), v: [v[0] * 0.8 * k + some(2.5), (2.2 + Math.random() * 2.2) * k + fast * 0.13, v[2] * 0.8 * k + some(2.5)], q: fromYaw(yaw), w: [-dz * turn + some(5), some(6), dx * turn + some(5)], age: 0, rest: 0, kind, id, fell: false, shot: false };
}
/** A bullet has killed it: d is the way the bullet flew. Hit high up it goes over with the bullet, hit in the leg the leg is pulled away from under it. */
export function dropped(id: number, kind: ZombieInfo, feet: Vec3, yaw: number, d: Vec3, part: Part): Doll {
  const flat = Math.hypot(d[0], d[2]) || 1, x = d[0] / flat, z = d[2] / flat, size = kind.scale, turn = (part === "head" ? 3.4 : part === "leg" ? -2.2 : 2.5) / Math.sqrt(size), go = part === "leg" ? 0.5 : 1.1;
  return { p: add(feet, [0, 0.98 * size, 0]), v: [x * go, 0.4, z * go], q: fromYaw(yaw), w: [z * turn + some(0.5), some(1.6), -x * turn + some(0.5)], age: 0, rest: 0, kind, id, fell: false, shot: true };
}
/** Moves it on: weight at both ends is enough for a body that hits the ground, rolls and stays down. landed: an end touches the ground hard, or for the first time. */
export function tumble(b: Doll, dt: number, world: World, landed: (at: Vec3, ground: number, hard: boolean, first: boolean) => void) {
  const s = b.kind.scale, thick = 0.16 * s, inertia = 0.3 * s * s; let touching = false; b.v[1] -= 19 * dt; b.p = add(b.p, mul(b.v, dt));
  b.q = spin(b.q, b.w, dt);
  for (const e of [0.74, -0.8]) {
    const r = rotate(b.q, [0, e * s, 0]), at = add(b.p, r), g = world.ground(at[0], at[2]), deep = g.h + thick - at[1]; if (deep <= 0) continue; touching = true;
    const n = g.n, u = add(b.v, cross(b.w, r)), vn = dot(u, n); b.p = add(b.p, [0, deep * 0.6, 0]); if (vn >= 0) continue;
    const push = (dir: Vec3, size: number) => { b.v = add(b.v, mul(dir, size)); b.w = add(b.w, mul(cross(r, dir), size / inertia)); }, ease = (dir: Vec3) => { const t = cross(r, dir); return 1 + dot(t, t) / inertia; };
    const J = (-(vn < -3 ? 1.22 : 1) * vn) / ease(n), slip = add(u, mul(n, -vn)), sl = Math.hypot(...slip); push(n, J); if (sl > 0.01) { const t = mul(slip, -1 / sl); push(t, Math.min(0.55 * J, sl / ease(t))); }
    const first = !b.fell && b.age > 0.12 && (!b.shot || e > 0), hard = vn < (b.shot ? -2.2 : -3.5); if (first) b.fell = true; if (first || hard) landed(at, g.h, hard, first); // somebody who was shot stands on their feet at first
  }
  b.w = mul(b.w, 1 - (touching ? (b.shot && !b.fell ? 0.2 : 4.5) : 0.3) * dt); if (touching) b.v = mul(b.v, 1 - 1.6 * dt);
  b.rest = clamp(b.rest + (touching && (!b.shot || b.fell) && Math.hypot(...b.v) < 2.2 ? 2.5 : -1) * dt, 0, 1);
}
