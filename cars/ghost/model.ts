// Ghost: a low coupe with a long bonnet, wide arches, big rear tyres and a steel bumper for zombies. Our own design, not a real car.
// The side and rear windows are gone, so you can see the roll cage and the only seat.
// Forward is +z, +x is the car's left, and the origin is the middle of the body. The ground is about 0.9 below it.
import { hex, Mesh } from "../../client/graphics/mesh";
import type { Shape } from "../../client/graphics/shape";
import type { Vec3 } from "../../shared/math";
import { around, AXLES, bend, BLACK, bolts, both, CHROME, exhaust, flare, FLAT, flip, GLASS, LAMP, lay, lerpAt, PAINT, PLASTIC, pad, roundLamp, RUSTY, seam, shell, SIDES, sideX, STEEL, TAIL, tube, tyre, use, V, wells, type Body, type CarModel, type Face, type P } from "../parts";

// ---------- the shape, for both models ----------
/** The whole body sits this much lower on its wheels than it is written here. */
const LOW = 0.05;
const BACK = -2.1, FRONT = 2.06, SILL = -0.33, ARCH = { r: 0.56, y: -0.36, n: 2 }, HOLE = [-1.36, 0.36], FLOOR = -0.08; // HOLE: where the cabin is open at the top
const wide = lerpAt([[BACK, 0.86], [-1.8, 0.935], [-1.28, 0.945], [-0.5, 0.88], [0.45, 0.875], [1.32, 0.93], [1.8, 0.92], [FRONT, 0.84]]), belt = lerpAt([[BACK, 0.41], [-1.25, 0.45], [-0.4, 0.4], [0.5, 0.4], [1.3, 0.385], [FRONT, 0.29]]), crown = lerpAt([[BACK, 0.02], [0.4, 0.03], [1.1, 0.06], [FRONT, 0.03]]);
// The cabin at height y: half its width, its windscreen in the middle, how far that bends back at the sides, and its rear window.
const cabin = (y: number) => 0.8 - 0.2 * (Math.max(0, y - 0.4) / 0.48) ** 1.2, screen = (y: number) => 0.5 - (y - 0.4) * 1.28, bow = (y: number) => 0.1 - (y - 0.4) * 0.15, rearZ = (y: number) => -1.46 + (y - 0.42) * 1.32;
/** The two pillars on each side: front edge and back edge, as z and y. Between them the window is open. */
const PILLARS: [P[], P[]][] = [[[0.38, 0.55, 0.72, 0.875].map((y): P => [screen(y) - bow(y), y]), [[0.32, 0.38], [0.15, 0.55], [-0.04, 0.72], [-0.22, 0.875]]], [[[-0.8, 0.38], [-0.77, 0.55], [-0.72, 0.72], [-0.64, 0.875]], [0.38, 0.55, 0.72, 0.875].map((y): P => [rearZ(y), y])]];
/** The painted ghost on the doors, around its own middle: every part has a lower and an upper edge. It floats forwards. */
const SPOOK: [P[], P[]][] = [
  [[[-0.31, -0.2], [-0.26, -0.165], [-0.225, -0.135], [-0.17, -0.235], [-0.115, -0.165], [-0.07, -0.16], [0.005, -0.25], [0.075, -0.17], [0.14, -0.215], [0.2, -0.12]], [[-0.232, -0.02], [-0.205, 0.1], [-0.15, 0.185], [-0.08, 0.235], [0, 0.255], [0.075, 0.24], [0.14, 0.195], [0.185, 0.12], [0.207, 0.02], [0.21, -0.02]]],
  [[[0.16, -0.04], [0.25, 0.01], [0.33, 0.1]], [[0.16, 0.06], [0.23, 0.09], [0.29, 0.15]]], [[[-0.34, 0.08], [-0.27, -0.01], [-0.18, -0.06]], [[-0.3, 0.14], [-0.25, 0.08], [-0.18, 0.05]]],
];
/** A dark edge around it, so it stands out on a white car too. */
const EDGE = SPOOK.map((part) => part.map((side, i) => side.map(([u, v]): P => [u * 1.05, v + (i ? 0.015 : -0.015)])) as [P[], P[]]);
const oval = (x: number, y: number, a: number, b: number): [P[], P[]] => [-1, 1].map((o) => [-1, -0.85, -0.45, 0, 0.45, 0.85, 1].map((k): P => [x + k * a, y + o * b * Math.sqrt(1 - k * k)])) as [P[], P[]];
const FACE = [oval(-0.035, 0.105, 0.032, 0.052), oval(0.09, 0.11, 0.032, 0.052), oval(0.03, -0.01, 0.034, 0.045)], AT: P = [-0.12, 0.09];
const LAMPS: P[] = [[0.64, 0.145], [0.43, 0.145]];

// ---------- the simple model: Low, and shadows far away ----------
/** WHITE with paint 1 turns into the player's colour. */
function plainBody() {
  const m = new Mesh(), WHITE: Vec3 = [1, 1, 1], DARK = hex("#17181a"), TRIM = hex("#2b2c2f"), WINDOW = hex("#38444e"), METAL = hex("#77777a"), RUST = hex("#6b452f"), PALE = hex("#e9e6da"), CAGE = hex("#cfccc0"), GLOW = hex("#fff3cf"), RED = hex("#e0291b"), HARNESS = hex("#b3452a");
  m.xf = (v) => [v[0], v[1] - LOW, v[2]];
  const curve = (c: number) => Array.from({ length: 9 }, (_, i): P => [c - ARCH.r * Math.cos((i / 8) * Math.PI), ARCH.y + ARCH.r * Math.sin((i / 8) * Math.PI)]), low = (y: number) => Math.max(SILL, y);
  const line: P[] = [[BACK, SILL], ...curve(AXLES[1]).map(([z, y]): P => [z, low(y)]), [HOLE[1], SILL], ...curve(AXLES[0]).map(([z, y]): P => [z, low(y)]), [FRONT, SILL]]; line.splice(5, 0, [HOLE[0], low(ARCH.y + Math.sqrt(ARCH.r ** 2 - (HOLE[0] - AXLES[1]) ** 2))]); line.sort((a, b) => a[0] - b[0]);
  for (let i = 1; i < line.length; i++) {
    const [[z, y], [Z, Y]] = [line[i - 1], line[i]], [x, X, h, H] = [wide(z), wide(Z), belt(z), belt(Z)], open = z >= HOLE[0] - 1e-6 && Z <= HOLE[1] + 1e-6;
    for (const s of SIDES) {
      m.quad([s * x, y, z], [s * X, Y, Z], [s * X, H - 0.05, Z], [s * x, h - 0.05, z], WHITE, 1); m.quad([s * x, h - 0.05, z], [s * X, H - 0.05, Z], [s * (X - 0.06), H, Z], [s * (x - 0.06), h, z], WHITE, 1);
      if (!open) m.quad([s * (x - 0.06), h, z], [s * (X - 0.06), H, Z], [0, H + crown(Z), Z], [0, h + crown(z), z], WHITE, 1);
    }
  }
  for (const [z, o] of [[BACK, -1], [FRONT, 1]]) { const x = wide(z), h = belt(z); m.quad([-x, SILL, z], [x, SILL, z], [x, h - 0.05, z], [-x, h - 0.05, z], WHITE, 1); m.quad([-x, h - 0.05, z], [x, h - 0.05, z], [x - 0.06, h, z], [0.06 - x, h, z], WHITE, 1); m.tri([0.06 - x, h, z], [x - 0.06, h, z], [0, h + crown(z), z + o * 0.001], WHITE, 1); }
  m.box(0, -0.2, 0, 0.72, 0.1, 1.9, TRIM); for (const z of AXLES) m.box(0, -0.08, z, 0.6, 0.26, 0.57, DARK); // underbody and the space around the wheels
  for (const s of SIDES) for (const [n, c] of AXLES.entries()) { const w = wide(c), out = w + (n ? 0.145 : 0.12), at = (i: number, r: number, x: number): Vec3 => { const a = -0.12 + (i / 8) * (Math.PI + 0.24); return [s * x, ARCH.y + Math.sin(a) * r, c + Math.cos(a) * r]; }; for (let i = 0; i < 8; i++) { m.quad(at(i, 0.545, out), at(i + 1, 0.545, out), at(i + 1, 0.6, out), at(i, 0.6, out), WHITE, 1); m.quad(at(i, 0.6, out), at(i + 1, 0.6, out), at(i + 1, 0.625, w - 0.03), at(i, 0.625, w - 0.03), WHITE, 1); m.quad(at(i, 0.545, w - 0.1), at(i + 1, 0.545, w - 0.1), at(i + 1, 0.545, out), at(i, 0.545, out), DARK); } } // wide arches
  // The cabin: open at the sides and at the back.
  m.box(0, 0.12, (HOLE[0] + HOLE[1]) / 2, 0.76, 0.2, 0.86, TRIM); m.box(0, 0.36, 0.3, 0.74, 0.05, 0.08, DARK); m.box(0.34, 0.45, -0.4, 0.21, 0.27, 0.05, DARK, 0, [0.15, 0.05, -0.08]); for (const x of [0.27, 0.41]) m.box(x, 0.45, -0.36, 0.022, 0.2, 0.05, HARNESS, 0, [0.022, 0.05, -0.06]);
  const side = (s: number, [z, y]: P, d = 0): Vec3 => [s * (cabin(y) + d), y, z];
  for (const s of SIDES) {
    for (const [a, b] of PILLARS) for (let i = 1; i < a.length; i++) m.quad(side(s, a[i - 1]), side(s, b[i - 1]), side(s, b[i]), side(s, a[i]), WHITE, 1);
    m.quad([s * 0.62, 0.4, -1.45], [s * 0.8, 0.4, -1.45], [s * 0.6, 0.875, -0.86], [s * 0.47, 0.875, -0.86], WHITE, 1); // frame of the rear window
    m.bar([s * 0.55, 0.8, -0.6], [s * 0.7, 0.2, -0.6], 0.03, CAGE); m.bar([s * 0.48, 0.8, -0.66], [s * 0.53, 0.3, -1.26], 0.03, CAGE); m.bar([s * 0.46, 0.79, -0.68], [s * -0.5, 0.33, -1.24], 0.026, CAGE);
  }
  m.bar([-0.55, 0.8, -0.6], [0.55, 0.8, -0.6], 0.03, CAGE);
  for (const [u, U] of [[-1, 0], [0, 1]]) { const p = (k: number, y: number): Vec3 => [k * cabin(y), y, screen(y) - bow(y) * k * k]; m.quad(p(u, 0.39), p(U, 0.39), p(U, 0.852), p(u, 0.852), WINDOW); }
  m.box(0, 0.88, -0.49, 0.605, 0.03, 0.4, WHITE, 1, [0.52, 0.33, -0.02]);
  // Bonnet scoop and rear spoiler.
  m.box(0, 0.47, 1.02, 0.21, 0.08, 0.32, WHITE, 1, [0.17, 0.2, 0.09]); m.box(0, 0.495, 1.325, 0.155, 0.035, 0.012, DARK); m.quad([-0.8, 0.41, -1.84], [0.8, 0.41, -1.84], [0.78, 0.52, -2.15], [-0.78, 0.52, -2.15], WHITE, 1); m.quad([-0.78, 0.52, -2.15], [0.78, 0.52, -2.15], [0.8, 0.36, -2.1], [-0.8, 0.36, -2.1], WHITE, 1); for (const s of SIDES) m.tri([s * 0.8, 0.41, -1.84], [s * 0.78, 0.52, -2.15], [s * 0.8, 0.36, -2.1], WHITE, 1);
  // Front: dark band with four lamps, one of them broken, and the steel bumper.
  m.box(0, 0.145, FRONT + 0.01, 0.74, 0.1, 0.02, DARK); for (const s of SIDES) for (const [x, y] of LAMPS) { const dead = s < 0 && x > 0.5; for (const [r, z, c] of [[0.09, 0.034, METAL], [0.072, 0.04, dead ? DARK : GLOW]] as [number, number, Vec3][]) for (let i = 0; i < 8; i++) { const p = (k: number): Vec3 => [s * x + Math.cos((k * Math.PI) / 4) * r, y + Math.sin((k * Math.PI) / 4) * r, FRONT + z]; m.tri([s * x, y, FRONT + z], p(i), p(i + 1), c); } }
  for (const s of SIDES) { m.quad([0, -0.2, 2.27], [s * 0.6, -0.2, 2.21], [s * 0.6, -0.02, 2.21], [0, -0.02, 2.27], METAL); m.quad([s * 0.6, -0.2, 2.21], [s * 1, -0.2, 1.97], [s * 1, -0.02, 1.97], [s * 0.6, -0.02, 2.21], METAL); m.quad([0, -0.02, 2.27], [s * 0.6, -0.02, 2.21], [s * 0.6, -0.02, 2.06], [0, -0.02, 2.06], METAL); m.tri([s * 0.6, -0.02, 2.21], [s * 1, -0.02, 1.97], [s * 0.6, -0.02, 1.97], METAL); m.bar([s * 0.27, -0.05, 2.23], [s * 0.24, 0.3, 2.2], 0.035, METAL); m.quad([0, -0.2, 2.25], [s * 0.6, -0.2, 2.19], [s * 0.55, -0.44, 1.9], [0, -0.44, 1.94], RUST); }
  m.bar([-0.26, 0.31, 2.2], [0.26, 0.31, 2.2], 0.035, METAL);
  // Back: one wide red light, a bumper, and the exhaust.
  m.box(0, 0.2, BACK - 0.012, 0.79, 0.085, 0.014, DARK); m.box(0, 0.2, BACK - 0.03, 0.75, 0.052, 0.012, RED); m.box(0, -0.12, BACK - 0.09, 0.84, 0.05, 0.05, METAL); m.box(-0.45, -0.36, -1.66, 0.1, 0.08, 0.22, RUST); m.bar([-0.45, -0.36, -1.84], [-0.45, -0.34, -2.26], 0.05, METAL);
  // Sides: doors, steel bar below them, mirrors, and the ghost.
  for (const s of SIDES) {
    const on = ([z, y]: P, d: number): Vec3 => [s * (wide(z) + d), y, z], paint = ([a, b]: [P[], P[]], d: number, c: Vec3) => { for (let i = 1; i < a.length; i++) { const q = [a[i - 1], a[i], b[i], b[i - 1]].map(([u, v]) => on([AT[0] + u, AT[1] + v], d)) as [Vec3, Vec3, Vec3, Vec3]; m.quad(...q, c); } };
    for (const z of [0.44, -0.67]) m.box(s * (wide(z) + 0.001), 0.04, z, 0.006, 0.32, 0.006, DARK); m.bar([s * 0.93, -0.35, -0.66], [s * 0.93, -0.35, 0.7], 0.045, METAL); m.box(s * 0.92, 0.47, 0.28, 0.075, 0.045, 0.04, DARK);
    for (const p of EDGE) paint(p, 0.01, DARK); for (const p of SPOOK) paint(p, 0.016, PALE); for (const p of FACE) paint(p, 0.024, DARK);
  }
  return m;
}
/** x: how far to the outside. w: half as wide as the tyre. */
function plainRound(r: number, w: number, x: number) {
  const m = new Mesh(), TYRE = hex("#242224"), DARK = hex("#17181a"), PALE = hex("#cfc9b8"), on = (X: number, a: number, q: number, t = 0): Vec3 => [X, Math.cos(a) * q - Math.sin(a) * t, Math.sin(a) * q + Math.cos(a) * t]; m.tubeX(x - w, x + w, 0, 0, r, 16, TYRE, DARK);
  for (const X of [x - w - 0.005, x + w + 0.005]) { for (let i = 0; i < 16; i++) { const a = (i / 8) * Math.PI, c = ((i + 1) / 8) * Math.PI; m.quad(on(X, a, 0.225), on(X, c, 0.225), on(X, c, 0.27), on(X, a, 0.27), PALE); } for (let i = 0; i < 5; i++) { const a = (i / 2.5) * Math.PI; m.quad(on(X, a, 0.02, -0.04), on(X, a, 0.02, 0.04), on(X, a, 0.24, 0.032), on(X, a, 0.24, -0.032), PALE); } }
  return m;
}

// ---------- the detailed model: Medium and High ----------
const CREAM = V(0.86, 0.83, 0.74), GREY = V(0.17, 0.17, 0.18), DULL = V(0.92, 0.92, 0.92);
/** Pale steel wheels with five broad spokes. The wider the tyre, the deeper they sit in it. */
function round(m: Shape, r: number, w: number, x: number, lugs: number) {
  const old = m.xf; m.xf = (v) => old(V(v[0] + x, v[1], v[2])); const face = w - 0.07;
  tyre(m, r, w, 0.262, lugs, 0.025); use(m, BLACK); for (const [X, o] of [[-w * 0.8, 1], [face - 0.1, -1]]) m.lathe([[X, 0.262], [X, 0]], 18, V(o, 0, 0));
  use(m, CHROME, V(0.85, 0.84, 0.82)); m.lathe([[face - 0.05, 0.236], [w - 0.03, 0.25], [w * 0.98, 0.262], [w * 1.0, 0.274], [w * 0.92, 0.28]], 28, (p) => V(0, p[1] * 1.3, p[2] * 1.3), 0.7); // shiny lip
  use(m, FLAT, CREAM); m.lathe([[face - 0.05, 0.24], [face - 0.02, 0.238], [face - 0.012, 0.212], [face - 0.05, 0.2]], 28, V(-1, 0, 0), 0.7);
  around(m, 5, () => m.skin([[-0.07, -0.05], [-0.05, 0], [0, 0.008], [0.05, 0], [0.07, -0.05]].map(([k, d]) => [0.055, 0.12, 0.222].map((q, i) => V(face + d - [0, 0.006, 0.014][i], q, k * [0.62, 0.72, 1][i]))), V(-1, 0.14, 0), 0.6));
  m.lathe([[face - 0.05, 0.085], [face + 0.012, 0.078], [face + 0.016, 0.05]], 18, V(-1, 0, 0), 0.7); use(m, STEEL); m.lathe([[face + 0.01, 0.045], [face + 0.036, 0.04], [face + 0.042, 0]], 14, V(-1, 0, 0), 0.7); for (let i = 0; i < 5; i++) { const a = i * 1.2566 + 0.63, y = Math.cos(a) * 0.063, z = Math.sin(a) * 0.063; m.tube([V(face + 0.01, y, z), V(face + 0.026, y, z)], [0.01, 0.008], 6, () => 0, true); }
  m.xf = old;
}

function body(m: Shape) {
  const old = m.xf, vert = m.vert.bind(m); m.xf = (v) => old(V(v[0], v[1] - LOW, v[2]));
  m.vert = (p, n, u, v, worn = 0) => vert(p, n, u, v, worn * 0.7); // a little less rust at the edges than on Old Buggy
  const b: Body = { z0: BACK, z1: FRONT, sill: SILL, round: 0.05, bulge: 0.035, cuts: HOLE, arch: ARCH, wide, belt, top: (z) => { const w = wide(z), h = belt(z), c = crown(z); return z > HOLE[0] && z < HOLE[1] ? [[0.775, h - 0.004], [0.765, h - 0.03], [0.76, FLOOR], [0, FLOOR]] : [[w * 0.8, h + c * 0.45], [w * 0.5, h + c * 0.75], [w * 0.42, h + c], [0, h + c]]; } };
  use(m, PAINT, DULL); shell(m, b); wells(m, b); use(m, PAINT, DULL); flare(m, b, 0.12, 0.05, [AXLES[0]]); flare(m, b, 0.145, 0.055, [AXLES[1]]);
  // Surfaces to put things on. nose and tail: x and y. flank: z and y. door, glass and rear lie on the cabin.
  const end = (y: number, z: number) => sideX(b, y, z) - 0.045, nose: Face = (x, y, d) => V(x, y, FRONT + 0.035 * (1 - (x / end(y, FRONT)) ** 2) + d), tail: Face = (x, y, d) => V(x, y, BACK - 0.035 * (1 - (x / end(y, BACK)) ** 2) - d), flank = (s: number): Face => (z, y, d) => V(s * (sideX(b, y, z) + d), y, z);
  const door = (s: number): Face => (z, y, d) => V(s * (cabin(y) + d), y, z), glass: Face = (x, y, d) => V(x, y + d * 0.79, screen(y) - bow(y) * (x / cabin(y)) ** 2 + d * 0.61), rear: Face = (x, y, d) => V(x, y + d * 0.6, rearZ(y) - d * 0.8), deck = (x: number, z: number) => belt(z) + crown(z) * Math.max(0, 1 - Math.max(0, Math.abs(x) / wide(z) - 0.42) * 1.25);

  // The cabin. Dark inside, with a painted frame, a windscreen and nothing in the other windows.
  use(m, FLAT, GREY); for (const s of SIDES) m.quad(V(s * 0.757, FLOOR, HOLE[0]), V(s * 0.757, FLOOR, HOLE[1]), V(s * 0.762, 0.37, HOLE[1]), V(s * 0.762, 0.37, HOLE[0])); m.quad(V(-0.76, FLOOR + 0.004, HOLE[0]), V(0.76, FLOOR + 0.004, HOLE[0]), V(0.76, FLOOR + 0.004, HOLE[1]), V(-0.76, FLOOR + 0.004, HOLE[1])); for (const z of [HOLE[0] + 0.004, HOLE[1] - 0.004]) m.quad(V(-0.76, FLOOR, z), V(0.76, FLOOR, z), V(0.76, 0.37, z), V(-0.76, 0.37, z));
  for (const s of SIDES) {
    use(m, PAINT, DULL); for (const [a, c] of PILLARS) lay(m, door(s), a, c, 0.01, 3, 0.035);
    lay(m, rear, [[s * 0.64, 0.38], [s * 0.56, 0.62], [s * 0.47, 0.875]], [[s * 0.808, 0.38], [s * 0.735, 0.62], [s * 0.606, 0.875]], 0.008, 1, 0.03);
    tube(m, [0.39, 0.5, 0.62, 0.75, 0.872].map((y) => V(s * (cabin(y) - 0.004), y, rearZ(y) + 0.004)), 0.017, 7); // the edge between them
  }
  use(m, PAINT, DULL); pad(m, 0.61, -0.89, -0.09, 0.89, 0.028, 0.035); use(m, BLACK); m.quad(V(-0.58, 0.848, -0.86), V(0.58, 0.848, -0.86), V(0.58, 0.848, -0.12), V(-0.58, 0.848, -0.12));
  lay(m, glass, both([[0, 0.395], [0.77, 0.395]]), both([[0, 0.865], [0.585, 0.865]]), 0.004, 4); use(m, GLASS); lay(m, glass, both([[0, 0.425], [0.725, 0.425]]), both([[0, 0.845], [0.56, 0.845]]), 0.009, 4, 0); use(m, PLASTIC); for (const x of [-0.5, 0.06]) tube(m, [glass(x, 0.41, 0.02), glass(x + 0.42, 0.445, 0.018)], 0.009, 5);
  // Roll cage: a hoop behind the seat, legs along the windscreen, and a cross in the rear window.
  use(m, FLAT, CREAM); const pipe = (p: Vec3[], r = 0.022) => tube(m, bend(p, 0.1), r, 6); pipe([V(0.7, FLOOR, -0.6), V(0.69, 0.4, -0.6), V(0.545, 0.81, -0.6), V(-0.545, 0.81, -0.6), V(-0.69, 0.4, -0.6), V(-0.7, FLOOR, -0.6)], 0.025); pipe([V(-0.5, 0.79, -0.6), V(0.69, 0.02, -0.6)]);
  for (const s of SIDES) { pipe([V(s * 0.53, 0.81, -0.6), V(s * 0.53, 0.81, -0.2), V(s * 0.69, 0.4, 0.27), V(s * 0.7, FLOOR, 0.28)]); pipe([V(s * 0.5, 0.8, -0.62), V(s * 0.57, 0.27, -1.3)]); pipe([V(s * 0.49, 0.78, -0.645), V(s * -0.545, 0.31, -1.25)], 0.019); m.box(s * 0.58, 0.25, -1.3, 0.06, 0.012, 0.05, 0.006); }
  // The seat with its belts, the dashboard and the steering wheel.
  use(m, FLAT, V(0.13, 0.13, 0.14)); m.box(0.34, 0.33, -0.42, 0.235, 0.3, 0.055, 0.04, [0.175, 0.045, -0.09]); m.box(0.34, 0.665, -0.525, 0.12, 0.085, 0.04, 0.035); m.box(0.34, 0.03, -0.18, 0.235, 0.08, 0.25, 0.05); for (const d of [-1, 1]) { m.box(0.34 + d * 0.22, 0.36, -0.39, 0.03, 0.22, 0.09, 0.025, [0.025, 0.06, -0.07]); m.box(0.34 + d * 0.225, 0.1, -0.18, 0.03, 0.09, 0.23, 0.025); }
  use(m, FLAT, V(0.72, 0.2, 0.09)); for (const d of [-0.075, 0.075]) m.box(0.34 + d, 0.36, -0.365, 0.026, 0.25, 0.008, 0.003, [0.026, 0.008, -0.08]); use(m, BLACK); m.box(0, 0.33, 0.27, 0.75, 0.07, 0.08, 0.03); use(m, PLASTIC); const ring = Array.from({ length: 17 }, (_, i) => { const a = (i / 8) * Math.PI; return V(0.34 + 0.155 * Math.cos(a), 0.43 + 0.145 * Math.sin(a), 0.1 + 0.055 * Math.sin(a)); }); m.tube(ring, ring.map(() => 0.015), 6); tube(m, [V(0.34, 0.43, 0.1), V(0.34, 0.36, 0.25)], 0.02, 6); for (const a of [0.2, 2.94, 4.71]) tube(m, [V(0.34, 0.43, 0.1), V(0.34 + 0.15 * Math.cos(a), 0.43 + 0.14 * Math.sin(a), 0.1 + 0.053 * Math.sin(a))], 0.011, 5);

  // Bonnet: its gaps, pins, and the scoop with a dark mouth.
  for (const s of SIDES) seam(m, [1.97, 1.7, 1.4, 1.1, 0.8, 0.56].map((z) => V(s * wide(z) * 0.79, deck(wide(z) * 0.79, z) + 0.001, z)), 0.004); seam(m, [-0.72, -0.35, 0, 0.35, 0.72].map((x) => V(x, deck(x, 0.56) + 0.002, 0.56)), 0.004);
  const scoop = [0.66, 0.72, 0.84, 1, 1.18, 1.33], tall = (z: number) => 0.012 + 0.115 * Math.min(1, (z - 0.66) / 0.42) ** 0.8, half = (z: number) => 0.17 + 0.05 * Math.min(1, (z - 0.66) / 0.5), cut = (z: number, k: number, t = 0): Vec3[] => { const w = half(z), y = deck(0, z) - 0.012, h = tall(z) + 0.012; return ([[-1.12, 0], [-1, h * 0.55], [-0.93, h * 0.86], [-0.8, h], [0.8, h], [0.93, h * 0.86], [1, h * 0.55], [1.12, 0]] as P[]).map(([u, v]) => V(u * w * k, y + v * k + t, z)); };
  use(m, PAINT, DULL); m.skin(scoop.map((z) => cut(z, 1)), V(0, 0.2, 1), 0.7); m.skin([cut(1.33, 1), cut(1.345, 0.96, 0.002), cut(1.33, 0.86, 0.008)], V(0, 0.46, 1), 0.7); use(m, BLACK); m.skin([cut(1.325, 0.88, 0.007), cut(1.2, 0.7, 0.01)], V(0, 0.46, 2)); m.quad(V(-0.17, 0.44, 1.25), V(0.17, 0.44, 1.25), V(0.17, 0.545, 1.25), V(-0.17, 0.545, 1.25)); use(m, STEEL); for (const x of [-0.09, 0, 0.09]) m.box(x, 0.495, 1.3, 0.006, 0.05, 0.01, 0.003); bolts(m, SIDES.flatMap((s) => [0.85, 1.2].map((z) => V(s * half(z) * 1.18, deck(0, z) - 0.002, z))), 0.011);
  use(m, CHROME); for (const s of SIDES) { m.box(s * 0.5, deck(0.5, 1.88) + 0.004, 1.88, 0.032, 0.005, 0.032, 0.004); m.box(s * 0.5, deck(0.5, 1.88) + 0.018, 1.88, 0.008, 0.02, 0.008, 0.004); }
  // Boot lid and spoiler: one low lip across the back.
  for (const s of SIDES) seam(m, [-1.55, -1.7, -1.86].map((z) => V(s * 0.66, deck(0.66, z) + 0.001, z)), 0.004); seam(m, [-0.66, -0.3, 0.3, 0.66].map((x) => V(x, deck(x, -1.55) + 0.002, -1.55)), 0.004);
  use(m, PAINT, DULL); m.skin([-0.815, -0.81, -0.77, -0.7, -0.35, 0, 0.35, 0.7, 0.77, 0.81, 0.815].map((x) => { const a = Math.abs(x), k = a > 0.812 ? 0 : a > 0.8 ? 0.35 : a > 0.75 ? 0.85 : 1; return ([[-1.8, 0.413], [-1.92, 0.434], [-2.04, 0.48], [-2.13, 0.525], [-2.147, 0.529], [-2.152, 0.515], [-2.125, 0.45], [-2.1, 0.36]] as P[]).map(([z, y]) => V(x, 0.415 + (y - 0.415) * k, z)); }), (p) => V(p[0] * 0.9, 0.4, -1.98), 0.75);

  // Front: a dark band with four round lamps. The one on the right outside is broken.
  use(m, BLACK); lay(m, nose, both([[0, 0.045], [0.72, 0.045]]), both([[0, 0.235], [0.72, 0.235]]), 0.006); lay(m, nose, both([[0, -0.25], [0.5, -0.25]]), both([[0, -0.03], [0.56, -0.03]]), 0.006); use(m, PLASTIC); for (const y of [0.09, 0.145, 0.2]) lay(m, nose, both([[0, y - 0.007], [0.33, y - 0.007]]), both([[0, y + 0.007], [0.33, y + 0.007]]), 0.02);
  use(m, PAINT, DULL); lay(m, nose, both([[0, 0.228], [0.74, 0.225]]), both([[0, 0.268], [0.75, 0.262]]), 0.032, 1); lay(m, nose, both([[0, 0.012], [0.74, 0.014]]), both([[0, 0.05], [0.73, 0.05]]), 0.022, 1);
  for (const s of SIDES) for (const [x, y] of LAMPS) {
    const at = nose(s * x, y, 0.03), dead = s < 0 && x > 0.5; roundLamp(m, at, 0.08, 1, dead ? BLACK : LAMP, dead ? RUSTY : CHROME); if (!dead) continue;
    use(m, GLASS, V(0, 0, 0)); for (const [a, c, r] of [[0.3, 1.1, 0.03], [1.5, 2.1, 0.045], [2.9, 3.9, 0.025], [4.6, 5.3, 0.04]]) { const p = (q: number, k: number, d: number) => V(at[0] + Math.cos(q) * k, at[1] + Math.sin(q) * k, at[2] + d); m.quad(p(a, 0.078, 0.03), p(c, 0.078, 0.03), p((a + c) / 2 + 0.1, r, 0.048), p((a + c) / 2 - 0.1, r, 0.048)); }
    use(m, FLAT, V(0.7, 0.12, 0.08)); tube(m, [V(at[0], at[1], at[2] + 0.03), V(at[0] + 0.02, at[1] - 0.05, at[2] + 0.07), V(at[0] + 0.005, at[1] - 0.12, at[2] + 0.05)], 0.006, 5); // a loose wire
  }
  // The steel bumper: a beam that runs around the corners, a hoop between the lamps, bars like a cow catcher, and a plate under the engine.
  const beam = (x: number) => 2.27 - 0.06 * Math.min(1, Math.abs(x) / 0.6) ** 2 - Math.max(0, Math.abs(x) - 0.6) * 0.6, xs = [-1.01, -1, -0.82, -0.62, -0.58, -0.3, 0, 0.3, 0.58, 0.62, 0.82, 1, 1.01];
  use(m, STEEL, V(0.8, 0.8, 0.82)); m.skin(xs.map((x) => { const z = beam(x), e = Math.abs(x) > 1.005 ? 0.4 : 1; return ([[-0.09, 0.07], [-0.02, 0.088], [0, 0.07], [0, -0.07], [-0.02, -0.088], [-0.09, -0.07], [-0.09, 0.07]] as P[]).map(([d, y]) => V(x, -0.11 + y * e, z + d)); }), (p) => V(p[0], -0.11, beam(p[0]) - 0.05), 0.75);
  const bar = (p: Vec3[], r = 0.03) => tube(m, bend(p, 0.12), r, 8); bar([V(-0.27, -0.06, 2.22), V(-0.25, 0.32, 2.2), V(0.25, 0.32, 2.2), V(0.27, -0.06, 2.22)], 0.032); bar([V(-0.26, 0.13, 2.21), V(0.26, 0.13, 2.21)], 0.02); for (const s of SIDES) { bar([V(s * 0.27, -0.03, 2.2), V(s * 0.4, 0.02, 2.02)], 0.024); bar([V(s * 0.62, -0.1, 2.16), V(s * 0.6, -0.12, 1.9)], 0.03); }
  use(m, RUSTY); for (let i = -4; i <= 4; i++) { const x = i * 0.155; tube(m, [V(x, -0.17, beam(x) - 0.03), V(x * 0.93, -0.42, 1.98)], 0.02, 6); } bar([V(-0.66, -0.42, 1.96), V(0.66, -0.42, 1.96)], 0.026); use(m, STEEL, V(0.62, 0.6, 0.58)); m.box(0, -0.4, 1.72, 0.6, 0.012, 0.26, 0.008);
  use(m, STEEL, V(0.6, 0.6, 0.6)); bolts(m, SIDES.flatMap((s) => [0.1, 0.45, 0.82].map((x) => V(s * x, -0.11, beam(x) + 0.004))), 0.018);

  // Back: one wide red light, the bumper, a small plate, and the exhaust.
  use(m, PLASTIC); lay(m, tail, both([[0, 0.115], [0.77, 0.115]]), both([[0, 0.285], [0.77, 0.285]]), 0.014, 1); use(m, TAIL); lay(m, tail, both([[0, 0.148], [0.735, 0.148]]), both([[0, 0.252], [0.735, 0.252]]), 0.026, 1);
  use(m, BLACK); lay(m, tail, both([[0, -0.27], [0.6, -0.27]]), both([[0, -0.2], [0.66, -0.2]]), 0.006); use(m, STEEL, V(0.8, 0.8, 0.82)); m.skin([-0.9, -0.89, -0.7, -0.35, 0, 0.35, 0.7, 0.89, 0.9].map((x) => { const z = -2.2 + 0.06 * (x / 0.9) ** 2, e = Math.abs(x) > 0.895 ? 0.4 : 1; return ([[0.07, 0.045], [0.015, 0.055], [0, 0.04], [0, -0.04], [0.015, -0.055], [0.07, -0.045], [0.07, 0.045]] as P[]).map(([d, y]) => V(x, -0.12 + y * e, z + d)); }), (p) => V(p[0], -0.12, -2.14), 0.75); for (const s of SIDES) tube(m, [V(s * 0.5, -0.12, -2.02), V(s * 0.5, -0.12, -2.16)], 0.035, 8);
  use(m, FLAT, V(0.8, 0.77, 0.68)); m.box(0.32, 0.005, BACK - 0.045, 0.15, 0.055, 0.006, 0.004); use(m, BLACK); for (const p of FACE) lay(m, (u, v, d) => V(0.31 + u * 0.7, v * 0.45 - 0.017, BACK - 0.052 - d), ...p, 0.002, 1, 0);
  exhaust(m, -0.45, -0.34, -1.42);

  // Sides: doors, a steel bar below them, bolts on the arches, mirrors, old damage, and the ghost.
  for (const s of SIDES) {
    const on = flank(s), path = (p: P[]) => seam(m, p.map(([z, y]) => on(z, y, 0.001)), 0.004);
    path([[0.43, 0.36], [0.445, 0.15], [0.44, -0.05], [0.41, -0.28]]); path([[-0.66, 0.36], [-0.67, 0.2], [-0.65, 0.05], [-0.6, -0.1], [-0.56, -0.28]]); path([[0.41, -0.28], [0.1, -0.285], [-0.3, -0.285], [-0.56, -0.28]]);
    use(m, CHROME, V(0.8, 0.8, 0.8)); m.box(s * (sideX(b, 0.3, -0.53) + 0.018), 0.3, -0.53, 0.009, 0.012, 0.075, 0.006); for (const d of [-0.06, 0.06]) m.box(s * (sideX(b, 0.3, -0.53) + 0.005), 0.3, -0.53 + d, 0.014, 0.014, 0.014, 0.006);
    use(m, STEEL, V(0.8, 0.8, 0.82)); tube(m, bend([V(s * 0.8, -0.32, 0.72), V(s * 0.93, -0.36, 0.66), V(s * 0.93, -0.36, -0.62), V(s * 0.8, -0.32, -0.68)], 0.08), 0.034, 9); use(m, STEEL); for (const [n, c] of AXLES.entries()) bolts(m, [0.45, 1.2, 1.94, 2.69].map((a) => { const r = ARCH.r + 0.09, y = ARCH.y + Math.sin(a) * r, z = c + Math.cos(a) * r; return V(s * (sideX(b, y, z) + (n ? 0.004 : 0.003)), y, z); }), 0.012);
    use(m, PLASTIC); m.box(s * 0.92, 0.475, 0.28, 0.07, 0.042, 0.038, 0.025, [0.062, 0.03, -0.008]); tube(m, [V(s * 0.8, 0.4, 0.29), V(s * 0.88, 0.45, 0.28)], 0.014, 6); use(m, CHROME); m.box(s * 0.925, 0.475, 0.241, 0.055, 0.03, 0.003, 0.002); use(m, BLACK); for (let i = 0; i < 3; i++) lay(m, on, [[0.6 - i * 0.05, 0.06], [0.625 - i * 0.05, 0.06]], [[0.565 - i * 0.05, 0.24], [0.59 - i * 0.05, 0.24]], 0.005); // vents behind the front wheel
    use(m, RUSTY); lay(m, on, [[-0.56, -0.326], [-0.2, -0.326], [0.1, -0.326], [0.42, -0.326]], [[-0.55, -0.303], [-0.2, -0.31], [0.1, -0.295], [0.42, -0.307]], 0.004); if (s < 0) lay(m, on, [[-2.03, -0.02], [-1.99, -0.08], [-1.95, -0.05], [-1.9, -0.11], [-1.86, -0.05]], [[-2.03, 0.02], [-1.995, 0.09], [-1.95, 0.05], [-1.91, 0.13], [-1.86, 0]], 0.003); use(m, FLAT, V(0.42, 0.4, 0.38)); if (s > 0) lay(m, on, [[-2.03, -0.1], [-1.98, -0.15], [-1.94, -0.12], [-1.9, -0.17], [-1.86, -0.1]], [[-2.03, -0.04], [-1.98, 0.06], [-1.94, 0.02], [-1.9, 0.05], [-1.86, -0.05]], 0.003); // rust, and filler that nobody painted
    const door2: Face = (u, v, d) => on(AT[0] + u, AT[1] + v, d); use(m, BLACK); for (const p of EDGE) lay(m, door2, ...p, 0.003, 1, 0); use(m, FLAT, V(0.93, 0.92, 0.86)); for (const p of SPOOK) lay(m, door2, ...p, 0.007, 2, 0); for (const [u, v, l] of [[-0.171, -0.222, 0.07], [0.005, -0.236, 0.09], [0.14, -0.202, 0.05]]) lay(m, door2, [[u - 0.004, v - l], [u + 0.004, v - l]], [[u - 0.009, v], [u + 0.009, v]], 0.006, 1, 0); use(m, BLACK); for (const p of FACE) lay(m, door2, ...p, 0.01, 1, 0); // the ghost, with paint that ran down
  }
}

export default {
  wheelRadius: 0.45, plainBody, plainWheel: () => plainRound(0.45, 0.145, 0), body, wheel: (m) => round(m, 0.45, 0.145, 0, 16),
  rear: { wheelRadius: 0.49, plainWheel: () => plainRound(0.49, 0.195, -0.035), wheel: (m) => round(m, 0.49, 0.195, -0.035, 18) },
} satisfies CarModel;
