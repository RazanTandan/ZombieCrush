// How a damaged car looks, in modes in which cars have health: scratches, dents, cracked glass, a broken headlight, a loose bumper, and a burnt wreck.
// It works for every car in cars/ without doing anything for it: everything goes by the place on the car, and all cars have about the same size.
// Medium and High work it out in their shaders, see paint.ts. Low gets a few finished models instead, see battered(). Nothing in this file changes how a car drives or what it hits.
import { add, clamp, cross, dot, mul, norm, sub, type Vec3 } from "../../shared/math";
import { Mesh } from "./mesh";
import type { Shape } from "./shape";

/** harm: how much of its health is gone, 0 to 1. burnt: it is a wreck, 0 to 1. heat: how much of a wreck still glows. side: 1 or -1, on which side it is damaged first, so that not all cars look the same. lamps: how bright the left and the right headlight and the tail lights are, 0 to 1. swing: loose parts move a little while driving. */
export interface Hurt { harm: number; burnt: number; heat: number; side: number; lamps: Vec3; swing: number }

/** What shows once so much of the health is gone. */
export const STEPS = { scratches: 0.08, dents: 0.22, glass: 0.4, lamp: 0.55, bumper: 0.7 };
/** Where a car gets dents, one after the other. from: how much health is gone then. way: where it is pushed to. wide, deep: in metres. For cars with side 1, the others have them on the other side. */
const DENTS: { from: number; at: Vec3; way: Vec3; wide: number; deep: number }[] = [
  { from: 0.22, at: [0.92, 0.14, 0.32], way: [-1, 0, 0], wide: 0.4, deep: 0.085 }, // door
  { from: 0.3, at: [-0.9, 0.3, -1.5], way: [1, -0.15, 0.1], wide: 0.36, deep: 0.09 }, // behind the other rear wheel
  { from: 0.38, at: [0.2, 0.44, 1.5], way: [0, -1, 0], wide: 0.42, deep: 0.07 }, // bonnet
  { from: 0.5, at: [0.74, 0.22, 2.08], way: [-0.45, -0.1, -0.9], wide: 0.42, deep: 0.16 }, // corner with the headlight that breaks
  { from: 0.58, at: [-0.93, 0.1, -0.15], way: [1, 0, 0], wide: 0.45, deep: 0.1 }, // the other door
  { from: 0.66, at: [0.35, 0.34, -2.12], way: [0, -0.1, 1], wide: 0.45, deep: 0.13 }, // back
  { from: 0.76, at: [-0.55, 0.5, 1.15], way: [0.5, -0.9, 0], wide: 0.36, deep: 0.1 }, // mudguard
  { from: 0.84, at: [0.6, 0.98, -0.1], way: [-0.5, -1, 0], wide: 0.34, deep: 0.09 }, // edge of the roof
];
const soft = (from: number, x: number, over = 0.12) => { const t = clamp((x - from) / over, 0, 1); return t * t * (3 - 2 * t); }; // a step never comes suddenly

/** Engine smoke, see Smoker in dust.ts: light grey below 60% health, black below 30%, and a small fire below 12%. */
export const smokeOf = (left: number | null | undefined) => (left == null || left >= 0.6 ? 0 : left >= 0.3 ? 1 : left >= 0.12 ? 2 : 3);
/** How bright the lamps are: left, right, back. One headlight breaks. Those of a damaged electric car go up and down, slowly and never all the way: hard flickering is bad for some people's eyes. */
export function lampsOf(harm: number, side: number, electric: boolean, id: number, now: number): Vec3 {
  const t = now / 1000 + id * 9.7, weak = electric ? clamp((harm - 0.4) * 2.5, 0, 0.72) : 0, low = (a: number) => 1 - weak * clamp(0.5 + 0.9 * Math.sin(t * 11 + a) * Math.sin(t * 3.1 + a * 2.3) + 0.35 * Math.sin(t * 0.83 + a), 0, 1);
  const broken = harm > STEPS.lamp ? 0 : 1; return weak ? [low(0) * (side > 0 ? broken : 1), low(1.3) * (side > 0 ? 1 : broken), low(2.9)] : [side > 0 ? broken : 1, side > 0 ? 1 : broken, 1];
}

/** Loose parts: 1 the front bumper, 2 the one at the back, 3 the step below the left door, 4 the right one. They hang on at one end. */
export const FRONT = 1, REAR = 2, LEFT = 3, RIGHT = 4;
/** Which loose part something belongs to, from the corners of the box it fits into. 0: to none, it stays where it is. */
export function loosePart(low: Vec3, high: Vec3): number {
  const wide = high[0] - low[0], long = high[2] - low[2], mid = (low[1] + high[1]) / 2, bumper = high[1] < 0.17 && (mid < 0.03 || (wide > 1.2 && high[1] < 0.11));
  if ((bumper && low[2] > 1.74) || (high[1] < 0.25 && low[2] > 2.15)) return FRONT; // also a plough, and whatever else sticks out in front
  if (bumper && high[2] < -1.8 && !(wide < 0.2 && (long > 0.3 || high[1] < -0.24))) return REAR; // but not the exhaust
  if (low[2] > -1.1 && high[2] < 1.1 && (high[1] < -0.28 || (high[1] < -0.155 && long > 0.6)) && !(long > 0.6 && high[1] - low[1] < 0.025)) { if (low[0] > 0.66) return LEFT; if (high[0] < -0.66) return RIGHT; } // but not the thin dark gap above it
  return 0;
}
/** How far each loose part hangs down, in radians: front, back, side. */
export const loose = ({ harm, swing }: Pick<Hurt, "harm" | "swing">): Vec3 => [soft(STEPS.bumper, harm, 0.06) * (0.17 + swing * 0.05), soft(0.82, harm, 0.06) * (0.15 + swing * 0.04), soft(0.76, harm, 0.06) * (0.3 + swing * 0.05)];
/** Gets a detailed model ready for damage: big panels in smaller pieces, and the number of its loose part for every point. */
export function breakable(m: Shape): Uint8Array {
  const part = new Uint8Array(m.verts); for (const { from, to, low, high } of m.boxes()) { const n = loosePart(low, high); if (n) part.fill(n, from, to); }
  return Uint8Array.from(m.refine(0.2), (i) => part[i]);
}

/** Where a point of a car is once it is damaged. The same as BENT below, for the models of Low. */
export function bent(p: Vec3, part: number, h: Pick<Hurt, "harm" | "side" | "swing">): Vec3 {
  let x = p[0] * h.side, y = p[1], z = p[2]; const q: Vec3 = [x, y, z];
  for (const d of DENTS) { const k = soft(d.from, h.harm) * d.deep * Math.exp(-(((q[0] - d.at[0]) ** 2 + (q[1] - d.at[1]) ** 2 + (q[2] - d.at[2]) ** 2) / d.wide ** 2)); x += d.way[0] * k; y += d.way[1] * k; z += d.way[2] * k; }
  const [front, rear, side] = loose(h);
  if (part === FRONT || part === REAR) { const a = part === FRONT ? front : rear, c = Math.cos(a), s = Math.sin(a), u = x + 0.72; x = u * c + y * s - 0.72; y = y * c - u * s; z += (part === FRONT ? 1 : -1) * 0.35 * s * Math.max(0, u); }
  else if (part && (part === LEFT) === (h.side < 0)) { const c = Math.cos(side), s = Math.sin(side), v = z + 0.6, w = y + 0.25; y = w * c - v * s - 0.25; z = v * c + w * s - 0.6; }
  return [x * h.side, y, z];
}

// ---------- the same for the shaders of Medium and High ----------
const f = (v: number) => v.toFixed(4), list = (type: string, name: string, v: string[]) => `const ${type} ${name}[${v.length}] = ${type}[${v.length}](${v.join(", ")});\n`;
/** uHurt: harm, burnt, heat, side. uLoose: how far the loose parts hang down. uLamps: how bright the lamps are. */
const DENT = `uniform vec4 uHurt; uniform vec3 uLoose;
${list("vec4", "DENT_AT", DENTS.map((d) => `vec4(${[...d.at, d.wide].map(f)})`))}${list("vec4", "DENT_WAY", DENTS.map((d) => `vec4(${[...d.way, d.deep].map(f)})`))}${list("float", "DENT_FROM", DENTS.map((d) => f(d.from)))}float dent(int i, vec3 d){ return smoothstep(DENT_FROM[i], DENT_FROM[i] + .12, uHurt.x) * DENT_WAY[i].w * exp(-dot(d, d) / (DENT_AT[i].w * DENT_AT[i].w)); }
`;
/** For vertex shaders: bent() moves a point, and turns the way it looks when it belongs to a loose part. */
export const BENT = DENT + `
vec3 bent(vec3 p, inout vec3 n, float part){
  if (uHurt.x <= 0.) return p;
  vec3 q = vec3(p.x * uHurt.w, p.yz), o = q; n.x *= uHurt.w; for (int i = 0; i < ${DENTS.length}; i++) o += DENT_WAY[i].xyz * dent(i, q - DENT_AT[i].xyz);
  if (part > .5 && part < 2.5) { bool front = part < 1.5; float a = front ? uLoose.x : uLoose.y, c = cos(a), s = sin(a), u = o.x + .72; o = vec3(u * c + o.y * s - .72, o.y * c - u * s, o.z + (front ? 1. : -1.) * .35 * s * max(0., u)); n = vec3(n.x * c + n.y * s, n.y * c - n.x * s, n.z); }
  else if (part > 2.5 && (part < 3.5) == (uHurt.w < 0.)) { float c = cos(uLoose.z), s = sin(uLoose.z), v = o.z + .6, w = o.y + .25; o = vec3(o.x, w * c - v * s - .25, v * c + w * s - .6); n = vec3(n.x, n.y * c - n.z * s, n.z * c + n.y * s); }
  n.x *= uHurt.w; return vec3(o.x * uHurt.w, o.yz);
}`;
/** For pixel shaders. dented(): tilts the surface inside a dent, and says how deep it is there. claws(): four scratches next to each other, here and there. cracks(): webs of cracks in a window, and where pieces of it have fallen out. much: from 0 to 1. */
export const DAMAGE = DENT + `uniform vec3 uLamps;
float some(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
vec3 dented(vec3 p, vec3 n, out float deep){ // both as the car was built
  vec3 q = vec3(p.x * uHurt.w, p.yz), m = vec3(n.x * uHurt.w, n.yz), g = vec3(0.); deep = 0.;
  for (int i = 0; i < ${DENTS.length}; i++) { vec3 d = q - DENT_AT[i].xyz; float a = dent(i, d); deep += a; g -= dot(DENT_WAY[i].xyz, m) * a * 5.2 * d / (DENT_AT[i].w * DENT_AT[i].w); } // a little steeper than it is, so that it can be seen
  m = normalize(m - g + m * dot(g, m)); return vec3(m.x * uHurt.w, m.yz);
}
float claws(vec2 p, float much, float dot1){ // dot1: the size of a pixel
  float v = 0.;
  for (int i = 0; i < 3; i++) {
    vec2 size = vec2(.66, .37), g = p / size + float(i) * vec2(.37, .53) + uHurt.w * 7.3, c = floor(g), q = (fract(g) - .5) * size; float h = some(c + float(i) * 17.3), k = fract(h * 91.7); if (h > much * .62) continue;
    float a = (k - .5) * 1.5 + .35, co = cos(a), si = sin(a); q = vec2(q.x * co + q.y * si, q.y * co - q.x * si); float line = floor(q.y / .03 + 2.); if (line < 0. || line > 3.) continue;
    float away = abs(fract(q.y / .03) - .5) * .03, thick = .0035 * (.7 + .8 * fract(h * 13.7 + line * .37)), long_ = .10 + .05 * fract(h * 7.7 + line * .61), fade = smoothstep(long_, long_ * .55, abs(q.x + (fract(k * 5.1 + line * .29) - .5) * .05));
    v = max(v, smoothstep(thick + dot1, thick * .4, away) * fade * min(1., thick * 2. / dot1));
  }
  return v;
}
vec2 cracks(vec2 x, float much, float dot1){
  vec2 size = vec2(.62, .55), g = x / size + uHurt.w * 3.1, n = floor(g); float line = 0., gone = 0.;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) { // somebody has hit the window in the middle of each web
    vec2 c = n + vec2(i, j), at = c + .5 + (vec2(some(c), some(c + 9.7)) - .5) * .6, d = (x - (at - uHurt.w * 3.1) * size); float h = some(c + 4.4), big = (.16 + .30 * h) * smoothstep(h * .6, h * .6 + .35, much), r = length(d); if (r > big || big < .02) continue;
    float many = 9. + floor(h * 6.), turn = atan(d.y, d.x) / 6.2832 * many + .35 * sin(r * 19. + h * 9.), s = mod(floor(turn), many), side = (.5 - abs(fract(turn) - .5)) * 6.2832 * r / many, far = big * (.55 + .45 * some(c + s)); // lines to all sides
    float ring = pow(r / big, .75) * 6. + .6 * some(c + s + 2.2), k = floor(ring), cross_ = some(c + vec2(s, k)) > .42 ? (.5 - abs(fract(ring) - .5)) * big / 5. : 1., thick = .0016 + .0012 * h;
    float v = max(r < far ? smoothstep(thick + dot1, thick * .5, side) : 0., smoothstep(thick + dot1, thick * .5, cross_) * .8) * min(1., thick * 2.6 / dot1 + .12); line = max(line, v * (1. - .6 * r / big) + .35 * smoothstep(.045, .0, r));
    if (r < big * (.22 + .5 * some(c + s + 7.7)) * smoothstep(.45, 1., much)) gone = 1.;
  }
  return vec2(min(line, 1.), gone);
}
`;

// ---------- the finished models of Low ----------
/** Seven models: 0 is the whole car, 1 to 5 the steps, 6 a burnt wreck. */
export const WRECK = 6, stepOf = (harm: number) => Object.values(STEPS).filter((from) => harm >= from).length;
const HARM = [0, 0.16, 0.36, 0.5, 0.66, 0.9, 0.9], SCRATCH: Vec3 = [0.62, 0.58, 0.53], GROOVE: Vec3 = [0.11, 0.09, 0.08], CRACK: Vec3 = [0.6, 0.66, 0.68];
/** Where a line first meets the model: the place, which way the surface looks, and its colour. */
function meets(m: Mesh, from: Vec3, way: Vec3) {
  let best = 1e9, out: { p: Vec3; n: Vec3; col: number[] } | null = null;
  const P = m.pos, [ox, oy, oz] = from, [wx, wy, wz] = way;
  for (let i = 0; i < P.length; i += 9) {
    const ax = P[i], ay = P[i + 1], az = P[i + 2], ux = P[i + 3] - ax, uy = P[i + 4] - ay, uz = P[i + 5] - az, vx = P[i + 6] - ax, vy = P[i + 7] - ay, vz = P[i + 8] - az, nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, down = wx * nx + wy * ny + wz * nz, far = ((ax - ox) * nx + (ay - oy) * ny + (az - oz) * nz) / down; if (!(far > 0 && far < best)) continue; // most are not in the way
    const [a, b, c] = [0, 3, 6].map((k) => m.pos.slice(i + k, i + k + 3) as Vec3), u = sub(b, a), v = sub(c, a), h = cross(way, v), det = dot(u, h); if (Math.abs(det) < 1e-9) continue;
    const s = sub(from, a), x = dot(s, h) / det, q = cross(s, u), y = dot(way, q) / det, t = dot(v, q) / det; if (x < 0 || y < 0 || x + y > 1 || t < 0 || t >= best) continue;
    const n = norm(cross(u, v)); best = t; out = { p: add(from, mul(way, t)), n: dot(n, way) > 0 ? mul(n, -1) : n, col: m.col.slice((i / 3) * 4, (i / 3) * 4 + 4) };
  }
  return out;
}
/** How far a point is from a line between two others. */
const near = (a: Vec3, b: Vec3, p: Vec3) => { const u = sub(b, a), t = clamp(dot(sub(p, a), u) / Math.max(dot(u, u), 1e-9), 0, 1); return Math.hypot(...sub(p, add(a, mul(u, t)))); };
/** The same simple model, burnt: black with a little rust. */
export function charred(from: Mesh): Mesh {
  const m = new Mesh(); m.pos = [...from.pos]; for (let t = 0; t < m.pos.length / 9; t++) { const k = 15 + ((t * 37) % 11), rust = (t * 53) % 14 < 2 ? 1.9 : 1; for (let i = 0; i < 3; i++) m.col.push(k * 1.1 * rust, k * rust ** 0.4, k * 0.95, 0); } return m;
}
/** A simple model, damaged. The one it is made from stays as it is. */
export function battered(from: Mesh, step: number, side: number): Mesh {
  const m = new Mesh(), h = { harm: HARM[step], side, swing: 0 }, { pos, col } = from, n = pos.length / 9; if (!step) return from;
  // Which triangles belong together: those that share a corner. So a bumper falls down in one piece.
  const at = new Map<string, number>(), up = Array.from({ length: n }, (_, i) => i), top = (i: number): number => (up[i] === i ? i : (up[i] = top(up[i])));
  for (let i = 0; i < n * 3; i++) { const key = pos.slice(i * 3, i * 3 + 3).map((v) => v.toFixed(3)).join(), t = Math.floor(i / 3), o = at.get(key); if (o === undefined) at.set(key, t); else up[top(t)] = top(o); }
  const box = new Map<number, { low: Vec3; high: Vec3 }>(); for (let i = 0; i < n * 3; i++) { const t = top(Math.floor(i / 3)), b = box.get(t) ?? { low: [1e9, 1e9, 1e9] as Vec3, high: [-1e9, -1e9, -1e9] as Vec3 }; box.set(t, b); for (let k = 0; k < 3; k++) { b.low[k] = Math.min(b.low[k], pos[i * 3 + k]); b.high[k] = Math.max(b.high[k], pos[i * 3 + k]); } }
  const dents = DENTS.filter((d) => d.from < h.harm).map(({ at, wide }) => ({ at: [at[0] * side, at[1], at[2]] as Vec3, wide }));
  for (let t = 0; t < n; t++) {
    const b = box.get(top(t))!, part = loosePart(b.low, b.high), c = col.slice(t * 12, t * 12 + 4), lamp = step >= 4 && !c[3] && c[0] > 235 && c[1] > 228 && c[2] > 175 && b.low[2] > 1.7;
    // Big panels in smaller pieces where there is a dent, so that they bend together with what is on them. Every edge decides for itself, so the neighbour gets the same cut and there are no gaps.
    const cut = (q: Vec3[]): void => {
      let most = 0, e = 0; for (let k = 0; k < 3; k++) { const a = q[k], b = q[(k + 1) % 3], l = Math.hypot(...sub(a, b)); if (l > Math.max(most + 1e-6, 0.34) && dents.some((d) => near(a, b, d.at) < d.wide * 1.5)) { most = l; e = k; } }
      if (most) { const i = q[e], j = q[(e + 1) % 3], o = q[(e + 2) % 3], half = mul(add(i, j), 0.5); cut([i, half, o]); cut([half, j, o]); return; }
      const broken = lamp && (q[0][0] + q[1][0] + q[2][0]) * side > 0.75; // one headlight is broken
      for (const p of q) { m.pos.push(...bent(p, part, h)); m.col.push(...(broken ? [30, 30, 30, 0] : c)); }
    };
    cut([0, 3, 6].map((k) => pos.slice(t * 9 + k, t * 9 + k + 3) as Vec3));
  }
  if (step === WRECK) return charred(m);
  /** A thin line on the surface. u: along it. */
  const line = (p: Vec3, n: Vec3, u: Vec3, long: number, wide: number, c: Vec3) => { const v = mul(cross(n, u), wide), o = add(p, mul(n, 0.012)), e = mul(u, long); m.quad(sub(sub(o, e), v), sub(add(o, e), v), add(add(o, e), v), add(sub(o, e), v), c); };
  const look = new Mesh(); look.pos = [...m.pos]; look.col = [...m.col]; // without the lines that are added now
  for (let i = 0; i < 1 + step * 4; i++) { // claw marks on both sides, the bonnet and the back
    const r = (k: number) => { const v = Math.sin(i * 12.9 + k * 78.2) * 43758.5; return v - Math.floor(v); }, z = r(1) * 3.4 - 1.7, s = i % 2 ? side : -side, hit = i % 5 === 3 ? meets(look, [(r(2) - 0.5) * 1.1, 3, 1.1 + r(1) * 0.7], [0, -1, 0]) : i % 5 === 4 ? meets(look, [(r(2) - 0.5) * 1.3, 0.1 + r(1) * 0.3, -4], [0, 0, 1]) : meets(look, [s * 3, r(2) * 0.34 - 0.06, z], [-s, 0, 0]);
    if (!hit || hit.col[3] < 128) continue; const flat: Vec3 = Math.abs(hit.n[1]) > 0.7 ? [1, 0, 0] : [0, 1, 0], x = norm(cross(flat, hit.n)), y = cross(hit.n, x), a = (r(3) - 0.5) * 1.5, u = norm(add(mul(x, Math.cos(a)), mul(y, Math.sin(a)))), w = cross(hit.n, u);
    for (const k of [-1, 0, 1]) line(add(hit.p, mul(w, k * 0.05)), hit.n, u, 0.1 + r(4 + k) * 0.07, 0.009, r(9) < 0.5 ? GROOVE : SCRATCH);
  }
  if (step >= 3) for (const [o, way] of [[[0.28 * side, 0.68, 4], [0, 0, -1]], [[-0.3 * side, 0.62, 4], [0, 0, -1]], [[4 * side, 0.68, 0.1], [-side, 0, 0]], [[-4 * side, 0.7, -0.42], [side, 0, 0]], [[0.1, 0.7, -4], [0, 0, 1]]] as [Vec3, Vec3][]) { // stars in the windows
    const hit = meets(look, o, way); if (!hit || hit.col[3] > 128 || hit.col[2] - hit.col[0] < 6) continue; const x = norm(cross([0, 1, 0], hit.n)), y = cross(hit.n, x);
    for (let i = 0; i < 4; i++) { const a = i * 0.785 + 0.3; line(hit.p, hit.n, add(mul(x, Math.cos(a)), mul(y, Math.sin(a))), 0.1 + (i % 3) * 0.045, 0.006, CRACK); }
  }
  return m;
}
