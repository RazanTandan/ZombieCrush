// The zombies of Medium and High: one body with 14 joints for all types, drawn many times, each copy in its own pose. The poses are
// worked out here from what crowd.ts knows about each zombie. The rules and hits don't depend on anything in this file.
// What only one type needs (clothes, build) is in the model.ts of its folder in zombies/.
import { inView } from "./cull";
import { add, clamp, mul, norm, rng, type Quat, type Vec3 } from "../../shared/math";
import { CHASE, DOWN, HOLD, LIFT } from "../../shared/zombies";
import type { ZombieInfo } from "../../zombies/list";
import type { Mat4 } from "./gl";
import type { Prog } from "./light";
import { ZOMBIE_MODELS } from "./models";
import { SCENE, SHADE } from "./shade";
import { Shape, type Fine } from "./shape";
import { SURF_GLSL } from "./surfaces";
import type { Jolt } from "../hits";
import { PULL, SMASH, type Blow } from "../pound";

/** What every model.ts in zombies/ must contain. All types share the body in this file. Colours go from 0 to 1: red, green, blue. */
export interface ZombieModel {
  /** Colours for the shirt: each zombie gets one of them. plainShirts: the same for Low. */
  shirts: Vec3[]; plainShirts: Vec3[];
  /** Height and width compared with scale in info.ts: the least, and how much more at most. So no two look the same. */
  tall: [number, number]; broad: [number, number];
  /** Parts that are bigger or smaller than on the others: width, height, depth. */
  grow?: { chest?: Vec3; head?: Vec3; arms?: Vec3; thighs?: Vec3 };
  /** It runs with swinging arms when it is fast. The others limp. */
  runs?: boolean;
}

/** One zombie on this screen. fall: 1 = lying down. age: seconds since it was crushed, or -1. q: how a crushed body lies in the air, p is then its middle. slope: which way is up from the ground, for those who lie on it. In modes with health: hurt is how much of its health is gone (0 to 1), jolt how it is thrown about after a hit, shot that a bullet killed it, limp means it was hit in the leg. In modes in which cars have health: blow is how it goes for a car right now, see pound.ts. */
export interface Actor { id: number; kind: ZombieInfo; st: number; p: Vec3; yaw: number; speed: number; fall: number; age: number; rest: number; q: Quat | null; slope?: Vec3; hurt: number; jolt: Jolt | null; shot?: boolean; limp: boolean; angry: boolean; blow?: Blow | null }
/** A dark patch on the ground where a zombie was crushed. */
export interface Stain { x: number; z: number; size: number; age: number }
export interface Horde { actors: Actor[]; stains: Stain[] }

const SKIN = 0, SHIRT = 1, PANTS = 2, SHOE = 3, HAIR = 4, EYE = 5, TEETH = 6;
const HIPS = 0, BELLY = 1, CHEST = 2, HEAD = 3, ARM = [4, 6], FORE = [5, 7], THIGH = [8, 11], SHIN = [9, 12], FOOT = [10, 13], BONES = 14;
const PARENT = [-1, 0, 1, 2, 2, 4, 2, 6, 0, 8, 9, 0, 11, 12];
const JOINT: Vec3[] = [[0, 0.95, 0], [0, 1.04, 0], [0, 1.2, -0.01], [0, 1.5, 0], [0.19, 1.42, 0], [0.225, 1.15, 0], [-0.19, 1.42, 0], [-0.225, 1.15, 0], [0.095, 0.92, 0], [0.105, 0.5, 0.005], [0.105, 0.09, -0.01], [-0.095, 0.92, 0], [-0.105, 0.5, 0.005], [-0.105, 0.09, -0.01]];

// ---------- the body ----------
type Ring = [y: number, x: number, z: number, rx: number, rz: number];
/** Which joints a height belongs to: [height, joint], from low to high. In between, a point follows both. */
const follow = (stops: [number, number][], rag: (p: Vec3) => number = () => 0) => (p: Vec3): [number, number, number] => {
  let i = 0; while (i + 1 < stops.length && p[1] > stops[i + 1][0]) i++;
  if (p[1] <= stops[0][0] || i + 1 >= stops.length) { const b = stops[p[1] <= stops[0][0] ? 0 : i][1]; return [b + 32 * b, 0, rag(p)]; }
  const t = (p[1] - stops[i][0]) / (stops[i + 1][0] - stops[i][0]); return [stops[i][1] + 32 * stops[i + 1][1], t * t * (3 - 2 * t), rag(p)];
};
/** fine: 1 for zombies nearby, 0 for a simple version of the same shape further away. */
export function body(m: Shape, fine: number) {
  const n = fine ? 12 : 6, r = rng(5), use = (mat: number, tint: Vec3 = [1, 1, 1]) => { m.mat = mat; m.tint = tint; };
  const rings = (list: Ring[], shape?: (p: Vec3, a: number) => Vec3, sides = n) => { // rings on top of each other, joined to a skin
    const pick = fine ? list : list.filter((_, i) => i % 2 === 0 || i === list.length - 1);
    const mid = (p: Vec3): Vec3 => { let a = pick[0]; for (const q of pick) if (Math.abs(q[0] - p[1]) < Math.abs(a[0] - p[1])) a = q; return [a[1], p[1], a[2]]; };
    m.skin(pick.map(([y, x, z, rx, rz]) => Array.from({ length: sides + 1 }, (_, i) => { const a = (i / sides) * Math.PI * 2, p: Vec3 = [x + Math.sin(a) * rx, y, z + Math.cos(a) * rz]; return shape ? shape(p, a) : p; })), mid, 0.2);
  };
  // torso: thin, with a sunken belly; the shirt hangs loose and is torn at the bottom
  m.bind = follow([[0.97, HIPS], [1.07, BELLY], [1.13, BELLY], [1.26, CHEST]], (p) => clamp((0.99 - p[1]) / 0.13, 0, 1)); use(SHIRT);
  rings([[0.84, 0, 0, 0.19, 0.145], [0.9, 0, 0, 0.182, 0.137], [0.97, 0, 0, 0.17, 0.126], [1.05, 0, -0.005, 0.158, 0.115], [1.14, 0, 0, 0.166, 0.118], [1.23, 0, 0.005, 0.182, 0.13], [1.32, 0, 0.003, 0.196, 0.133], [1.39, 0, -0.008, 0.2, 0.12], [1.435, 0, -0.014, 0.178, 0.098], [1.465, 0, -0.016, 0.125, 0.08], [1.485, 0, -0.01, 0.075, 0.066]]);
  m.bind = follow([[0, HIPS]]); use(PANTS); rings([[0.8, 0, 0, 0.06, 0.07], [0.83, 0, 0, 0.13, 0.11], [0.9, 0, 0, 0.16, 0.122], [0.97, 0, 0, 0.157, 0.115], [1.03, 0, 0, 0.14, 0.1]]);
  // neck and head
  m.bind = follow([[1.46, CHEST], [1.54, HEAD]]); use(SKIN, [0.88, 0.88, 0.88]); rings([[1.42, 0, -0.012, 0.062, 0.058], [1.5, 0, 0.0, 0.05, 0.052], [1.55, 0, 0.012, 0.047, 0.05], [1.6, 0, 0.02, 0.05, 0.055]], undefined, fine ? 10 : 5);
  m.bind = follow([[0, HEAD]]); const C: Vec3 = [0, 1.685, 0.035], dent = (p: Vec3, x: number, y: number, w: number, h: number) => Math.exp(-(((Math.abs(p[0]) - x) / w) ** 2) - ((p[1] - y) / h) ** 2), rows = fine ? 24 : 6, cols = fine ? 34 : 8;
  const face = (i: number, j: number, grow = 0): Vec3 => {
    const a = (j / cols) * Math.PI * 2, b = (i / rows) * Math.PI, dir: Vec3 = [Math.sin(a) * Math.sin(b), -Math.cos(b), Math.cos(a) * Math.sin(b)], low = clamp(-dir[1] * 1.2, 0, 1), p: Vec3 = [dir[0] * (0.082 - low * 0.026), dir[1] * (0.12 + low * 0.012) - 0.003, dir[2] * (dir[2] > 0 ? 0.093 : 0.108) + low * 0.012 * Math.max(0, dir[2])];
    let d = 0; if (dir[2] > 0.1) { const f = clamp(dir[2] * 1.8, 0, 1); d = f * (-0.024 * dent(p, 0.034, 0.014, 0.021, 0.018) - 0.026 * dent(p, 0, -0.068, 0.027, 0.021) - 0.013 * dent(p, 0.052, -0.042, 0.02, 0.026) + 0.012 * dent(p, 0.032, 0.043, 0.026, 0.012) + 0.017 * dent(p, 0, -0.01, 0.01, 0.022)); }
    const s = Math.hypot(...p) || 1; return [C[0] + p[0] + (p[0] / s) * (d + grow), C[1] + p[1] + (p[1] / s) * (d + grow), C[2] + p[2] + (p[2] / s) * (d + grow) + (d + grow) * 0.3];
  };
  const grid = Array.from({ length: rows + 1 }, (_, i) => Array.from({ length: cols + 1 }, (_, j) => face(i, j))); use(SKIN);
  m.skin(grid, C, 0.2);
  for (const s of [-1, 1]) { // small pale eyes deep in their sockets, that catch the light
    use(EYE); const e: Vec3 = [s * 0.034, 1.697, 0.0985]; m.skin(Array.from({ length: fine ? 6 : 4 }, (_, i) => Array.from({ length: fine ? 9 : 5 }, (_, j) => { const b = (i / (fine ? 5 : 3)) * Math.PI, a = (j / (fine ? 8 : 4)) * Math.PI * 2; return add(e, mul([Math.sin(a) * Math.sin(b), -Math.cos(b), Math.cos(a) * Math.sin(b)], fine ? 0.0125 : 0.015)); })), e, 0);
    if (fine) { use(SKIN, [0.8, 0.8, 0.8]); m.box(s * 0.082, 1.685, 0.02, 0.008, 0.028, 0.017, 0.006); }
  }
  if (fine) { use(TEETH); for (let i = 0; i < 6; i++) if (i !== 1) m.box((i - 2.5) * 0.0082, 1.634 - r() * 0.002, 0.1 - Math.abs(i - 2.5) * 0.0022, 0.0033, 0.004 + r() * 0.0025, 0.003, 0.001); for (let i = 0; i < 5; i++) if (i !== 3) m.box((i - 2) * 0.0082, 1.6 + r() * 0.002, 0.095 - Math.abs(i - 2) * 0.0022, 0.0033, 0.0035 + r() * 0.0025, 0.003, 0.001); }
  m.bind = (p) => [HEAD + 32 * HEAD, 0, clamp(0.38 + (1.75 - p[1]) * 2.4 + Math.max(0, p[2] - 0.04) * 5, 0, 1)]; use(HAIR); // thin hair, more gone towards the neck and the face
  m.skin(Array.from({ length: Math.ceil(rows * 0.66) }, (_, i) => Array.from({ length: cols + 1 }, (_, j) => face(rows - i, j, 0.007))), C, 0.2);
  for (const k of [0, 1]) {
    const s = k ? -1 : 1, X = (x: number) => x * s;
    // arms: bony, with claws; short torn sleeves
    m.bind = follow([[1.1, FORE[k]], [1.2, ARM[k]]]); use(SKIN, [0.95, 0.95, 0.95]);
    rings([[0.845, X(0.238), 0.012, 0.024, 0.018], [0.9, X(0.236), 0.008, 0.022, 0.024], [1.0, X(0.232), 0.004, 0.032, 0.034], [1.08, X(0.228), 0, 0.036, 0.038], [1.14, X(0.226), -0.004, 0.033, 0.037], [1.18, X(0.222), 0, 0.033, 0.036], [1.28, X(0.21), 0, 0.041, 0.044], [1.38, X(0.195), 0, 0.045, 0.047]], undefined, fine ? 8 : 5);
    m.bind = follow([[1.1, FORE[k]], [1.2, ARM[k]]], (p) => clamp((1.27 - p[1]) / 0.12, 0, 1)); use(SHIRT, [0.94, 0.94, 0.94]);
    rings([[k ? 1.12 : 1.16, X(0.226), 0, 0.066, 0.068], [1.21, X(0.22), 0, 0.062, 0.066], [1.28, X(0.208), 0, 0.06, 0.066], [1.35, X(0.196), -0.002, 0.063, 0.07], [1.41, X(0.182), -0.006, 0.062, 0.07], [1.45, X(0.165), -0.01, 0.048, 0.058], [1.475, X(0.145), -0.012, 0.016, 0.022]], undefined, fine ? 10 : 6);
    m.bind = follow([[0, FORE[k]]]); use(SKIN, [0.8, 0.8, 0.8]);
    if (fine) {
      m.box(X(0.24), 0.805, 0.012, 0.017, 0.045, 0.036, 0.012);
      for (let f = 0; f < 4; f++) { const z = -0.018 + f * 0.02, l = [0.8, 0.95, 1, 0.85][f]; use(SKIN, [0.72, 0.72, 0.7]); m.tube([[X(0.24), 0.77, z], [X(0.236), 0.77 - 0.04 * l, z * 1.25], [X(0.218), 0.77 - 0.075 * l, z * 1.35], [X(0.2), 0.77 - 0.094 * l, z * 1.4]], [0.0095, 0.009, 0.0075, 0.002], 5); }
      m.tube([[X(0.232), 0.83, 0.045], [X(0.222), 0.795, 0.068], [X(0.208), 0.765, 0.072]], [0.011, 0.009, 0.003], 5);
    } else m.box(X(0.236), 0.765, 0.012, 0.02, 0.085, 0.036, 0.01);
    // legs: torn trousers, one longer than the other; one shoe is missing
    m.bind = follow([[0.09, FOOT[k]], [0.13, SHIN[k]], [0.45, SHIN[k]], [0.56, THIGH[k]]]); use(SKIN, [0.85, 0.85, 0.85]);
    rings([[0.05, X(0.105), -0.012, 0.03, 0.036], [0.12, X(0.105), -0.01, 0.028, 0.033], [0.22, X(0.105), -0.012, 0.038, 0.043], [0.34, X(0.105), -0.014, 0.05, 0.056], [0.44, X(0.105), 0, 0.047, 0.052], [0.52, X(0.104), 0.006, 0.05, 0.055]], undefined, fine ? 8 : 5);
    const hem = k ? 0.17 : 0.3; m.bind = follow([[0.45, SHIN[k]], [0.56, THIGH[k]]], (p) => clamp((hem + 0.14 - p[1]) / 0.13, 0, 1)); use(PANTS);
    rings([[hem, X(0.108), -0.008, 0.074, 0.08], [hem + 0.06, X(0.107), -0.008, 0.07, 0.076], [0.4, X(0.106), -0.002, 0.066, 0.072], [0.48, X(0.105), 0.006, 0.066, 0.073], [0.56, X(0.103), 0.004, 0.07, 0.077], [0.7, X(0.099), 0, 0.079, 0.088], [0.82, X(0.094), 0, 0.083, 0.098], [0.91, X(0.088), -0.002, 0.074, 0.096], [0.96, X(0.08), 0, 0.03, 0.05]], undefined, fine ? 10 : 6);
    m.bind = follow([[0, FOOT[k]]]);
    if (k) { use(SKIN, [0.68, 0.66, 0.62]); m.skin([[-0.063, 0.002, 0.03], [-0.062, 0.028, 0.03], [-0.03, 0.036, 0.06], [0.04, 0.04, 0.052], [0.1, 0.046, 0.034], [0.14, 0.043, 0.024], [0.158, 0.02, 0.012], [0.159, 0.002, 0.012]].map(([z, w, h]) => Array.from({ length: 9 }, (_, i) => { const a = (i / 8) * Math.PI * 2; return [X(0.107) + Math.sin(a) * w, 0.004 + h * (1 + Math.cos(a)), z] as Vec3; })), (p) => [X(0.107), 0.03, p[2]], 0.2); }
    else { use(SHOE); m.skin([[-0.076, 0.002, 0.03], [-0.075, 0.03, 0.03], [-0.06, 0.042, 0.055], [-0.01, 0.045, 0.068], [0.05, 0.047, 0.052], [0.12, 0.053, 0.038], [0.165, 0.045, 0.032], [0.185, 0.02, 0.02], [0.186, 0.002, 0.02]].map(([z, w, h]) => Array.from({ length: 11 }, (_, i) => { const a = (i / 10) * Math.PI * 2; return [X(0.107) + Math.sin(a) * w, Math.max(0, h * (1 + Math.cos(a))), z] as Vec3; })), (p) => [X(0.107), 0.03, p[2]], 0.3); }
  }
  m.bind = null;
}

// ---------- movement ----------
type M34 = Float64Array; // three rows of four numbers
const multiply = (a: M34, b: M34, o: M34) => { for (let r = 0; r < 12; r += 4) for (let c = 0; c < 4; c++) o[r + c] = a[r] * b[c] + a[r + 1] * b[4 + c] + a[r + 2] * b[8 + c] + (c === 3 ? a[r + 3] : 0); return o; };
/** Turn about the x, y and z axes (x outermost) around a joint. grow: makes a part bigger. */
function turn(j: Vec3, x: number, y: number, z: number, o: M34, grow?: Vec3) {
  const a = Math.cos(x), b = Math.sin(x), c = Math.cos(y), d = Math.sin(y), e = Math.cos(z), f = Math.sin(z);
  o[0] = c * e; o[1] = -c * f; o[2] = d; o[4] = b * d * e + a * f; o[5] = a * e - b * d * f; o[6] = -b * c; o[8] = b * f - a * d * e; o[9] = b * e + a * d * f; o[10] = a * c;
  if (grow) for (let r = 0; r < 12; r += 4) for (let k = 0; k < 3; k++) o[r + k] *= grow[k];
  for (let r = 0; r < 3; r++) o[r * 4 + 3] = j[r] - o[r * 4] * j[0] - o[r * 4 + 1] * j[1] - o[r * 4 + 2] * j[2]; return o;
}
/** What this file remembers about a zombie: its build, how far it is in its step, and its joints a moment ago. */
interface Memory { t: number[]; phase: number; a: Float64Array; old: Vec3; v: Vec3; seen: number; first: boolean }
const TROUSERS: Vec3[] = [[0.18, 0.20, 0.26], [0.24, 0.30, 0.40], [0.31, 0.32, 0.35], [0.22, 0.26, 0.23], [0.14, 0.14, 0.17]];

/** A hit throws the body about: away from the bullet, around itself, the head on its own, and a leg that was hit gives way. */
function thrown(A: Float64Array, { back, aside, twist, head, legs }: Jolt, much: number) {
  const turn = (b: number, x: number, y: number, z: number) => { A[b * 3] += x * much; A[b * 3 + 1] += y * much; A[b * 3 + 2] += z * much; }, fly = Math.hypot(back, aside);
  turn(BELLY, -0.32 * back, 0.25 * twist, -0.22 * aside); turn(CHEST, -0.5 * back, 0.6 * twist, -0.35 * aside); turn(HEAD, 0.35 * back * (1 - head) - 1.0 * back * head, -0.3 * twist, (0.2 - 0.9 * head) * aside); // the head stays behind, but a hit in the head throws it back
  for (const k of [0, 1]) { const o = k ? -1 : 1, leg = legs[k]; turn(ARM[k], 0.45 * fly - 0.5 * o * twist, 0, o * 0.65 * fly); turn(FORE[k], -0.35 * fly, 0, 0); turn(THIGH[k], -0.22 * fly - 0.75 * leg, 0, 0); turn(SHIN[k], 0.4 * fly + 1.5 * leg, 0, 0); turn(BELLY, 0.3 * leg, 0, o * -0.3 * leg); }
}
/** Arms and back of somebody who pounds on a car, pulls at it or smashes a window. */
function strike(A: Float64Array, { style, up, hit, arm }: Blow, r: number, T: number) {
  const set = (b: number, x: number, y = 0, z = 0) => { A[b * 3] = x; A[b * 3 + 1] = y; A[b * 3 + 2] = z; }, sin = Math.sin;
  if (style === PULL) { // both hands on the edge of something: leans in, then tears at it with its whole weight
    set(BELLY, 0.26 * up - 0.5 * hit, 0.2 * sin(T * 3) * up); set(CHEST, 0.2 * up - 0.3 * hit, 0.12 * sin(T * 5)); set(HEAD, -0.3 - 0.35 * hit, 0.45 * sin(T * 4.3), 0.25 * sin(T * 3.1)); for (const k of [0, 1]) { const o = k ? -1 : 1; set(ARM[k], -1.4 - 0.2 * r + 0.25 * hit, -o * 0.1, o * 0.08); set(FORE[k], -0.25 - 0.65 * up); } return;
  }
  const both = style === SMASH, o = arm ? -1 : 1; // over the head with both arms, or one fist after the other
  set(BELLY, (both ? -0.28 : -0.1) * up + 0.42 * hit, both ? 0 : -0.3 * o * up + 0.25 * o * hit); set(CHEST, (both ? -0.2 : 0) * up + 0.22 * hit, both ? 0 : -0.35 * o * up + 0.25 * o * hit); set(HEAD, -0.3 + (both ? 0.35 : 0.15) * hit, 0.3 * sin(T * 2.3), 0.25 * sin(T * 1.7));
  for (const k of [0, 1]) { const s = k ? -1 : 1, works = both || k === arm; if (works) { set(ARM[k], -1.25 - (both ? 1.6 : 1.35) * up - 0.25 * hit, -s * 0.15 * hit, s * 0.16); set(FORE[k], -0.4 - (both ? 0.75 : 1.1) * up); } else { set(ARM[k], -1.4 + 0.1 * sin(T * 2), -s * 0.1, s * 0.1); set(FORE[k], -0.3); } }
}
/** Fills in the angle of every joint (x, y, z per joint). Forward is a positive x for the back and head, a negative x for arms and thighs. */
function act(a: Actor, s: Memory, time: number) {
  const A = new Float64Array(BONES * 3), [r0, r1, r2, r3, r4, r5] = s.t, { big } = a.kind, sin = Math.sin, set = (b: number, x: number, y = 0, z = 0) => { A[b * 3] = x; A[b * 3 + 1] = y; A[b * 3 + 2] = z; }, T = time + a.id * 1.7;
  if (a.age >= 0) { // crushed: arms and legs fly about, then lie still in odd directions
    const w = (1 - a.rest) * (a.shot ? 0.3 : 1), q = a.age * (a.shot ? 4 : big ? 6 : 11) + a.id; // somebody who was shot goes limp instead of flying
    set(BELLY, w * (0.25 + 0.5 * sin(q)), 0.3 * (r2 - 0.5), 0.5 * (r1 - 0.5) + 0.35 * w * sin(q * 0.7)); set(CHEST, w * (0.2 + 0.4 * sin(q + 1)), 0.4 * w * sin(q * 0.8), 0.5 * (r3 - 0.5)); set(HEAD, 0.6 * w * sin(q * 1.3), 0.9 * (r4 - 0.5), 0.8 * (r5 - 0.5));
    for (const k of [0, 1]) { const o = k ? -1 : 1, e = q + k * 2.4; const lie = 1 - w; set(ARM[k], w * (-0.9 + 1.3 * sin(e)) - 0.12 * lie, 0, o * (0.7 + 1.7 * (k ? r3 : r4) + 0.6 * w * sin(e * 1.2))); set(FORE[k], -0.7 * w - 0.6 * w * sin(e * 1.4) - 0.15 * lie, 0, o * lie * 1.3 * (r0 - 0.3)); set(THIGH[k], w * (-0.3 + 1.0 * sin(e + 1)), lie * o * 0.7, o * (0.2 + 0.45 * (k ? r5 : r2))); set(SHIN[k], w * (0.7 + 0.6 * sin(e * 1.1)) + lie * 0.12, 0, -o * lie * 0.9 * (k ? r1 : r4)); set(FOOT[k], 0.5); }
    return A;
  }
  if (a.st === HOLD) { // hangs on to the car, pounds on it and drags its legs along
    const c = Math.cos(a.yaw), n = sin(a.yaw), along = clamp((s.v[0] * n + s.v[2] * c) * 0.07, -0.9, 0.9), aside = clamp((s.v[0] * c - s.v[2] * n) * 0.07, -0.9, 0.9), q = T * (big ? 4.5 : 7.5);
    set(HIPS, 0.1, 0.12 * sin(q), 0); set(BELLY, 0.12 + 0.12 * sin(q), 0.18 * sin(q), 0.1 * sin(q * 0.5)); set(CHEST, 0.12, 0.2 * sin(q)); set(HEAD, -0.35 + 0.25 * sin(q * 1.1), 0.4 * sin(q * 1.4), 0.3 * sin(q * 0.6));
    for (const k of [0, 1]) { const o = k ? -1 : 1, hit = Math.pow(Math.max(0, sin(q + k * Math.PI)), 3), kick = sin(q * 1.2 + k * Math.PI); set(ARM[k], -1.75 - 0.75 * hit, -o * 0.12, o * 0.12); set(FORE[k], -0.35 - 0.8 * hit); set(THIGH[k], -0.25 + along + 0.35 * kick, 0, -aside + o * 0.06); set(SHIN[k], 0.55 + 0.4 * kick + Math.abs(along) * 0.3); set(FOOT[k], 0.45); }
    if (a.blow) strike(A, a.blow, r3, T); if (a.jolt) thrown(A, a.jolt, 0.6); return A;
  }
  const weak = a.angry ? 0 : Math.max(a.limp ? 1 : 0, clamp((a.hurt - 0.35) * 2.2, 0, 1)); // hurt badly: drags one leg and bends over
  const v = a.speed / a.kind.scale, go = clamp(a.speed / 0.7, 0, 1), run = ZOMBIE_MODELS[a.kind.id].runs || a.angry ? clamp((a.speed - 2.6) / 2.4, 0, 1) * (1 - 0.6 * weak) : 0, hunt = a.st === CHASE ? 1 : 0;
  const swing = Math.asin(Math.min(0.78, (0.42 + 0.17 * v) / 1.72)) * go, ph = s.phase, lame = r0 < 0.5 ? 0 : 1, limp = Math.max((1 - run) * (big ? 0.1 : 0.2 + 0.6 * r1), 1.1 * weak), beat = Math.cos(ph);
  set(HIPS, 0.05 + 0.12 * run, -0.12 * beat * go, 0.07 * sin(ph) * go + 0.05 * limp * go * sin(ph)); // hips and shoulders turn against each other
  set(BELLY, 0.06 + 0.16 * r2 + 0.2 * run, 0.1 * beat * go, -0.05 * sin(ph) * go + (r4 - 0.5) * 0.18); set(CHEST, 0.10 + 0.24 * r3 + 0.14 * run + 0.03 * sin(T * 1.7), 0.18 * beat * go, (r4 - 0.5) * 0.14 - 0.05 * sin(ph) * go);
  set(HEAD, -0.12 - 0.5 * (0.16 * r2 + 0.24 * r3 + 0.34 * run) - 0.1 * hunt + 0.09 * sin(T * 0.9), 0.22 * sin(T * 0.55) * (1 - hunt) + 0.08 * sin(T * 2.3), (r5 - 0.5) * 0.75 * (1 - 0.6 * run) + 0.1 * sin(T * 1.25 + ph * 0.5));
  for (const k of [0, 1]) {
    const o = k ? -1 : 1, f = ph + k * Math.PI, bad = k === lame ? limp : 0, lift = Math.max(0, sin(f)), th = -0.07 - 0.22 * run + swing * Math.cos(f) * (1 - 0.35 * bad), kn = 0.13 + 0.1 * r2 + go * Math.pow(lift, 1.25) * (0.7 + 1.0 * run + 0.06 * v) * (1 - 0.85 * bad);
    set(THIGH[k], th, 0, o * (0.03 + 0.05 * r3 + 0.16 * bad * lift * go)); set(SHIN[k], kn); set(FOOT[k], -(th + kn) * 0.8 + 0.4 * bad * lift + 0.45 * run * lift);
    const u = k ? r1 : r4, w = k ? r5 : r2, hang = [0.14 * Math.cos(f + Math.PI) * go - 0.08 + 0.1 * sin(T + k), o * (0.08 + 0.12 * u), -0.15 - 0.6 * w * w], reach = [-1.05 - 0.45 * u + 0.16 * sin(T * 2.4 + k * 2.1), o * 0.05, -0.12 - 0.5 * w + 0.2 * sin(T * 3.1 + k * 1.3)], pump = [-0.35 + 1.0 * Math.cos(f + Math.PI), o * 0.14, -1.25 - 0.3 * Math.cos(f)];
    const far = hunt * (1 - 0.72 * run), arm = [0, 1, 2].map((i) => (hang[i] * (1 - run) + pump[i] * run) * (1 - far) + reach[i] * far); set(ARM[k], arm[0], -o * 0.14 * far, arm[1] + (big ? o * 0.22 * (1 - far) : 0)); set(FORE[k], arm[2]);
  }
  if (a.blow && !a.fall) strike(A, a.blow, r3, T);
  if (a.st === LIFT) { set(BELLY, -0.22, 0.2); set(CHEST, -0.25, 0.3); set(ARM[1], -2.95, 0, 0.1); set(FORE[1], -0.35); } // about to punch: one arm high above the head
  if (weak) { A[BELLY * 3] += 0.32 * weak; A[BELLY * 3 + 2] += (lame ? -0.2 : 0.2) * weak; A[HEAD * 3 + 2] += (lame ? 0.35 : -0.35) * weak; }
  if (a.jolt) thrown(A, a.jolt, 1 - 0.6 * a.fall);
  if (a.fall > 0) { // on the ground: limbs spread and twitching. On the way: arms thrown up, knees bent
    const f = a.fall, w = Math.sin(Math.PI * clamp(f, 0, 1)), g = f * f * (3 - 2 * f), t = T * 5, mixIn = (b: number, x: number, y: number, z: number) => { const at = b * 3; A[at] += (x - A[at]) * g; A[at + 1] += (y - A[at + 1]) * g; A[at + 2] += (z - A[at + 2]) * g; };
    mixIn(HIPS, 0, 0, 0); mixIn(BELLY, 0.1 + 0.1 * sin(t * 0.4), 0.12 * sin(t * 0.3), 0.1 * (r4 - 0.5)); mixIn(CHEST, 0.1 + 0.12 * Math.max(0, sin(t * 0.45)), 0.15 * sin(t * 0.3 + 1), 0); mixIn(HEAD, 0.25 * sin(t * 0.5), 0.6 * sin(t * 0.37), 0.3 * (r5 - 0.5));
    for (const k of [0, 1]) { const o = k ? -1 : 1, e = t + k * 2; const back = r5 < 0.7, knee = 0.06 + 0.22 * (k ? r3 : r0) + 0.3 * Math.max(0, sin(e * 0.7)); // on their back: clawing at the air, knees up. On their face: pushing at the ground
      mixIn(ARM[k], back ? -0.5 - 0.35 * sin(e * 0.6) : -0.12, 0, o * (0.75 + 0.5 * (k ? r1 : r2))); mixIn(FORE[k], back ? -0.6 - 0.4 * sin(e * 0.8) : -0.1, 0, back ? 0 : o * 0.5); mixIn(THIGH[k], back ? -knee : 0, 0, o * 0.2); mixIn(SHIN[k], 2 * knee, 0, 0); mixIn(FOOT[k], 0.4, 0, 0); A[ARM[k] * 3] -= 0.8 * w; A[THIGH[k] * 3] -= 0.95 * w; A[SHIN[k] * 3] += 1.35 * w; }
    A[BELLY * 3] += 0.35 * w; A[HEAD * 3] += 0.3 * w;
  }
  return A;
}

// ---------- drawing ----------
const WIDTH = BONES * 3 + 3, MAX = 400, NEAR = 18; // texture pixels per zombie; how many; how far the fine model is used, in metres
const POSE = `
layout(location=0) in vec3 aPos; layout(location=1) in vec4 aCol; layout(location=2) in vec4 aNor; layout(location=3) in vec2 aBind;
uniform mat4 uVP; uniform highp sampler2D uBones; uniform int uFrom;
vec4 cell(int x){ return texelFetch(uBones, ivec2(x, gl_InstanceID + uFrom), 0); }
void place(out vec3 w, out vec3 n){ // follows one or two joints
  int two = int(aBind.x + .5), a = (two & 31) * 3, b = (two >> 5) * 3; vec4 x = cell(a), y = cell(a + 1), z = cell(a + 2);
  if (aBind.y > 0.) { x = mix(x, cell(b), aBind.y); y = mix(y, cell(b + 1), aBind.y); z = mix(z, cell(b + 2), aBind.y); }
  vec4 p = vec4(aPos, 1.); w = vec3(dot(x, p), dot(y, p), dot(z, p)); n = vec3(dot(x.xyz, aNor.xyz), dot(y.xyz, aNor.xyz), dot(z.xyz, aNor.xyz));
}`;
const DEPTH_VS = `#version 300 es
precision highp float; precision highp int;` + POSE + `void main(){ vec3 w, n; place(w, n); gl_Position = uVP * vec4(w, 1.); }`;
const DEPTH_FS = `#version 300 es
precision mediump float; void main(){}`;
const VS = `#version 300 es
precision highp float; precision highp int;` + POSE + `
out vec3 vW, vN, vO; out float vRag; flat out vec4 vC, vCloth, vLook, vHurt;
void main(){ place(vW, vN); vO = aPos; vRag = aNor.w; vC = vec4(aCol.rgb, floor(aCol.a * 255. + .5)); vCloth = cell(${BONES * 3}); vLook = cell(${BONES * 3 + 1}); vHurt = cell(${BONES * 3 + 2}); gl_Position = uVP * vec4(vW, 1.); }`;
const FS = SHADE + SURF_GLSL + `
in vec3 vW, vN, vO; in float vRag; flat in vec4 vC, vCloth, vLook, vHurt; out vec4 o; // vCloth: shirt colour, seed. vLook: trousers colour, skin tone. vHurt: health that is gone, angry
vec3 tint(vec3 c){ return pow(c, vec3(2.2)); }
void main(){
  int m = int(vC.a); vec2 p = vec2(vO.x + vO.z * .8, vO.y) + vCloth.a * vec2(3.7, 1.3); vec4 k = texture(uSurf, vec3(p / .9, float(CLOUDS))), f = texture(uSurf, vec3(p.yx / .21, float(CLOUDS)));
  if (m == ${HAIR}) { // thin strands with bald patches; some have none left
    vec4 h = texture(uSurf, vec3(atan(vO.x, vO.z) * 1.9 + vCloth.a, vO.y * .9, float(CLOUDS))); if (h.r * .7 + k.g * .5 < vRag * .8 + .02 || fract(vCloth.a * 7.13) < .3) discard;
  } else if (vRag > 0. && f.r * .6 + k.g * .55 < vRag * 1.02 - .12) discard; // torn edges
  vec3 d = vW - uEye, flatN = normalize(cross(dFdx(vW), dFdy(vW))), n = normalize(vN); float dist = length(d); d /= dist; bool inner = dot(n, flatN) < 0.; if (inner) n = -n;
  float near = 1. - smoothstep(10., 24., dist), rough = .85, hollow = inner ? .35 : 1.; vec3 glow = vec3(0.), base;
  vec3 skin = mix(tint(vec3(.50,.57,.45)), tint(vec3(.76,.82,.66)), smoothstep(.25, .75, k.r)) * mix(vec3(1.08,.98,.90), vec3(.86,1.0,.88), vLook.a); // grey-green, a little different for everyone
  skin = mix(skin, tint(vec3(.38,.27,.30)), smoothstep(.56, .72, k.b) * .55); skin *= 1. - .42 * smoothstep(.035, .0, abs(f.b - .5)) * near; // bruises and dark veins
  skin = mix(skin, tint(vec3(.33,.25,.18)), smoothstep(.45, .7, f.g * .6 + k.a * .4 + smoothstep(.6, 0., vO.y) * .25) * mix(.28, .55, near)); // dirt, less of it from far away: they must stay easy to see
  vec2 bump = vec2(0.); vec2 px = dFdx(p), py = dFdy(p);
  if (m == ${SKIN}) { base = skin * tint(vC.rgb); rough = .7; bump = surf(PLASTER, .35, p, px, py).yz * .8;
    if (vO.y > 1.55 && vO.z > .04) { // the face: black sockets, a gaping mouth, hollow cheeks, dirt around it all
      vec2 q = vec2(abs(vO.x), vO.y); float eye = length((q - vec2(.034, 1.699)) / vec2(.024, .021)), mouth = length((q - vec2(0., 1.616)) / vec2(.029, .023)), cheek = length((q - vec2(.053, 1.642)) / vec2(.018, .030)), smear = length((q - vec2(0., 1.598)) / vec2(.055, .050));
      base = mix(base, tint(vec3(.20,.15,.15)), smoothstep(1.9, .7, eye) * .75); base = mix(base, vec3(.026,.013,.010), smoothstep(1.35, .4, smear + (k.r - .5) * 1.4) * .72); base *= mix(.10, 1., smoothstep(.55, 1.05, eye)) * mix(.04, 1., smoothstep(.75, 1.05, mouth)) * mix(.62, 1., smoothstep(.2, 1.3, cheek));
    }
  }
  else if (m == ${SHIRT} || m == ${PANTS}) {
    base = m == ${SHIRT} ? tint(vCloth.rgb * vC.rgb) : tint(vLook.rgb); vec4 fold = surf(BARK, .55, p, px, py); bump = fold.yz * .3; hollow *= mix(.84, 1.03, fold.w); base *= mix(.78, 1.14, k.r) * mix(.9, 1.08, f.a);
    float worn = f.r * .5 + k.g * .62, hole = smoothstep(.655, .67, worn), rim = smoothstep(.61, .655, worn) - hole; base = mix(base, base * .35, rim); base = mix(base, skin * .55, hole); // holes that show the skin
    float stain = m == ${SHIRT} ? smoothstep(.50, .78, k.b * .55 + f.g * .15 + .34 * smoothstep(.30, .0, distance(vO.xy, vec2(.02, 1.40))) * step(0., vO.z)) : smoothstep(.62, .80, k.b) * .7; base = mix(base, base * .25 + vec3(.012,.006,.004), stain * .85); base = mix(base, tint(vec3(.27,.21,.15)), smoothstep(.46, .74, k.a * .55 + f.g * .3 + .18 * smoothstep(1.25, .95, vO.y)) * mix(.25, .55, near)); // old dark stains, mostly down the front
    base = mix(base, tint(vec3(.50,.40,.30)), (smoothstep(.75, .1, vO.y) * .55 + .08) * smoothstep(.3, .65, k.a + f.b * .3) * mix(.5, 1., near)); rough = .95; // dust, mostly low on the legs
  }
  else if (m == ${SHOE}) { base = tint(vec3(.17,.13,.10)) * mix(.7, 1.5, k.r); base = mix(base, tint(vec3(.46,.37,.28)), smoothstep(.4, .65, f.g + .1)); }
  else if (m == ${HAIR}) { base = tint(mix(vec3(.13,.11,.10), vec3(.42,.40,.36), step(.72, fract(vCloth.a * 3.7)))) * mix(.5, 1.6, f.r); }
  else if (m == ${EYE}) { base = tint(vec3(.80,.80,.62)); rough = .25; base *= .5; glow = mix(vec3(.95,.80,.42), vec3(2.2,.20,.05), vHurt.y) * (.16 + vHurt.y * .5 + 1.1 * (1. - near)); }
  else { base = tint(vec3(.50,.43,.29)) * mix(.5, 1.1, f.r); rough = .5; }
  if (vHurt.x > 0. && m <= ${PANTS}) { float from = mix(.72, .50, sqrt(vHurt.x)), wet = smoothstep(from, from + .05, k.b * .55 + f.r * .45); base = mix(base, tint(vec3(.17,.07,.06)), wet * .92); rough = mix(rough, .35, wet * near); } // dark wet stains, more of them the less health is left
  vec3 A = cross(dFdy(vW), n), B = cross(n, dFdx(vW)); float det = dot(dFdx(vW), A); if (det != 0.) n = normalize(n - ((A * px.x + B * py.x) * bump.x + (A * px.y + B * py.y) * bump.y) / det * near);
  float sun = max(dot(n, SUN), 0.) * sunlight(vW, flatN, n, dist), ao = occlusion();
  vec3 col = lit(base, n, -d, rough, vec3(.03), sun, ao * hollow, uBoost) + base * lamps(vW, n) + glow;
  col += (base + .04) * ambient(n) * pow(1. - max(dot(n, -d), 0.), 3.) * .9 * ao; // a soft outline, so they stand out from the ground
  o = vec4(squeeze(haze(col, d, hunted(dist))), 1.);
}`;
/** Dark patches: small pieces of cloth laid over the ground. */
const STAIN_VS = SCENE + `
uniform mat4 uVP; uniform sampler2D uLand; uniform vec4 uStains[24]; out vec2 vP; out float vA, vSeed; out vec3 vW;
void main(){
  int q = gl_VertexID / 6; ivec2 c = ivec2(q & 3, q >> 2); int t = gl_VertexID % 6; c += ivec2(t == 1 || t == 2 || t == 4 ? 1 : 0, t == 2 || t == 4 || t == 5 ? 1 : 0); vec4 s = uStains[gl_InstanceID];
  vP = vec2(c) / 2. - 1.; vSeed = fract(s.x * .37 + s.y * .71); vec2 w = s.xy + vP * s.z; vA = s.w; vW = vec3(w.x, texture(uLand, (w * .5 + 128.5) / 257.).z + .03, w.y); gl_Position = uVP * vec4(vW, 1.); gl_Position.z -= .0006 * gl_Position.w;
}`;
const STAIN_FS = SHADE + SURF_GLSL + `
in vec2 vP; in float vA, vSeed; in vec3 vW; out vec4 o;
void main(){
  float a = atan(vP.y, vP.x), r = length(vP); vec4 k = texture(uSurf, vec3(vP * .21 + vSeed * 5., float(CLOUDS))), f = texture(uSurf, vec3(vP * .9 + vSeed * 3., float(CLOUDS))); float ray = texture(uSurf, vec3(a / 6.2832 * 2. + vSeed, vSeed, float(CLOUDS))).r;
  float blot = smoothstep(.06, -.06, r - .30 - (k.r - .5) * .75 - (ray - .5) * .65 - (f.g - .5) * .2), drops = smoothstep(.71, .76, f.a * .35 + f.r * .65 + (.75 - r) * .22) * smoothstep(1., .7, r); float v = max(blot, drops) * vA;
  if (v < .02) discard; o = vec4(mix(vec3(1.), vec3(.30,.24,.20), v * .9), 1.);
}`;

export const UNDEAD_PROGRAMS = [[VS, FS], [DEPTH_VS, DEPTH_FS], [STAIN_VS, STAIN_FS]];
export class Undead {
  private show: Prog; private depthProg: Prog; private stain: Prog; private fine: Fine; private plain: Fine; private tex: WebGLTexture; private data = new Float32Array(WIDTH * 4 * MAX); private empty: WebGLVertexArrayObject;
  private known = new Map<number, Memory>(); private close = [0, 0]; private near = 0; private mid = [0, 0]; private shown = 0; private count = 0; private last = 0; private stains = new Float32Array(24 * 4); private stainCount = 0;
  constructor(private gl: WebGL2RenderingContext, program: (vs: string, fs: string) => Prog) {
    this.show = program(VS, FS); this.depthProg = program(DEPTH_VS, DEPTH_FS); this.stain = program(STAIN_VS, STAIN_FS); this.empty = gl.createVertexArray()!;
    const make = (f: number) => { const m = new Shape(); body(m, f); return m.upload(gl); }; this.fine = make(1); this.plain = make(0);
    this.tex = gl.createTexture()!; gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.tex); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32F, WIDTH, MAX);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
  }
  /** Works out all poses for this picture and hands them to the graphics card. */
  update({ actors, stains }: Horde, eye: Vec3, time: number, vp: Mat4) {
    const dt = clamp(time - this.last, 0, 0.1), D = this.data, away = (a: Actor) => Math.hypot(a.p[0] - eye[0], a.p[2] - eye[2]); this.last = time;
    // Those in view come first, then the ones that only throw a shadow. The nearest first in both.
    const list = actors.map((a) => ({ a, d: away(a), out: inView(vp, a.p[0], a.p[1] + 0.9, a.p[2], a.kind.big ? 3.6 : 1.9) ? 0 : 1 })).sort((x, y) => x.out - y.out || x.d - y.d).slice(0, MAX), within = (out: number, r: number) => list.filter((x) => x.out === out && x.d < r).length;
    this.count = list.length; this.shown = within(0, 1e9); this.near = within(0, NEAR); this.close = [within(0, 11), within(1, 11)]; this.mid = [within(0, 48), within(1, 48)];
    const W = Array.from({ length: BONES }, () => new Float64Array(12) as M34), L = new Float64Array(12) as M34, root = new Float64Array(12) as M34;
    list.forEach(({ a }, row) => {
      const key = a.age >= 0 ? -1 - a.id : a.id; let s = this.known.get(key); if (!s) { const r = rng(a.id * 977 + 13); this.known.set(key, s = { t: [r(), r(), r(), r(), r(), r(), r(), r()], phase: r() * 6.28, a: new Float64Array(BONES * 3), old: a.p, v: [0, 0, 0], seen: 0, first: true }); }
      const { scale } = a.kind, look = ZOMBIE_MODELS[a.kind.id], v = a.speed / scale; s.seen = time;
      if (dt > 0) { const k = 1 - Math.exp(-8 * dt); s.v = s.v.map((q, i) => q + ((a.p[i] - s!.old[i]) / dt - q) * k) as Vec3; } s.old = a.p; s.phase += ((Math.PI * v) / (0.42 + 0.17 * v)) * dt;
      const want = act(a, s, time), ease = s.first ? 1 : 1 - Math.exp(-(a.age >= 0 ? 22 : 13) * dt); s.first = false; for (let i = 0; i < want.length; i++) s.a[i] += (want[i] - s.a[i]) * ease;
      const A = s.a, tall = scale * (look.tall[0] + s.t[6] * look.tall[1]), broad = tall * (look.broad[0] + s.t[7] * look.broad[1]);
      // Stand on the lower foot, so nobody floats or sinks in.
      const foot = (k: number) => 0.92 - 0.42 * Math.cos(A[THIGH[k] * 3]) - 0.41 * Math.cos(A[THIGH[k] * 3] + A[SHIN[k] * 3]), drop = a.st === HOLD || a.age >= 0 ? 0 : (0.09 - Math.min(foot(0), foot(1))) * (1 - a.fall);
      if (a.q) { const [x, y, z, w] = a.q; root.set([1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w), 0, 2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w), 0, 2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y), 0]); }
      else { // falls over its heels, most of them on their back, some on their face
        const c = Math.cos(a.yaw), n = Math.sin(a.yaw), f = a.fall, tip = (s.t[5] < 0.7 ? -1 : 1) * 1.53 * f * f * (3 - 2 * f), C = Math.cos(tip), N = Math.sin(tip); root.set([c, n * N, n * C, 0, 0, C, -N, 0, -n, c * N, c * C, 0]);
        if (a.slope) { // lies along the slope of the ground
          const g = norm([a.slope[0] * f, 1 + (a.slope[1] - 1) * f, a.slope[2] * f]), x = g[2], z = -g[0], k = 1 / (1 + g[1]); L.set([g[1] + x * x * k, -z, x * z * k, 0, z, g[1], -x, 0, x * z * k, x, g[1] + z * z * k, 0]); root.set(multiply(L, root, new Float64Array(12)));
        }
      }
      const base: Vec3 = a.q ? [0, -0.95, 0] : [0, drop, 0]; for (let r = 0; r < 12; r += 4) { root[r] *= broad; root[r + 1] *= tall; root[r + 2] *= broad; root[r + 3] = a.p[r / 4] + root[r + 1] * base[1]; } if (!a.q) root[7] += 0.13 * tall * a.fall;
      for (let b = 0; b < BONES; b++) {
        const g = look.grow, grow = b === CHEST ? g?.chest : b === HEAD ? g?.head : ARM.includes(b) ? g?.arms : THIGH.includes(b) ? g?.thighs : undefined;
        multiply(b ? W[PARENT[b]] : root, turn(JOINT[b], A[b * 3], A[b * 3 + 1], A[b * 3 + 2], L, grow), W[b]); D.set(W[b], (row * WIDTH + b * 3) * 4);
      }
      const shirt = look.shirts[Math.floor(s.t[3] * (look.shirts.length - 0.01))], legs = TROUSERS[Math.floor(s.t[4] * 4.99)]; D.set([...shirt, s.t[1] * 0.9 + (a.id % 10) * 0.01, ...legs, s.t[2], a.hurt, a.angry ? 1 : 0, 0, 0], (row * WIDTH + BONES * 3) * 4);
    });
    if (this.known.size > 240) for (const [id, s] of this.known) if (s.seen < time - 3) this.known.delete(id);
    const gl = this.gl; if (this.count) { gl.activeTexture(gl.TEXTURE9); gl.bindTexture(gl.TEXTURE_2D, this.tex); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, WIDTH, this.count, gl.RGBA, gl.FLOAT, D); }
    const close = stains.filter((s) => Math.hypot(s.x - eye[0], s.z - eye[2]) < 90).slice(-24); this.stainCount = close.length; close.forEach((s, i) => this.stains.set([s.x, s.z, s.size * Math.min(1, 0.55 + s.age * 3), clamp((30 - s.age) / 6, 0, 1)], i * 4));
  }
  /** Draws the rows from..to, the first ones up to fine with the fine model. */
  private bodies(u: Prog["u"], from: number, fine: number, to: number) {
    const gl = this.gl; gl.activeTexture(gl.TEXTURE9); gl.bindTexture(gl.TEXTURE_2D, this.tex); gl.uniform1i(u.uBones, 9);
    for (const [g, a, b] of [[this.fine, from, fine], [this.plain, fine, to]] as const) if (b > a) { gl.uniform1i(u.uFrom, a); gl.bindVertexArray(g.vao); gl.drawElementsInstanced(gl.TRIANGLES, g.count, gl.UNSIGNED_INT, 0, b - a); }
  }
  /** what: "eye" = as the camera sees them, "near" = everyone close by, "all" = also the ones far away. */
  depth(vp: Mat4, what: "eye" | "near" | "all") {
    const { p, u } = this.depthProg, V = this.shown; if (!this.count) return; this.gl.useProgram(p); this.gl.uniformMatrix4fv(u.uVP, false, vp);
    if (what === "all") return this.bodies(u, 0, 0, this.count);
    this.bodies(u, 0, this.close[0], this.mid[0]); if (what === "near") this.bodies(u, V, V + this.close[1], V + this.mid[1]);
  }
  draw(use: (p: Prog) => Prog["u"]) { if (!this.shown) return; const u = use(this.show); this.gl.uniform1f(u.uBoost, 1.4); this.bodies(u, 0, this.near, this.shown); }
  /** After the ground: makes it darker under the patches. */
  marks(use: (p: Prog) => Prog["u"]) {
    if (!this.stainCount) return; const gl = this.gl, u = use(this.stain); gl.uniform4fv(u.uStains, this.stains); gl.bindVertexArray(this.empty);
    gl.enable(gl.BLEND); gl.blendFunc(gl.DST_COLOR, gl.ZERO); gl.depthMask(false); gl.drawArraysInstanced(gl.TRIANGLES, 0, 96, this.stainCount); gl.depthMask(true); gl.disable(gl.BLEND);
  }
}
