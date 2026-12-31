// Toyota Hilux: a pickup with four doors, black wheel arches, big tyres and an open bed.
// Built by hand after the 3D model "TOYOTA HILUX 2026" by GARAGISTA (licence CC BY 4.0), much simpler and shorter:
// https://sketchfab.com/3d-models/toyota-hilux-2026-61916ef235504a2c8945ed1c2bf8c12b
// Forward is +z, +x is the car's left, and the origin is the middle of the body. The ground is about 0.9 below it.
import { hex, Mesh } from "../../client/graphics/mesh";
import type { Shape } from "../../client/graphics/shape";
import { add, mul, norm, type Vec3 } from "../../shared/math";
import { arches, around, AXLES, BLACK, CHROME, exhaust, FLAT, GLASS, LAMP, lerpAt, PAINT, PLASTIC, seam, shell, SIDES, sideX, STEEL, TAIL, tube, tyre, use, V, wells, type Body, type CarModel } from "../parts";

type P = [number, number];

// ---------- for both models ----------
/** The whole body sits this much lower on its wheels than it is written here. */
const LOW = 0.06;
/** Letters made of lines, in a box that is 1 high. The number is how wide a letter is. */
const LINES: Record<string, [number, P[][]]> = {
  T: [0.8, [[[0, 1], [0.8, 1]], [[0.4, 1], [0.4, 0]]]], Y: [0.86, [[[0, 1], [0.43, 0.46], [0.86, 1]], [[0.43, 0.46], [0.43, 0]]]], A: [0.92, [[[0, 0], [0.46, 1], [0.92, 0]], [[0.2, 0.28], [0.72, 0.28]]]],
  O: [1, [Array.from({ length: 13 }, (_, i): P => [0.5 + 0.5 * Math.sin((i * Math.PI) / 6), 0.5 + 0.5 * Math.cos((i * Math.PI) / 6)])]], H: [0.85, [[[0, 0], [0, 1]], [[0.85, 0], [0.85, 1]], [[0, 0.5], [0.85, 0.5]]]], I: [0, [[[0, 0], [0, 1]]]],
  L: [0.7, [[[0, 1], [0, 0], [0.7, 0]]]], U: [0.85, [[[0, 1], [0, 0.2], [0.2, 0], [0.65, 0], [0.85, 0.2], [0.85, 1]]]], X: [0.95, [[[0, 0], [0.95, 1]], [[0, 1], [0.95, 0]]]],
};
/** Writes a word with flat strokes. put gets the four corners of each stroke: how far to the reader's right and how far up from the middle of the word. */
function write(word: string, high: number, gap: number, thick: number, put: (q: P[]) => void) {
  const size = high - thick, h = thick / 2; let x = -([...word].reduce((s, c) => s + LINES[c][0] * size + thick, 0) + gap * (word.length - 1)) / 2;
  for (const c of word) {
    for (const line of LINES[c][1]) for (let i = 1; i < line.length; i++) {
      const [a, b] = [line[i - 1], line[i]].map(([u, v]): P => [x + h + u * size, (v - 0.5) * size]), l = Math.hypot(b[0] - a[0], b[1] - a[1]), dx = ((b[0] - a[0]) / l) * h, dy = ((b[1] - a[1]) / l) * h;
      put([[a[0] - dx + dy, a[1] - dy - dx], [b[0] + dx + dy, b[1] + dy - dx], [b[0] + dx - dy, b[1] + dy + dx], [a[0] - dx - dy, a[1] - dy + dx]]);
    }
    x += LINES[c][0] * size + thick + gap;
  }
}

// ---------- the simple model: Low, and shadows far away ----------
/** WHITE with paint 1 turns into the player's colour. */
function plainBody() {
  const m = new Mesh(), WHITE: Vec3 = [1, 1, 1], TRIM = hex("#2b2c2f"), DARK = hex("#17181a"), GLASS = hex("#38444e"), STEEL = hex("#6d6e70"), SILVER = hex("#c9ccd0"), GLOW = hex("#fbfdff"), TAIL = hex("#d92a1c"), RUST = hex("#5f4031");
  m.xf = (v) => [v[0], v[1] - LOW, v[2]];
  /** A block that gets narrower to the front. plan: half its width, how far forward, and its height there. */
  const block = (plan: Vec3[], low: number) => plan.forEach(([x, z, y], i) => {
    if (!i) return m.quad([-x, low, z], [x, low, z], [x, y, z], [-x, y, z], WHITE, 1); const [X, Z, Y] = plan[i - 1];
    m.quad([-X, Y, Z], [X, Y, Z], [x, y, z], [-x, y, z], WHITE, 1); for (const s of SIDES) m.quad([s * X, low, Z], [s * x, low, z], [s * x, y, z], [s * X, Y, Z], WHITE, 1);
  });
  const corner = (s: number, x: number, y: number, d = 0.008): Vec3 => [s * (x + d * 0.7), y, 2.14 - Math.max(0, x - 0.57) * 0.96 + d]; // a point on the slanted corner beside the grille
  m.box(0, -0.2, 0, 0.7, 0.14, 1.95, TRIM); for (const z of AXLES) m.box(0, 0.02, z, 0.55, 0.16, 0.6, DARK); // underbody
  block([[0.57, 2.14, 0.385], [0.84, 1.88, 0.46], [0.93, 1.72, 0.5], [0.93, 1.2, 0.545], [0.93, 0.74, 0.56]], 0.16); block([[0.57, 2.14, 0.17], [0.84, 1.88, 0.17], [0.84, 1.8, 0.17]], -0.29); // bonnet and front
  m.box(0, 0.12, -0.06, 0.92, 0.42, 0.8, WHITE, 1, [0.88, 0.8, 0]); for (const z of [0.745, -0.865]) m.box(0, -0.08, z, 0.91, 0.22, 0.006, DARK); // doors
  m.box(0, 0.765, 0.07, 0.83, 0.245, 0.93, GLASS, 0, [0.64, 0.62, -0.26]);      // windows
  m.box(0, 1.04, -0.19, 0.645, 0.03, 0.63, WHITE, 1, [0.56, 0.54, -0.02]); m.box(0, 1.11, -0.6, 0.025, 0.045, 0.1, DARK, 0, [0.006, 0.04, -0.035]); // roof and aerial
  m.quad([-0.8, 0.53, -0.874], [0.8, 0.53, -0.874], [0.77, 0.64, -0.866], [-0.77, 0.64, -0.866], WHITE, 1);
  m.box(0, 0.15, -1.5, 0.8, 0.02, 0.62, DARK); m.box(0, 0.36, -0.87, 0.8, 0.2, 0.02, DARK); m.box(0, 0.36, -2.07, 0.8, 0.2, 0.01, DARK); m.box(0, 0.27, -2.12, 0.86, 0.305, 0.04, WHITE, 1); // bed and tailgate
  for (const s of SIDES) {
    m.quad([s * 0.838, 0.53, 0.99], [s * 0.838, 0.53, 0.86], [s * 0.648, 1.012, 0.36], [s * 0.648, 1.012, 0.44], WHITE, 1); m.quad([s * 0.838, 0.53, 0.995], [s * 0.75, 0.53, 1.006], [s * 0.585, 1.012, 0.446], [s * 0.65, 1.012, 0.44], WHITE, 1); // pillars beside the windscreen
    m.quad([s * 0.84, 0.53, 0.05], [s * 0.84, 0.53, -0.07], [s * 0.65, 1.012, -0.07], [s * 0.65, 1.012, 0.05], DARK); m.quad([s * 0.838, 0.53, -0.87], [s * 0.838, 0.53, -0.58], [s * 0.648, 1.012, -0.7], [s * 0.648, 1.012, -0.832], WHITE, 1); m.quad([s * 0.835, 0.53, -0.873], [s * 0.7, 0.53, -0.873], [s * 0.59, 1.012, -0.832], [s * 0.65, 1.012, -0.832], WHITE, 1);
    m.box(s * 0.865, 0.36, -1.5, 0.07, 0.215, 0.65, WHITE, 1); m.box(s * 0.865, 0.06, -2.0, 0.07, 0.12, 0.15, WHITE, 1); m.box(s * 0.79, 0.35, -1.5, 0.008, 0.2, 0.6, DARK); // sides of the bed
    m.box(s * 0.95, -0.37, 0.02, 0.1, 0.028, 0.69, DARK); for (const [z, y] of [[0.14, 0.4], [-0.6, 0.42]]) m.box(s * 0.905, y, z, 0.012, 0.018, 0.1, DARK); // side step and door handles
    for (const z of [0.7, -0.01]) m.box(s * 0.905, 0.12, z, 0.008, 0.39, 0.005, DARK); write("HILUX", 0.05, 0.012, 0.014, (q) => m.quad(...(q.map(([u, v]) => [s * 0.908, 0.35 + v, 0.52 - s * u * 1.3]) as [Vec3, Vec3, Vec3, Vec3]), DARK));
    m.box(s * 0.98, 0.605, 0.7, 0.095, 0.06, 0.055, DARK, 0, [0.08, 0.04, -0.01]); m.box(s * 0.98, 0.575, 0.76, 0.075, 0.01, 0.006, SILVER); m.box(s * 0.98, 0.61, 0.64, 0.075, 0.045, 0.006, STEEL); // mirrors
    // headlight, three-cornered vent, black corner and fog lamp
    m.quad(corner(s, 0.49, 0.295), corner(s, 0.57, 0.3), corner(s, 0.57, 0.385), corner(s, 0.49, 0.375), DARK); m.quad(corner(s, 0.57, 0.3), corner(s, 0.86, 0.345), corner(s, 0.87, 0.425), corner(s, 0.57, 0.385), DARK);
    m.quad(corner(s, 0.5, 0.352, 0.02), corner(s, 0.57, 0.362, 0.02), corner(s, 0.57, 0.38, 0.02), corner(s, 0.5, 0.37, 0.02), GLOW); m.quad(corner(s, 0.57, 0.362, 0.02), corner(s, 0.85, 0.398, 0.02), corner(s, 0.85, 0.416, 0.02), corner(s, 0.57, 0.38, 0.02), GLOW); m.quad(corner(s, 0.77, 0.335, 0.02), corner(s, 0.79, 0.338, 0.02), corner(s, 0.815, 0.4, 0.02), corner(s, 0.79, 0.4, 0.02), GLOW); m.box(s * 0.59, 0.33, 2.145, 0.022, 0.018, 0.015, GLOW);
    m.tri(corner(s, 0.64, 0.09), corner(s, 0.83, -0.02), corner(s, 0.81, 0.185), DARK); m.tri(corner(s, 0.64, 0.09), corner(s, 0.81, 0.185), corner(s, 0.735, 0.185), DARK);
    m.quad(corner(s, 0.5, -0.29), corner(s, 0.57, -0.29), corner(s, 0.57, -0.028), corner(s, 0.5, 0.03), DARK); m.quad(corner(s, 0.57, -0.29), corner(s, 0.7, -0.29), corner(s, 0.7, -0.135), corner(s, 0.57, -0.028), DARK); m.box(s * 0.625, -0.235, 2.1, 0.026, 0.026, 0.03, GLOW); m.box(s * 0.7, -0.345, 1.98, 0.17, 0.06, 0.16, DARK);
    m.box(s * 0.81, 0.29, -2.165, 0.125, 0.21, 0.012, TAIL); m.quad([s * 0.937, 0.08, -2.177], [s * 0.94, 0.1, -2.07], [s * 0.94, 0.5, -1.86], [s * 0.937, 0.5, -2.177], TAIL); m.box(s * 0.74, 0.3, -2.18, 0.028, 0.13, 0.006, SILVER); m.box(s * 0.9, -0.17, -2.02, 0.05, 0.12, 0.22, DARK); // tail light, side of the rear bumper
  }
  m.box(0, 0.19, 2.145, 0.53, 0.1, 0.012, DARK); m.box(0, 0.332, 2.155, 0.49, 0.042, 0.03, TRIM); for (const y of [0.13, 0.17, 0.21, 0.25]) m.box(0, y, 2.158, 0.52, 0.005, 0.006, TRIM); // grille
  m.box(0, -0.12, 2.142, 0.52, 0.17, 0.01, DARK); m.box(0, 0.058, 2.165, 0.53, 0.028, 0.045, WHITE, 1); m.box(0, -0.28, 2.17, 0.54, 0.1, 0.06, WHITE, 1, [0.45, 0.05, 0.01]); m.box(0, -0.42, 2.04, 0.4, 0.04, 0.12, STEEL); // opening, bumper and plate under the engine
  write("TOYOTA", 0.05, 0.022, 0.0125, (q) => m.quad(...(q.map(([u, v]) => [u, 0.332 + v, 2.19]) as [Vec3, Vec3, Vec3, Vec3]), GLOW));
  write("TOYOTA", 0.12, 0.05, 0.022, (q) => m.quad(...(q.map(([u, v]) => [-u, 0.255 + v, -2.164]) as [Vec3, Vec3, Vec3, Vec3]), [0.86, 0.86, 0.86], 1));
  m.box(0, 0.475, -2.165, 0.18, 0.06, 0.012, DARK); m.box(0, 0.517, -2.18, 0.145, 0.012, 0.005, TAIL); m.box(0, -0.17, -2.2, 0.87, 0.125, 0.08, DARK, 0, [0.87, 0.07, 0.01]); m.box(0, -0.31, -2.22, 0.76, 0.02, 0.08, TRIM); // handle and rear bumper
  for (const [o, y, z] of [[1, -0.19, 2.245], [-1, -0.15, -2.29]]) { m.box(0, y, z, 0.22, 0.066, 0.01, TRIM); m.box(0, y, z + o * 0.008, 0.195, 0.05, 0.006, GLOW); write("HILUX", 0.056, 0.016, 0.011, (q) => m.quad(...(q.map(([u, v]) => [o * u, y + v, z + o * 0.016]) as [Vec3, Vec3, Vec3, Vec3]), DARK)); } // number plates
  arches(m, 0.97, 0.2, 0.07, DARK); m.box(-0.55, -0.38, -1.66, 0.1, 0.08, 0.24, RUST); m.bar([-0.55, -0.38, -1.84], [-0.55, -0.36, -2.28], 0.05, STEEL); // silencer and exhaust
  return m;
}
function plainWheel() {
  const m = new Mesh(), DARK = hex("#17181a"), STEEL = hex("#6d6e70"), SILVER = hex("#c9ccd0"), TYRE = hex("#242224"), on = (x: number, a: number, r: number, w = 0): Vec3 => [x, Math.cos(a) * r - Math.sin(a) * w, Math.sin(a) * r + Math.cos(a) * w];
  m.tubeX(-0.155, 0.155, 0, 0, 0.46, 16, TYRE, DARK);
  for (const x of [-0.16, 0.16]) {
    for (let i = 0; i < 16; i++) { const a = (i / 8) * Math.PI, c = ((i + 1) / 8) * Math.PI; m.quad(on(x, a, 0.245), on(x, c, 0.245), on(x, c, 0.275), on(x, a, 0.275), SILVER); } // rim
    for (let i = 0; i < 6; i++) for (const d of [-0.17, 0.17]) { const a = (i / 3) * Math.PI + d; m.quad(on(x, a, 0.05, -0.02), on(x, a, 0.05, 0.02), on(x, a, 0.26, 0.026), on(x, a, 0.26, -0.026), SILVER); } // spokes in pairs
    m.box(x, 0, 0, 0.012, 0.05, 0.05, STEEL);
  }
  return m;
}

// ---------- the detailed model: Medium and High ----------
/** A point on a curved surface: two measures along it, and d metres above it. */
type Face = (u: number, v: number, d: number) => Vec3;
/**
 * A panel that follows a curved surface, such as a window or a lamp. low and high: its two long edges, with the same number of points.
 * lift: how thick it is. across: pieces between the two edges. deep: how far its sides go into the surface.
 */
function lay(m: Shape, at: Face, low: P[], high: P[], lift: number | ((u: number, v: number) => number), across = 1, deep = 0.012) {
  const on = (a: P, b: P, t: number): P => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], far = (a: P, b: P) => Math.hypot(b[0] - a[0], b[1] - a[1]), pairs: [P, P][] = [[low[0], high[0]]];
  for (let i = 1; i < low.length; i++) { const n = Math.ceil(Math.max(far(low[i - 1], low[i]), far(high[i - 1], high[i])) / 0.1); for (let k = 1; k <= n; k++) pairs.push([on(low[i - 1], low[i], k / n), on(high[i - 1], high[i], k / n)]); }
  const N = pairs.length, keep = (i: number, n: number) => Math.max(0, Math.min(n, i - 1)); // the first and the last row are the sides of the panel
  m.skin(Array.from({ length: across + 3 }, (_, r) => Array.from({ length: N + 2 }, (_, c) => {
    const [a, b] = pairs[keep(c, N - 1)], [u, v] = on(a, b, keep(r, across) / across), side = !r || !c || r > across + 1 || c > N; return at(u, v, side ? -deep : typeof lift === "number" ? lift : lift(u, v));
  })), at(...on(...pairs[N >> 1], 0.5), -0.4), 0.8);
}
/** The same points on the other side of the car, and on both sides. */
const flip = (p: P[]): P[] => p.map(([u, v]) => [-u, v]), both = (p: P[]): P[] => [...flip(p).reverse(), ...p];
/** A thin gap between two panels, and the lower and upper edge of a round lamp. */
const gap = (m: Shape, pts: Vec3[]) => seam(m, pts, 0.0035), round = (x: number, y: number, r: number): [P[], P[]] => [-1, 1].map((o) => [-1, -0.7, 0, 0.7, 1].map((k): P => [x + k * r, y + o * r * Math.sqrt(1 - k * k)])) as [P[], P[]];
const GLOSS = V(0.1, 0.1, 0.11), DARK = V(0, 0, 0); // PAINT in GLOSS is black for every player, GLASS in DARK is a window without wipers

function wheel(m: Shape) {
  tyre(m, 0.46, 0.155, 0.275, 18, 0.026); use(m, BLACK); m.lathe([[0.03, 0.275], [0.02, 0]], 20, V(-1, 0, 0)); m.lathe([[-0.13, 0.275], [-0.12, 0]], 20, V(1, 0, 0));
  use(m, STEEL, V(0.9, 0.9, 0.9)); m.lathe([[0.045, 0.2], [0.05, 0.08]], 24, V(-1, 0, 0)); use(m, CHROME, V(1, 0.96, 0.89)); // brake disc, then the silver rim
  m.lathe([[0.02, 0.27], [0.158, 0.283], [0.176, 0.278], [0.172, 0.262], [0.13, 0.25], [0.05, 0.246]], 36, (p) => V(0, p[1] * 1.2, p[2] * 1.2), 0.7);
  around(m, 6, () => { for (const d of [-1, 1]) { // spokes in pairs that meet at the hub
    const a = V(0.142, 0.055, d * 0.026), b = V(0.163, 0.262, d * 0.05); m.skin([[-0.024, 0], [-0.013, 1], [0.013, 1], [0.024, 0]].map(([w, k]) => [0, 0.45, 1].map((t) => add(add(mul(a, 1 - t), mul(b, t)), V((k - 1) * 0.05 - (t === 0.45 ? 0.01 : 0), 0, w * (1 + t * 0.35))))), V(-1, 0.2, 0), 0.6);
  } });
  m.lathe([[0.09, 0.105], [0.142, 0.096], [0.146, 0.06], [0.146, 0]], 18, V(-1, 0, 0), 0.7);
  use(m, PLASTIC); m.lathe([[0.14, 0.052], [0.158, 0.047], [0.162, 0.03], [0.162, 0]], 18, V(-1, 0, 0), 0.7); use(m, STEEL, V(0.5, 0.5, 0.5)); around(m, 6, () => m.box(0.148, 0.075, 0, 0.009, 0.01, 0.01, 0.004), 0.52);
}

function body(m: Shape) {
  const old = m.xf, vert = m.vert.bind(m); m.xf = (v) => old(V(v[0], v[1] - LOW, v[2]));
  m.vert = (p, n, u, v, worn = 0) => vert(p, n, u, v, worn * 0.45); // newer than the other cars: less paint is gone at its edges
  // The body. It gets narrower in front of the wheels, so the corners with the headlights run back at an angle.
  const waist = lerpAt([[-2.15, 0.875], [-1.95, 0.92], [-1.3, 0.945], [-0.45, 0.915], [0.5, 0.915], [1.25, 0.945]]), crown = lerpAt([[-0.9, 0], [0.7, 0.05], [2.13, 0.045]]), line = lerpAt([[-0.95, 0.575], [-0.6, 0.545], [0.9, 0.525]]), bed = (z: number) => z < -0.9 && z > -2.07;
  const b: Body = { z0: -2.15, z1: 2.13, sill: -0.28, round: 0.026, bulge: 0.03, cuts: [-0.9, -2.07], arch: { r: 0.56, y: -0.35, n: 2.2 }, wide: (z) => waist(z) - 0.043 * Math.log(1 + Math.exp((z - 1.76) / 0.045)), belt: (z) => (z > 0.9 ? 0.525 - 0.13 * ((z - 0.9) / 1.23) ** 2 : line(z)),
    top: (z) => { const w = b.wide(z), h = b.belt(z), c = crown(z); return bed(z) ? [[0.8, h], [0.785, h - 0.02], [0.78, 0.16], [0, 0.155]] : [[w * 0.84, h + c * 0.45], [w * 0.62, h + c * 0.7], [w * 0.55, h + c * 0.97], [0, h + c]]; } };
  use(m, PAINT); shell(m, b); wells(m, b, 0.5);

  // Surfaces to put things on. nose: x and y as seen from the front. tail: metres around the corner (0 = the corner, less = behind the car, more = its side) and y. flank and door: z and y as seen from the side.
  const inset = (end: number) => (end < 0.06 ? 0.045 * (1 - end / 0.06) ** 2 : 0), fx = sideX(b, 0.1, b.z1) - 0.045;
  const ahead = (x: number, y: number) => { const a = Math.abs(x); if (a <= fx) return b.z1 + 0.03 * (1 - (a / fx) ** 2); let lo = 1.3, hi = b.z1; for (let i = 0; i < 20; i++) { const z = (lo + hi) / 2; if (sideX(b, y, z) - inset(b.z1 - z) > a) lo = z; else hi = z; } return lo; };
  const nose: Face = (x, y, d) => add(V(x, y, ahead(x, y)), mul(norm(V(ahead(x - 0.03, y) - ahead(x + 0.03, y), 0, 0.06)), d));
  const rim = (u: number, y: number): P => { const x = sideX(b, y, b.z0) - 0.045; return u > 0 ? [sideX(b, y, b.z0 + u) - inset(u), b.z0 + u] : [x + u, b.z0 - 0.03 * (1 - ((x + u) / x) ** 2)]; };
  const tail = (s: number): Face => (u, y, d) => { const p = rim(u, y), a = rim(u - 0.02, y), c = rim(u + 0.02, y), l = Math.hypot(c[0] - a[0], c[1] - a[1]); return V(s * (p[0] + ((c[1] - a[1]) / l) * d), y, p[1] - ((c[0] - a[0]) / l) * d); };
  const gate: Face = (x, y, d) => V(x, y, b.z0 - 0.03 * (1 - (x / 0.8) ** 2) - d), flank = (s: number): Face => (z, y, d) => V(s * (sideX(b, y, z) + d), y, z);

  // The cabin: rings from the doors up to the roof, painted all over. The windows lie on it.
  const wide = (y: number) => 0.84 - 0.2 * (Math.max(0, y - 0.52) / 0.48) ** 1.25, screen = (y: number) => 1.04 - (y - 0.58) * 1.36, bow = (y: number) => 0.09 - (y - 0.58) * 0.1, back = (y: number) => -0.87 + (y - 0.58) * 0.09;
  const roof = (x: number, z: number) => 1 + (0.09 - (z > -0.35 ? 0.14 : 0.12) * (z + 0.35) ** 2) * Math.sqrt(Math.max(0, 1 - (x / 0.64) ** 4));
  const ring = (y: number): P[] => { const X = wide(y), B = back(y), F = screen(y), A = F - bow(y), g: P[] = [[0, B], [X * 0.5, B], [X - 0.06, B]];
    for (const t of [0.35, 0.7, 1]) g.push([X - 0.06 * (1 - t) ** 2, B + 0.06 * t * t]); for (const t of [0.25, 0.5, 0.75, 1]) g.push([X, B + 0.06 + (A - B - 0.12) * t]);
    for (const t of [0.35, 0.7, 1]) g.push([X - 0.05 * t * t, A - 0.06 * (1 - t) ** 2 + 0.01 * t * t]); for (const t of [0.75, 0.5, 0.25, 0]) g.push([(X - 0.05) * t, F - bow(y) * (((X - 0.05) * t) / X) ** 2]); return [...g, ...flip(g.slice(0, -1)).reverse()]; };
  const high = ring(1); use(m, PAINT); m.skin([0.49, 0.56, 0.65, 0.75, 0.85, 0.93, 1].map(ring).map((g, i) => g.map(([x, z]) => V(x, [0.49, 0.56, 0.65, 0.75, 0.85, 0.93, 1][i], z))).concat([0.06, 0.15, 0.3, 0.55, 1].map((k) => high.map(([x, z]) => { const X = x * (1 - k), Z = z + (-0.2 - z) * 0.06 * Math.min(1, k / 0.15); return V(X, roof(X, Z), Z); }))), V(0, 0.7, -0.2));
  const door = (s: number): Face => (z, y, d) => V(s * (wide(y) + d), y, z), glass: Face = (x, y, d) => V(x, y + d * 0.81, screen(y) - bow(y) * (x / wide(y)) ** 2 + d * 0.59), rear: Face = (x, y, d) => V(x, y, back(y) - d);
  use(m, BLACK); lay(m, glass, both([[0, 0.575], [0.75, 0.575]]), both([[0, 0.985], [0.605, 0.985]]), 0.005, 4); lay(m, rear, [[-0.68, 0.63], [0.68, 0.63]], [[-0.59, 1.02], [0.59, 1.02]], 0.005, 2);
  use(m, GLASS); lay(m, glass, both([[0, 0.612], [0.705, 0.612]]), both([[0, 0.962], [0.588, 0.962]]), 0.009, 4, 0); use(m, GLASS, DARK); lay(m, rear, [[-0.64, 0.665], [0.64, 0.665]], [[-0.565, 0.99], [0.565, 0.99]], 0.009, 2, 0);
  for (const s of SIDES) {
    use(m, BLACK); lay(m, door(s), [[0.85, 0.527], [0.7, 0.53], [0.56, 0.535], [0.42, 0.54], [0.26, 0.545], [0.04, 0.552], [-0.54, 0.578], [-0.6, 0.625], [-0.65, 0.715], [-0.685, 0.815], [-0.7, 0.875]], [[0.85, 0.605], [0.7, 0.725], [0.56, 0.845], [0.42, 0.93], [0.26, 0.978], [0.04, 0.998], [-0.54, 1], [-0.6, 0.997], [-0.65, 0.983], [-0.685, 0.955], [-0.7, 0.905]], 0.005, 4);
    use(m, GLASS, DARK); lay(m, door(s), [[0.76, 0.556], [0.56, 0.562], [0.42, 0.566], [0.26, 0.571], [0.05, 0.578]], [[0.76, 0.642], [0.56, 0.812], [0.42, 0.895], [0.26, 0.946], [0.05, 0.97]], 0.009, 4, 0);
    lay(m, door(s), [[-0.07, 0.582], [-0.53, 0.604]], [[-0.07, 0.973], [-0.53, 0.975]], 0.009, 4, 0); lay(m, door(s), [[-0.556, 0.63], [-0.61, 0.7], [-0.655, 0.8], [-0.672, 0.87]], [[-0.556, 0.973], [-0.61, 0.968], [-0.655, 0.945], [-0.672, 0.9]], 0.009, 2, 0);
    seam(m, [0.41, 0.2, -0.1, -0.4, -0.7, -0.79].map((z) => V(s * 0.548, roof(0.548, z), z)), 0.009);
  }
  use(m, PLASTIC); m.box(0, 1.115, -0.6, 0.026, 0.045, 0.1, 0.01, [0.007, 0.04, -0.035]); for (const x of [-0.52, 0.08]) tube(m, [glass(x, 0.592, 0.02), glass(x + 0.44, 0.625, 0.018)], 0.009, 5); // aerial and wipers

  // The front, from the bonnet down.
  for (const s of SIDES) gap(m, [1.98, 1.9, 1.8, 1.7, 1.5, 1.3, 1.05].map((z) => V(s * b.wide(z) * 0.84, b.belt(z) + crown(z) * 0.45 + 0.001, z))); // beside the bonnet
  use(m, BLACK); lay(m, nose, both([[0, 0.088], [0.53, 0.088]]), both([[0, 0.292], [0.535, 0.292]]), 0.004); use(m, PLASTIC); lay(m, nose, both([[0, 0.29], [0.495, 0.292]]), both([[0, 0.374], [0.488, 0.372]]), 0.035, 2, 0.04);
  for (const s of SIDES) lay(m, nose, [[s * 0.5, 0.088], [s * 0.5, 0.292]], [[s * 0.53, 0.088], [s * 0.535, 0.292]], 0.022);
  for (let i = -7; i <= 7; i++) for (let k = 0; k < 4; k++) { // honeycomb: every cell brings its upper three sides
    const x = i * 0.072, y = 0.112 + k * 0.05 + (i & 1 ? 0.025 : 0), q = (a: P, c: P) => { const l = Math.hypot(c[0] - a[0], c[1] - a[1]), n: P = [(-(c[1] - a[1]) / l) * 0.004, ((c[0] - a[0]) / l) * 0.004]; if (Math.max(Math.abs(a[0]), Math.abs(c[0])) < 0.525 && Math.max(a[1], c[1]) < 0.295) m.quad(nose(a[0] - n[0], a[1] - n[1], 0.016), nose(c[0] - n[0], c[1] - n[1], 0.016), nose(c[0] + n[0], c[1] + n[1], 0.016), nose(a[0] + n[0], a[1] + n[1], 0.016)); };
    q([x - 0.024, y + 0.025], [x + 0.024, y + 0.025]); q([x - 0.048, y], [x - 0.024, y + 0.025]); q([x + 0.024, y + 0.025], [x + 0.048, y]);
  }
  use(m, FLAT); write("TOYOTA", 0.046, 0.022, 0.0105, (q) => m.quad(...(q.map(([u, v]) => nose(u, 0.332 + v, 0.037)) as [Vec3, Vec3, Vec3, Vec3])));
  use(m, BLACK); lay(m, nose, both([[0, -0.3], [0.71, -0.3]]), both([[0, 0.05], [0.52, 0.05]]), 0.006, 3); // the opening below, with bars and the red rope of the winch behind them
  use(m, FLAT, V(1, 0.36, 0.1)); lay(m, nose, ...round(0.085, -0.032, 0.045), 0.016); use(m, PLASTIC); lay(m, nose, [[-0.06, -0.1], [0.03, -0.1]], [[-0.06, 0.03], [0.03, 0.03]], 0.02);
  for (const y of [-0.07, -0.032, 0.006]) lay(m, nose, both([[0, y - 0.005], [0.42, y - 0.005]]), both([[0, y + 0.005], [0.42, y + 0.005]]), 0.024); for (const x of [-0.21, 0.21]) lay(m, nose, [[x - 0.006, -0.1], [x + 0.006, -0.1]], [[x - 0.006, 0.03], [x + 0.006, 0.03]], 0.03);
  use(m, PAINT); lay(m, nose, both([[0, 0.03], [0.505, 0.03]]), both([[0, 0.087], [0.54, 0.087]]), 0.06, 1, 0); lay(m, nose, both([[0, -0.38], [0.39, -0.38], [0.4, -0.38], [0.46, -0.38], [0.555, -0.37]]), both([[0, -0.2], [0.385, -0.2], [0.405, -0.165], [0.455, -0.165], [0.55, -0.245]]), (_, y) => (y > -0.28 ? 0.09 : 0.045), 3, 0);
  for (const s of SIDES) {
    const at = (p: P[]) => (s > 0 ? p : flip(p));
    use(m, PAINT); lay(m, nose, at([[0.5, 0.032], [0.69, -0.135], [0.69, -0.29]]), at([[0.538, 0.087], [0.82, -0.03], [0.86, -0.29]]), (x, y) => 0.06 - 0.05 * Math.max(0, Math.min(1, (Math.abs(x) - 0.58) / 0.2)) * Math.max(0, Math.min(1, (y + 0.15) / 0.12)), 3, 0);
    use(m, PAINT, GLOSS); lay(m, nose, at([[0.42, -0.12], [0.455, -0.165], [0.555, -0.245], [0.56, -0.3]]), at([[0.43, 0.032], [0.5, 0.032], [0.69, -0.135], [0.69, -0.3]]), 0.032, 2); // black corner with the fog lamp
    lay(m, nose, at([[0.53, -0.42], [0.86, -0.4]]), at([[0.55, -0.285], [0.865, -0.285]]), 0.07, 2, 0.03);
    use(m, CHROME); lay(m, nose, ...round(s * 0.625, -0.232, 0.034), 0.042); use(m, LAMP); lay(m, nose, ...round(s * 0.625, -0.232, 0.025), 0.047);
    use(m, PLASTIC); lay(m, nose, at([[0.634, 0.088], [0.725, 0.034], [0.812, -0.022]]), at([[0.636, 0.092], [0.73, 0.184], [0.8, 0.184]]), (x, y) => 0.006 + 0.03 * Math.max(0, 1 - Math.hypot(Math.abs(x) - 0.765, y - 0.09) / 0.08), 2); // three-cornered vent
    // headlight: dark glass with a bright line along the top and down the outer end, and a round lamp
    use(m, GLASS, DARK); lay(m, nose, at([[0.49, 0.294], [0.8, 0.316], [0.885, 0.37]]), at([[0.482, 0.374], [0.8, 0.42], [0.9, 0.418]]), 0.014, 3, 0.06); use(m, CHROME, V(0.5, 0.5, 0.52)); lay(m, nose, at([[0.512, 0.305], [0.765, 0.322]]), at([[0.512, 0.345], [0.775, 0.381]]), 0.017); use(m, LAMP); lay(m, nose, at([[0.505, 0.352], [0.8, 0.393], [0.87, 0.398]]), at([[0.505, 0.366], [0.8, 0.411], [0.872, 0.411]]), 0.02);
    lay(m, nose, at([[0.785, 0.33], [0.803, 0.333]]), at([[0.803, 0.4], [0.823, 0.402]]), 0.02); lay(m, nose, ...round(s * 0.6, 0.331, 0.019), 0.024); lay(m, nose, ...round(s * 0.675, 0.338, 0.014), 0.024); use(m, FLAT, V(0.5, 0.05, 0.04)); lay(m, nose, at([[0.488, 0.298], [0.5, 0.299]]), at([[0.483, 0.37], [0.495, 0.371]]), 0.017);
  }
  use(m, STEEL, V(0.85, 0.85, 0.86)); m.box(0, -0.42, 2.04, 0.4, 0.045, 0.12, 0.02, [0.42, 0.11, 0.03]); use(m, PLASTIC); m.box(0, -0.19, 2.255, 0.225, 0.066, 0.014, 0.008); use(m, FLAT, V(0.95, 0.95, 0.93)); m.box(0, -0.19, 2.266, 0.195, 0.05, 0.006, 0.003); use(m, BLACK); write("HILUX", 0.056, 0.016, 0.011, (q) => m.quad(...(q.map(([u, v]) => V(u, -0.19 + v, 2.2735)) as [Vec3, Vec3, Vec3, Vec3])));

  // The sides.
  for (const s of SIDES) {
    const on = flank(s), path = (p: P[]) => gap(m, p.map(([z, y]) => on(z, y, 0.001)));
    path([[0.86, 0.5], [0.855, 0.32], [0.82, 0.12], [0.74, -0.08], [0.67, -0.25]]); path([[-0.01, 0.52], [0, 0.3], [0, 0], [-0.02, -0.25]]); path([[-0.79, 0.54], [-0.78, 0.36], [-0.72, 0.14], [-0.61, -0.08], [-0.57, -0.25]]); path([[0.67, -0.25], [0.3, -0.25], [-0.2, -0.25], [-0.57, -0.25]]); path([[-0.885, 0.55], [-0.885, 0.4], [-0.885, 0.24]]); path([[1.77, 0.33], [1.72, 0.28], [1.64, 0.2]]); if (s > 0) path([[-0.95, 0.44], [-1.06, 0.44], [-1.075, 0.33], [-0.96, 0.33], [-0.95, 0.44]]); // the last one: fuel cap
    use(m, PLASTIC); for (const [z, y] of [[0.14, 0.4], [-0.6, 0.42]]) { m.box(s * (sideX(b, y, z) + 0.018), y, z, 0.01, 0.015, 0.1, 0.008); for (const d of [-0.075, 0.075]) m.box(s * (sideX(b, y, z) + 0.004), y, z + d, 0.014, 0.019, 0.03, 0.01); }
    write("HILUX", 0.044, 0.01, 0.0125, (q) => m.quad(...(q.map(([u, v]) => on(0.69 - s * u * 1.3, 0.375 + v, 0.004)) as [Vec3, Vec3, Vec3, Vec3])));
    m.box(s * 0.95, -0.37, 0.02, 0.1, 0.028, 0.69, 0.02); for (let i = 0; i < 9; i++) m.box(s * 0.965, -0.34, (i - 4) * 0.14 + 0.02, 0.06, 0.006, 0.02, 0.004); for (const [z, y] of [[0.735, -0.44], [-1.875, -0.4]]) m.box(s * 0.9, y, z, 0.09, 0.13, 0.008, 0.005); // side step and mud flaps
    // mirror
    use(m, PLASTIC); m.box(s * 0.98, 0.605, 0.72, 0.098, 0.066, 0.06, 0.036, [0.08, 0.042, -0.012]); m.box(s * 0.87, 0.555, 0.7, 0.06, 0.02, 0.035, 0.012); use(m, CHROME); m.box(s * 0.995, 0.57, 0.775, 0.078, 0.009, 0.01, 0.004); m.box(s * 0.98, 0.61, 0.657, 0.079, 0.047, 0.004, 0.003);
    // wheel arch: straight pieces with corners
    use(m, PLASTIC); for (const c of AXLES) {
      const w = 0.945; m.skin([-0.13, 0.42, 0.95, 1.35, 1.79, 2.19, 2.72, 3.27].flatMap((a, i, all) => { const out = [0, 0.055, 0.09, 0.1, 0.1, 0.1, 0.09, 0.05][i], co = Math.cos(a), si = Math.sin(a), k = 0.56 * (Math.abs(co) ** 2.2 + Math.abs(si) ** 2.2) ** (-1 / 2.2), z = c + co * (k + 0.1), row = (end: boolean) => ([[-0.012, w - 0.12], [-0.012, w + out - 0.018], [0.004, w + out], [0.062, w + out - 0.004], [0.084, w + out - 0.03], [0.1, sideX(b, 0.1, z) - 0.02]] as P[]).map(([d, x]) => V(s * (end ? w - 0.13 : x), -0.35 + si * (k + d), c + co * (k + d))); return i === 0 ? [row(true), row(false)] : i === all.length - 1 ? [row(false), row(true)] : [row(false)]; }), (p) => V(s * 0.6, -0.35, c), 0.9);
    }
  }

  // The bed, with a black liner.
  use(m, PLASTIC); const liner: P[] = [[0.777, 0.556], [0.772, 0.175], ...Array.from({ length: 12 }, (_, i): P[] => { const x = 0.66 - i * 0.12; return [[x + 0.035, 0.164], [x + 0.025, 0.174], [x - 0.025, 0.174], [x - 0.035, 0.164]]; }).flat(), [-0.772, 0.175], [-0.777, 0.556]];
  m.skin([-2.066, -0.904].map((z) => liner.map(([x, y]) => V(x, y, z))), (p) => V(p[0] * 2, p[1] - 1, p[2])); for (const z of [-2.064, -0.906]) m.quad(V(-0.777, 0.16, z), V(0.777, 0.16, z), V(0.777, 0.565, z), V(-0.777, 0.565, z)); for (const s of SIDES) m.box(s * 0.67, 0.24, -1.28, 0.11, 0.09, 0.36, 0.05); m.box(0, 0.578, -2.11, 0.685, 0.01, 0.045, 0.006);

  // The back.
  use(m, PAINT); lay(m, gate, both([[0.45, 0.13], [0.62, 0.24], [0.66, 0.29]]), both([[0.45, 0.5], [0.62, 0.48], [0.66, 0.37]]), 0.008, 3); use(m, PAINT, V(0.86, 0.86, 0.86)); write("TOYOTA", 0.12, 0.05, 0.022, (q) => m.quad(...(q.map(([u, v]) => gate(-u, 0.255 + v, 0.011)) as [Vec3, Vec3, Vec3, Vec3])));
  use(m, PLASTIC); lay(m, gate, both([[0.16, 0.412], [0.183, 0.43]]), both([[0.16, 0.54], [0.183, 0.52]]), 0.016); use(m, TAIL); lay(m, gate, [[-0.15, 0.506], [0.15, 0.506]], [[-0.143, 0.529], [0.143, 0.529]], 0.021); use(m, BLACK); lay(m, gate, [[-0.1, 0.42], [0.1, 0.42]], [[-0.1, 0.485], [0.1, 0.485]], 0.018);
  for (const s of SIDES) {
    gap(m, [0.56, 0.3, 0.1, -0.04].map((y) => gate(s * 0.684, y, 0.002))); const at = tail(s);
    use(m, PLASTIC); lay(m, at, [[-0.145, 0.075], [0, 0.08], [0.02, 0.083], [0.045, 0.088], [0.08, 0.095], [0.17, 0.28], [0.25, 0.44], [0.29, 0.475]], [[-0.145, 0.502], [0, 0.505], [0.02, 0.505], [0.045, 0.505], [0.08, 0.505], [0.17, 0.505], [0.25, 0.505], [0.3, 0.5]], 0.01, 3, 0.02);
    use(m, TAIL, V(0.5, 0.5, 0.5)); lay(m, at, [[0.035, 0.115], [0.065, 0.12], [0.16, 0.31], [0.24, 0.46]], [[0.035, 0.45], [0.065, 0.45], [0.16, 0.45], [0.24, 0.462]], 0.016, 2);
    use(m, TAIL); lay(m, at, [[-0.06, 0.105], [0, 0.105], [0.035, 0.112]], [[-0.06, 0.487], [0, 0.488], [0.035, 0.488]], 0.018, 2); lay(m, at, [[0.035, 0.455], [0.25, 0.468]], [[0.035, 0.488], [0.25, 0.488]], 0.018); lay(m, at, [[-0.133, 0.46], [-0.06, 0.46]], [[-0.133, 0.487], [-0.06, 0.487]], 0.017); lay(m, at, [[-0.133, 0.1], [-0.06, 0.103]], [[-0.133, 0.15], [-0.06, 0.18]], 0.017); // a bright C on a darker red
    use(m, CHROME, V(0.8, 0.8, 0.84)); lay(m, at, [[-0.125, 0.17], [-0.075, 0.2]], [[-0.125, 0.445], [-0.075, 0.445]], 0.014);
    // bumper: a block on each side that runs around the corner
    use(m, PAINT, GLOSS); lay(m, at, [[-0.5, -0.3], [-0.42, -0.3], [0, -0.3], [0.1, -0.29], [0.3, -0.26]], [[-0.47, -0.05], [-0.42, -0.04], [0, -0.035], [0.1, -0.035], [0.32, -0.04]], (u, y) => (u < 0.02 ? 0.1 : 0.05) - (y < -0.24 ? 0.03 : y > -0.06 ? 0.015 : 0), 4, 0);
  }
  use(m, BLACK); lay(m, gate, [[-0.4, -0.3], [0.4, -0.3]], [[-0.4, -0.04], [0.4, -0.04]], 0.012); use(m, PLASTIC); m.box(0, -0.285, -2.225, 0.36, 0.022, 0.06, 0.01); for (let i = 0; i < 9; i++) m.box((i - 4) * 0.07, -0.26, -2.235, 0.012, 0.006, 0.04, 0.003); m.box(0, -0.325, -2.2, 0.78, 0.018, 0.06, 0.01);
  use(m, FLAT, V(0.95, 0.95, 0.93)); m.box(0, -0.15, -2.2, 0.195, 0.055, 0.006, 0.003); use(m, BLACK); write("HILUX", 0.056, 0.016, 0.011, (q) => m.quad(...(q.map(([u, v]) => V(-u, -0.15 + v, -2.2075)) as [Vec3, Vec3, Vec3, Vec3])));
  exhaust(m, -0.55, -0.38, -1.42);
}

export default { wheelRadius: 0.46, plainBody, plainWheel, body, wheel } satisfies CarModel;
