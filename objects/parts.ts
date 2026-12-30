// Drawing tools and materials that all objects share. Only the browser uses this file. A change here changes every object: what only one needs stays in its own model.ts.
// The middle of an object is on the ground, y is up, and everything is in metres for size 1: the game turns it, makes it bigger or smaller and puts it in its place.
// Let it reach about half a metre into the ground, because the ground is not flat.
import { LEAF } from "../client/graphics/leaves";
import type { Mesh } from "../client/graphics/mesh";
import type { Shape } from "../client/graphics/shape";
import { add, cross, dot, len, mul, norm, sub, type Vec3 } from "../shared/math";
import type { Prop } from "../shared/world";
import type { Area } from "./list";

/**
 * What every model.ts must contain. An object is built twice, both times in the same size: simple for Low, detailed for Medium and High.
 * r gives random numbers, so that no two of them look alike. The same object always gets the same numbers, so every player sees it the same way. p says which one it is.
 */
export interface ObjectModel {
  /** Simple: coloured triangles. */
  plain(m: Mesh, r: () => number, p: Prop): void;
  /** Detailed: parts made of the materials below. */
  detailed(m: Shape, r: () => number, p: Prop): void;
  /**
   * The dark ground around it, where less light from the sky arrives. s is its size. Call one of these, or both:
   * round is as dark as most (0 to 1) up to the distance from, and fades until to. box is that dark under the box, and fades over reach metres.
   */
  dark(s: number, round: (from: number, to: number, most: number) => void, box: (halfWide: number, halfLong: number, reach: number, most: number) => void): void;
  /** Where no grass grows. Without it there is grass right up to the middle. */
  bare?(s: number): Area;
}

/** What a part is made of. See PROP_FS in client/graphics/nature.ts. GONE: bare grey wood. */
export const BARK = 0, LEAVES = 1, STONE = 2, WALL = 3, SHEET = 4, PLANK = 5, INSIDE = 6, RUSTED = 7, GONE = 8;
export const V = (x: number, y: number, z: number): Vec3 => [x, y, z];
/** One of a list, by chance. */
export const pick = <T,>(r: () => number, a: T[]) => a[Math.floor(r() * a.length)];

/** A flat picture of a branch, bent downwards. dir: where it points, side: across it. */
export function card(m: Shape, from: Vec3, dir: Vec3, side: Vec3, long: number, wide: number, drop: number, leaf: keyof typeof LEAF, puff: Vec3, parts = 2, start = 0) {
  const [lu, lv] = LEAF[leaf], row: number[] = [], unit = m.unit; m.unit = 1;
  for (let i = 0; i <= parts; i++) {
    const t = i / parts, mid = add(add(from, mul(dir, long * t)), [0, -drop * t * t, 0]), n = norm(add(puff, mul(dir, 0.5)));
    for (const s of [-1, 1]) row.push(m.vert(add(mid, mul(side, s * wide * 0.5)), n, lu + 0.004 + (start + (1 - start) * t) * 0.492, lv + 0.25 + s * 0.246, 0.15 + t * 0.85));
  }
  for (let i = 0; i < parts; i++) { const a = i * 2; m.tri(row[a], row[a + 1], row[a + 2]); m.tri(row[a + 1], row[a + 3], row[a + 2]); }
  m.unit = unit;
}
/** A wall with openings: corner o, direction u, height h. holes: [from, to, bottom, top] along the wall. */
export function wall(m: Shape, o: Vec3, u: Vec3, long: number, low: number, high: number, holes: [number, number, number, number][], tint: Vec3) {
  const n = norm(cross(u, [0, 1, 0])), at = (a: number, y: number, d = 0): Vec3 => add(add(o, mul(u, a)), add([0, y, 0], mul(n, -d)));
  const xs = [...new Set([0, long, ...holes.flatMap((h) => [h[0], h[1]])])].sort((a, b) => a - b), ys = [...new Set([low, high, ...holes.flatMap((h) => [h[2], h[3]])])].sort((a, b) => a - b);
  for (let i = 0; i + 1 < xs.length; i++) for (let j = 0; j + 1 < ys.length; j++) {
    const [a, b, c, d] = [xs[i], xs[i + 1], ys[j], ys[j + 1]]; if (holes.some((h) => a >= h[0] - 1e-6 && b <= h[1] + 1e-6 && c >= h[2] - 1e-6 && d <= h[3] + 1e-6)) continue;
    m.mat = WALL; m.tint = tint; flat(m, at(a, c), at(b, c), at(b, d), at(a, d), n, a, c);
    m.mat = INSIDE; m.tint = mul(tint, 0.42) as Vec3; flat(m, at(a, c, 0.16), at(b, c, 0.16), at(b, d, 0.16), at(a, d, 0.16), mul(n, -1), a, c);
  }
  for (const [a, b, c, d] of holes) { // the thickness of the wall, seen in the openings
    m.mat = WALL; m.tint = mul(tint, 0.8) as Vec3; m.quad(at(a, c), at(a, d), at(a, d, 0.16), at(a, c, 0.16)); m.quad(at(b, c), at(b, d), at(b, d, 0.16), at(b, c, 0.16)); m.quad(at(a, c), at(b, c), at(b, c, 0.16), at(a, c, 0.16)); m.quad(at(a, d), at(b, d), at(b, d, 0.16), at(a, d, 0.16));
  }
}
export function flat(m: Shape, a: Vec3, b: Vec3, c: Vec3, d: Vec3, n: Vec3, u: number, v: number) { const l = len(sub(b, a)), h = len(sub(d, a)), i = m.vert(a, n, u, v), j = m.vert(b, n, u + l, v), k = m.vert(c, n, u + l, v + h), o = m.vert(d, n, u, v + h); m.tri(i, j, k); m.tri(i, k, o); }
/** A plank from a to b. */
export function plank(m: Shape, a: Vec3, b: Vec3, wide: Vec3, thick: Vec3, tint: Vec3) {
  m.mat = PLANK; m.tint = tint; const W = mul(wide, 0.5), T = mul(thick, 0.5), l = len(sub(b, a)), u = Math.abs(a[0] * 3.1 + a[1] * 1.7 + a[2]) % 1.6;
  for (const [n, s] of [[thick, wide], [wide, thick]] as [Vec3, Vec3][]) for (const k of [-1, 1]) { const o = mul(n, 0.5 * k), h = mul(s, 0.5), i = [sub(a, h), add(a, h), add(b, h), sub(b, h)].map((q, e) => m.vert(add(q, o), mul(n, k), u + (e === 1 || e === 2 ? 0.14 : 0), e > 1 ? l : 0)); m.tri(i[0], i[1], i[2]); m.tri(i[0], i[2], i[3]); }
  for (const [q, k] of [[a, -1], [b, 1]] as [Vec3, number][]) { const i = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => m.vert(add(q, add(mul(W, x), mul(T, y))), mul(sub(b, a), k), u, 0)); m.tri(i[0], i[1], i[2]); m.tri(i[0], i[2], i[3]); }
}
/** Turns v around an axis. */
export const turnAround = (axis: Vec3, v: Vec3, a: number): Vec3 => add(add(mul(v, Math.cos(a)), mul(cross(axis, v), Math.sin(a))), mul(axis, dot(axis, v) * (1 - Math.cos(a))));
