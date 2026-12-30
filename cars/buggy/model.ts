// Old Buggy: a battered off-road car with a roll cage and loose mudguards.
// Forward is +z, +x is the car's left, and the origin is the middle of the body. The ground is about 0.85 below it.
import { hex, Mesh } from "../../client/graphics/mesh";
import type { Shape } from "../../client/graphics/shape";
import { mul, type Vec3 } from "../../shared/math";
import { AXLES, around, bend, BLACK, bolts, CHROME, exhaust, facing, FLAT, guard, LAMP, lerpAt, pad, PAINT, pane, PLASTIC, plate, roundLamp, RUSTY, seam, shell, SIDES, sideX, STEEL, TAIL, tube, tyre, use, V, wells, type Body, type CarModel } from "../parts";

// ---------- the simple model: Low, and shadows far away ----------
/** WHITE with paint 1 turns into the player's colour. */
function plainBody() {
  const m = new Mesh(), WHITE: Vec3 = [1, 1, 1], DARK = hex("#241f1d"), RUST = hex("#8a4a2b"), METAL = hex("#4a4644"), GLASS = hex("#2b3a40"), LIGHT = hex("#fff0b8"), TAIL = hex("#c92a1c"), TYRE = hex("#262322"), RIM = hex("#a39a8c");
  m.box(0, -0.12, 0, 0.72, 0.2, 2.0, METAL);                                   // chassis
  m.box(0, 0.14, 1.42, 0.8, 0.2, 0.62, WHITE, 1, [0.72, 0.55, -0.04]);         // bonnet
  m.box(0, 0.1, 0.05, 0.9, 0.26, 0.85, WHITE, 1);                              // doors
  m.box(0, 0.12, -1.42, 0.82, 0.24, 0.66, WHITE, 1, [0.8, 0.6, 0.02]);         // rear
  for (const s of [-1, 1]) {
    m.box(s * 0.9, 0.34, 1.32, 0.2, 0.06, 0.6, RUST, 0, [0.16, 0.45, 0]);      // wheel arches
    m.box(s * 0.9, 0.34, -1.28, 0.2, 0.06, 0.6, WHITE, 0.85, [0.16, 0.45, 0]);
    m.box(s * 0.91, 0.02, 0.05, 0.02, 0.12, 0.72, METAL);                      // side armour
    m.box(s * 0.52, 0.17, 2.04, 0.15, 0.1, 0.04, LIGHT);
    m.box(s * 0.62, 0.2, -2.08, 0.12, 0.07, 0.03, TAIL);
    m.bar([s * 0.8, 0.34, 0.86], [s * 0.62, 1.0, 0.3], 0.05, METAL);           // roll cage
    m.bar([s * 0.62, 1.0, 0.3], [s * 0.62, 1.0, -0.75], 0.05, METAL);
    m.bar([s * 0.62, 1.0, -0.75], [s * 0.78, 0.36, -1.15], 0.05, METAL);
    m.bar([s * 0.55, -0.22, 2.0], [s * 0.6, 0.42, 2.26], 0.06, METAL);         // bull bar
  }
  m.box(-0.45, -0.33, -1.62, 0.1, 0.08, 0.24, METAL); m.bar([-0.45, -0.33, -1.8], [-0.45, -0.31, -2.26], 0.05, METAL); // silencer and exhaust under the rear bumper
  m.box(0, 0.62, 0.02, 0.76, 0.3, 0.72, GLASS, 0, [0.6, 0.5, -0.18]);          // cabin
  m.box(0, 0.98, -0.2, 0.62, 0.04, 0.56, WHITE, 1);                            // roof
  m.box(0.18, 1.03, -0.3, 0.3, 0.02, 0.3, RUST);                               // roof patch
  m.bar([-0.72, 0.4, 2.26], [0.72, 0.4, 2.26], 0.07, METAL);
  m.bar([-0.72, 0.05, 2.2], [0.72, 0.05, 2.2], 0.07, METAL);
  m.box(-0.3, 0.36, 1.4, 0.16, 0.03, 0.55, DARK);                              // bonnet stripe
  m.tubeX(-0.16, 0.16, 0.55, -1.5, 0.36, 9, TYRE, RIM);                        // spare wheel
  return m;
}
function plainWheel() {
  const m = new Mesh(), METAL = hex("#4a4644"), TYRE = hex("#262322"), RIM = hex("#a39a8c");
  m.tubeX(-0.17, 0.17, 0, 0, 0.45, 12, TYRE, RIM); m.box(0, 0, 0, 0.19, 0.05, 0.24, METAL);
  return m;
}

// ---------- the detailed model: Medium and High ----------
function wheel(m: Shape) {
  tyre(m, 0.45, 0.17, 0.25, 15, 0.03); use(m, STEEL, V(1, 0.93, 0.8));
  m.lathe([[-0.14, 0.255], [0.15, 0.262], [0.166, 0.256], [0.162, 0.236], [0.1, 0.222], [0.085, 0.19], [0.112, 0.12], [0.112, 0.075], [0.145, 0.066], [0.15, 0]], 28, (p) => V(-0.5, p[1] * 1.1, p[2] * 1.1), 0.72);
  use(m, BLACK); around(m, 8, () => m.box(0.101, 0.155, 0, 0.006, 0.024, 0.024, 0.01)); use(m, CHROME, V(0.8, 0.8, 0.8)); around(m, 5, () => m.box(0.12, 0.095, 0, 0.014, 0.011, 0.011, 0.004));
  use(m, BLACK); m.lathe([[-0.13, 0.25], [-0.12, 0.05], [-0.12, 0]], 16, V(1, 0, 0));
}

function body(m: Shape) {
  const crown = lerpAt([[-2.04, 0.02], [-1, 0.035], [0.9, 0.05], [2.04, 0.03]]);
  const b: Body = { z0: -2.04, z1: 2.04, sill: -0.2, round: 0.075, bulge: 0.04, arch: { r: 0.555, y: -0.3, n: 2.1 }, wide: lerpAt([[-2.04, 0.79], [-1.2, 0.83], [-0.7, 0.9], [0.75, 0.9], [1.1, 0.8], [2.04, 0.72]]), belt: lerpAt([[-2.04, 0.33], [-0.9, 0.37], [0.85, 0.37], [1.4, 0.34], [2.04, 0.25]]), top: (z) => { const w = b.wide(z) - 0.1, h = b.belt(z), c = crown(z); return [[w * 0.8, h + c * 0.36], [w * 0.5, h + c * 0.75], [w * 0.2, h + c * 0.96], [0, h + c]]; } };
  const on = (y: number, z: number, s: number, d = 0.002): Vec3 => V(s * (sideX(b, y, z) + d), y, z), top = (x: number, z: number, d = 0.002) => V(x, b.belt(z) + crown(z) * (1 - (x / (b.wide(z) - 0.1)) ** 2) + d, z);
  use(m, PAINT); shell(m, b); wells(m, b);
  use(m, STEEL, V(0.55, 0.5, 0.48)); m.box(0, -0.2, 0, 0.66, 0.1, 1.96, 0.03); for (const z of AXLES) tube(m, [V(-0.8, -0.32, z), V(0.8, -0.32, z)], 0.045);
  // bonnet and rear lid
  use(m, PAINT); seam(m, [-0.6, -0.3, 0, 0.3, 0.6].map((x) => top(x, 0.82))); for (const s of SIDES) seam(m, [0.82, 1.2, 1.6, 1.92].map((z) => top(s * 0.58, z))); seam(m, [-0.58, 0, 0.58].map((x) => top(x, 1.92)));
  use(m, FLAT, V(0.05, 0.05, 0.05)); m.skin([0.92, 1.2, 1.5, 1.8].map((z) => [-0.42, -0.415, -0.34, -0.26, -0.185, -0.18].map((x, i) => top(x, z, i % 5 ? 0.011 : -0.004))), V(0, -1, 1.4));
  for (let i = 0; i < 6; i++) { use(m, BLACK); m.box(0.32, top(0.32, 1.1 + i * 0.09)[1], 1.1 + i * 0.09, 0.12, 0.006, 0.018, 0.004); use(m, PAINT); m.box(0.32, top(0.32, 1.1 + i * 0.09)[1] + 0.008, 1.125 + i * 0.09, 0.125, 0.007, 0.014, 0.005); }
  use(m, CHROME, V(0.7, 0.7, 0.7)); for (const s of SIDES) m.box(s * 0.5, top(0.5, 1.86)[1] + 0.01, 1.88, 0.03, 0.012, 0.05, 0.006);
  for (const s of SIDES) {
    // doors, with a gap, a handle and a bolted steel plate
    for (const z of [0.72, -0.62]) seam(m, [on(-0.17, z, s), on(0.05, z, s), on(0.2, z, s), on(0.33, z, s, -0.008)]); seam(m, [0.72, 0.3, -0.2, -0.62].map((z) => on(-0.16, z, s)));
    use(m, STEEL, V(0.75, 0.72, 0.7)); m.box(s * 0.905, 0.01, 0.05, 0.012, 0.11, 0.62, 0.01); bolts(m, [-0.5, -0.17, 0.17, 0.5].flatMap((z) => [-0.07, 0.09].map((y) => V(s * 0.917, y, z + 0.05))), 0.011);
    use(m, CHROME, V(0.65, 0.65, 0.65)); m.box(s * 0.905, 0.2, -0.46, 0.014, 0.014, 0.07, 0.008);
    use(m, STEEL, V(0.5, 0.48, 0.46)); tube(m, bend([V(s * 0.72, -0.22, 0.6), V(s * 0.98, -0.27, 0.58), V(s * 0.98, -0.27, -0.55), V(s * 0.72, -0.22, -0.58)], 0.12), 0.03); // side step
    use(m, RUSTY, V(1, 0.92, 0.85)); guard(m, s, 1.32, 0.63, -0.27, 0.7, 1.09, 0.42, 2.75); use(m, PAINT); guard(m, s, -1.28, 0.63, -0.27, 0.74, 1.09, 0.35, 2.75);
    use(m, STEEL, V(0.45, 0.43, 0.42)); for (const z of AXLES) tube(m, [V(s * 0.7, 0.3, z), V(s * 1.0, 0.345, z)], 0.014, 6);
    roundLamp(m, V(s * 0.5, 0.13, 2.055), 0.115, 1, LAMP); roundLamp(m, V(s * 0.6, 0.15, -2.045), 0.075, -1, TAIL, STEEL); roundLamp(m, V(s * 0.42, 0.15, -2.055), 0.045, -1, CHROME, STEEL);
    use(m, PLASTIC); tube(m, [V(s * 0.8, 0.42, 0.66), V(s * 0.98, 0.56, 0.7)], 0.012, 6); m.box(s * 1.0, 0.6, 0.7, 0.075, 0.055, 0.025, 0.02); use(m, CHROME); m.box(s * 1.0, 0.6, 0.674, 0.062, 0.043, 0.004, 0.003); // mirror
  }
  // front and back
  use(m, BLACK); for (let i = 0; i < 7; i++) m.box((i - 3) * 0.085, 0.1, 2.075, 0.022, 0.08, 0.01, 0.008);
  use(m, STEEL, V(0.62, 0.6, 0.58)); tube(m, bend([V(-0.68, 0.05, 1.98), V(-0.76, 0.05, 2.18), V(0.76, 0.05, 2.18), V(0.68, 0.05, 1.98)], 0.14), 0.052, 10); tube(m, bend([V(-0.55, -0.2, 2.0), V(-0.6, 0.4, 2.26), V(0.6, 0.4, 2.26), V(0.55, -0.2, 2.0)], 0.2), 0.045, 10); for (const s of SIDES) tube(m, [V(s * 0.26, 0.02, 2.19), V(s * 0.26, 0.39, 2.26)], 0.03);
  exhaust(m, -0.45, -0.33, -1.42);
  tube(m, bend([V(-0.62, -0.06, -1.98), V(-0.74, -0.06, -2.14), V(0.74, -0.06, -2.14), V(0.62, -0.06, -1.98)], 0.12), 0.05, 10); plate(m, V(0, 0.02, -2.09), -1, "DUST");
  use(m, STEEL, V(0.85, 0.82, 0.78)); m.box(0, -0.18, 2.06, 0.5, 0.09, 0.02, 0.01, [0.52, 0.02, 0.04]);
  // cabin and roll cage
  const F = 0.8, T = 0.3, w = 0.74, u = 0.6, y0 = 0.37, y1 = 0.98, inside = V(0, 0.5, -0.2);
  pane(m, V(-w + 0.04, y0 + 0.01, F), V(w - 0.04, y0 + 0.01, F), V(u - 0.03, y1, T), V(-u + 0.03, y1, T), 0.05, inside, true); pane(m, V(w - 0.06, y0 - 0.01, -1.02), V(-w + 0.06, y0 - 0.01, -1.02), V(-u + 0.03, y1, -0.72), V(u - 0.03, y1, -0.72), 0.03, inside);
  for (const s of SIDES) { pane(m, V(s * w, y0 - 0.02, F - 0.03), V(s * w, y0 - 0.02, -1), V(s * u, y1, -0.72), V(s * u, y1, T), 0.02, inside); use(m, PLASTIC); tube(m, [V(s * (w + 0.012), y0, -0.1), V(s * (u + 0.012), y1, -0.18)], 0.03, 6); }
  use(m, PLASTIC); tube(m, [V(-w, y0 + 0.015, F + 0.005), V(0, y0 + 0.045, F + 0.05), V(w, y0 + 0.015, F + 0.005)], 0.018, 6); for (const x of [-0.42, 0.1]) { tube(m, [V(x, y0 + 0.05, F + 0.05), V(x + 0.34, y0 + 0.13, F - 0.0)], 0.008, 5); }
  use(m, PAINT); pad(m, 0.64, -0.78, 0.36, 0.995, 0.03, 0.05); use(m, RUSTY, V(1.05, 0.95, 0.85)); m.box(0.18, 1.024, -0.3, 0.27, 0.008, 0.26, 0.006); use(m, STEEL); bolts(m, [-0.06, 0.18, 0.42].flatMap((x) => [-0.53, -0.07].map((z) => V(x, 1.034, z))), 0.011);
  use(m, STEEL, V(0.5, 0.48, 0.47)); for (const s of SIDES) tube(m, bend([V(s * 0.84, 0.32, 0.88), V(s * 0.655, 1.0, 0.34), V(s * 0.655, 1.0, -0.74), V(s * 0.8, 0.33, -1.2)], 0.12), 0.042, 10);
  tube(m, [V(-0.655, 1.0, 0.33), V(0.655, 1.0, 0.33)], 0.036); tube(m, [V(-0.655, 1.0, -0.74), V(0.655, 1.0, -0.74)], 0.036);
  // spare wheel, fuel can and bag on the back
  use(m, STEEL, V(0.5, 0.48, 0.46)); for (const x of [-0.12, 0.12]) tube(m, [V(x, 0.34, -1.5), V(x, 0.5, -1.86)], 0.022, 6);
  facing(m, V(0, 0.55, -1.72), -1, () => { const old = m.xf; m.xf = (v) => old(mul(v, 0.78)); wheel(m); m.xf = old; }, -0.35);
  use(m, FLAT, V(0.34, 0.38, 0.24)); m.box(-0.5, 0.52, -1.3, 0.09, 0.16, 0.13, 0.03); m.box(-0.5, 0.7, -1.3, 0.02, 0.025, 0.09, 0.012); use(m, FLAT, V(0.42, 0.36, 0.28)); m.skin(Array.from({ length: 13 }, (_, i) => { const a = (i / 12) * Math.PI * 2; return [[0.2, 0.02], [0.23, 0.09], [0.45, 0.125], [0.66, 0.09], [0.69, 0.02]].map(([x, r]) => V(x, 0.49 + Math.cos(a) * r, -1.24 + Math.sin(a) * r)); }), V(0.45, 0.49, -1.24), 0.3);
  use(m, PLASTIC); tube(m, [V(-0.7, 0.34, -1.0), V(-0.74, 1.35, -1.12)], 0.006, 4); // aerial
}

export default { wheelRadius: 0.45, plainBody, plainWheel, body, wheel } satisfies CarModel;
