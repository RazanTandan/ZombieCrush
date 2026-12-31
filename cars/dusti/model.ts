// Dusti: an old car armoured with rusty plates, a plough in front and a gun turret on the roof.
// Forward is +z, +x is the car's left, and the origin is the middle of the body. The ground is about 0.9 below it.
import { hex, Mesh } from "../../client/graphics/mesh";
import type { Shape } from "../../client/graphics/shape";
import { add, mul, norm, sub, type Vec3 } from "../../shared/math";
import { AXLES, arches, around, bend, BLACK, bolts, CHROME, exhaust, FLAT, flare, GLASS, LAMP, lerpAt, letters, PAINT, PLASTIC, plate, roundLamp, RUSTY, seam, shell, SIDES, STEEL, TAIL, tube, tyre, use, V, wells, type Body, type CarModel } from "../parts";

// ---------- the simple model: Low, and shadows far away ----------
/** WHITE with paint 1 turns into the player's colour. */
const plainBody = (bare = false) => {
  const m = new Mesh(), WHITE: Vec3 = [1, 1, 1], TRIM = hex("#2b2c2f"), DARK = hex("#17181a"), STEEL = hex("#6d6e70"), SILVER = hex("#c9ccd0"), LAMP = hex("#fff0b8"), TAIL = hex("#d92a1c"), RUST = hex("#7d5a45"), RUST2 = hex("#5f4031"), RUST3 = hex("#8f6a50"), PRIMER = hex("#a7a79e"), CLOTH = hex("#6f6a62"), OLIVE = hex("#5c6645"), DAUB = hex("#e2573a");
  m.box(0, -0.12, 0, 0.45, 0.1, 1.95, STEEL);                                   // frame
  for (const z of [1.32, -1.28]) m.tubeX(-0.75, 0.75, -0.33, z, 0.07, 6, STEEL);
  m.box(0, 0.32, 1.34, 0.8, 0.2, 0.7, WHITE, 1, [0.72, 0.64, -0.04]);           // bonnet
  m.box(-0.35, 0.535, 1.5, 0.2, 0.01, 0.22, PRIMER); m.box(0.4, 0.535, 1.05, 0.14, 0.01, 0.12, PRIMER); // worn paint
  m.box(0, 0.3, -1.35, 0.85, 0.24, 0.7, WHITE, 1, [0.8, 0.68, 0]);              // rear
  m.box(0, 0.32, 2.05, 0.7, 0.1, 0.02, SILVER); m.box(0, 0.32, 2.07, 0.36, 0.06, 0.015, DARK); // grille
  m.box(0, 0.17, 0, 0.9, 0.42, 0.68, RUST, 0, [0.86, 0.66, 0]);                 // door plates
  m.box(0, 0.86, -0.12, 0.85, 0.28, 0.78, RUST, 0, [0.62, 0.46, -0.1]);         // armoured cabin
  const slope = (x: number, k: number, out = 0.012): Vec3 => [x, 0.58 + k * 0.56 + out, 0.66 - k * 0.42 + out]; // a point on the windscreen plate
  m.quad(slope(-0.66, 0.38), slope(0.5, 0.38), slope(0.46, 0.6), slope(-0.6, 0.6), DARK);
  m.quad(slope(-0.68, 0.62, 0.03), slope(0.52, 0.62, 0.03), slope(0.46, 0.92, 0.03), slope(-0.6, 0.92, 0.03), RUST2);
  m.quad(slope(0.16, 0.05, 0.02), slope(0.7, 0.05, 0.02), slope(0.62, 0.36, 0.02), slope(0.16, 0.36, 0.02), RUST3);
  for (const s of [-1, 1]) {
    m.quad([s * 0.835, 0.7, 0.3], [s * 0.835, 0.7, -0.3], [s * 0.755, 0.9, -0.24], [s * 0.755, 0.9, 0.2], DARK); // window slit
    m.box(s * 0.895, 0.2, 0.62, 0.02, 0.38, 0.03, RUST2); m.box(s * 0.895, 0.2, -0.62, 0.02, 0.38, 0.03, RUST2);
    m.quad([s * 0.86, 0.54, -0.7], [s * 0.84, 0.54, -1.95], [s * 0.72, 0.8, -1.8], [s * 0.72, 0.92, -0.8], RUST3); // plates beside the bed
    m.box(s * 0.62, 0.22, -2.08, 0.2, 0.2, 0.03, RUST2, 0, [0.22, 0.03, -0.06]); m.box(s * 0.62, 0.36, -2.12, 0.07, 0.04, 0.02, TAIL);
    m.box(s * 0.56, 0.34, 2.08, 0.1, 0.09, 0.03, LAMP); m.box(s * 0.56, 0.34, 2.06, 0.13, 0.12, 0.02, DARK);     // headlights
    m.bar([s * 0.74, 0.5, 0.75], [s * 0.6, 0.6, 1.5], 0.035, STEEL); m.bar([s * 0.6, 0.6, 1.5], [s * 0.36, 0.52, 2.12], 0.035, STEEL); // tubes over the bonnet
    m.bar([s * 0.36, 0.62, 2.18], [s * 0.42, 0.02, 2.26], 0.045, STEEL); m.bar([s * 0.8, 0.45, 1.95], [s * 0.86, 0.15, 2.22], 0.04, STEEL);
    m.bar([s * 0.92, 0.62, 0.72], [s * 0.92, 0.88, 0.74], 0.015, STEEL); m.box(s * 0.95, 0.9, 0.74, 0.07, 0.08, 0.025, TRIM); // mirrors
    m.bar([s * 0.62, 1.12, 0.2], [s * 0.62, 1.46, 0.22], 0.025, STEEL);         // lamp rack
    if (!bare) m.box(s * 0.17, 1.5, -0.18, 0.13, 0.2, 0.018, STEEL, 0, [0.15, 0.018, -0.07]); // gun shield
    letters("DUSTI", 0.05, (u, v) => m.box(s * 0.89, 0.2 + v, -s * u, 0.022, 0.026, 0.026, DAUB)); // painted on the doors
    m.quad([s * 0.98, 0.16, 2.28], [s * 1.12, 0.12, 2.2], [s * 1.2, -0.46, 2.36], [s * 1.0, -0.42, 2.46], RUST3); // ends of the plough
  }
  m.bar([-0.36, 0.62, 2.18], [0.36, 0.62, 2.18], 0.045, STEEL);
  m.bar([-0.66, 1.17, 0.21], [0.66, 1.17, 0.21], 0.025, STEEL); m.bar([-0.62, 1.46, 0.22], [0.62, 1.46, 0.22], 0.025, STEEL);
  for (let i = 0; i < 6; i++) { const x = (i - 2.5) * 0.205; m.box(x, 1.315, 0.2, 0.09, 0.095, 0.05, TRIM); m.box(x, 1.315, 0.255, 0.07, 0.075, 0.01, LAMP); }
  m.box(0, 1.17, -0.3, 0.34, 0.04, 0.3, RUST2);                                 // turret
  if (!bare) { m.bar([0, 1.5, -0.45], [0, 1.53, 0.8], 0.026, DARK); m.box(0, 1.5, -0.36, 0.05, 0.065, 0.2, TRIM); m.box(0.12, 1.46, -0.34, 0.07, 0.08, 0.1, OLIVE); } // gun
  m.tubeX(-0.62, 0.62, 0.68, -1.2, 0.14, 8, CLOTH); m.tubeX(-0.56, 0.56, 0.66, -1.56, 0.13, 8, OLIVE); // rolled blankets
  for (const x of [-0.38, 0.38]) { m.box(x, 0.68, -1.2, 0.025, 0.15, 0.15, DARK); m.box(x, 0.66, -1.56, 0.025, 0.14, 0.14, DARK); }
  m.quad([-1, 0.16, 2.28], [1, 0.16, 2.28], [1, -0.42, 2.46], [-1, -0.42, 2.46], RUST); // plough
  m.bar([-1.08, 0.17, 2.27], [1.08, 0.17, 2.27], 0.045, STEEL); m.bar([-1.02, -0.12, 2.37], [1.02, -0.12, 2.37], 0.03, RUST2);
  for (const x of [-0.62, -0.42, -0.22, 0.22, 0.42, 0.62]) m.box(x, -0.16, 2.44, 0.016, 0.32, 0.12, RUST2, 0, [0.016, 0.03, -0.1]);
  arches(m, 0.9, 0.3, 0.05, PRIMER);
  m.box(0.45, -0.33, -1.66, 0.1, 0.08, 0.24, RUST2); m.bar([0.45, -0.33, -1.84], [0.45, -0.31, -2.28], 0.05, STEEL); // silencer and exhaust
  return m;
};
function plainWheel() {
  const m = new Mesh(), TRIM = hex("#2b2c2f"), DARK = hex("#17181a"), STEEL = hex("#6d6e70"), TYRE = hex("#242224"), MUD = hex("#4b4036");
  m.tubeX(-0.2, 0.2, 0, 0, 0.5, 14, TYRE, STEEL);
  for (let i = 0; i < 14; i++) { // knobbly tread
    const a = (i / 14) * Math.PI * 2, x = i % 2 ? 0.1 : -0.1, y = Math.cos(a), z = Math.sin(a);
    m.quad([x - 0.1, y * 0.53 - z * 0.05, z * 0.53 + y * 0.05], [x + 0.1, y * 0.53 - z * 0.05, z * 0.53 + y * 0.05], [x + 0.1, y * 0.53 + z * 0.05, z * 0.53 - y * 0.05], [x - 0.1, y * 0.53 + z * 0.05, z * 0.53 - y * 0.05], MUD);
  }
  for (const x of [-0.21, 0.21]) { m.box(x, 0, 0, 0.02, 0.09, 0.09, TRIM); for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2; m.box(x, Math.cos(a) * 0.18, Math.sin(a) * 0.18, 0.012, 0.03, 0.03, DARK); } }
  return m;
}

// ---------- the detailed model: Medium and High ----------
function wheel(m: Shape) {
  tyre(m, 0.53, 0.2, 0.27, 12, 0.055); use(m, STEEL, V(0.72, 0.7, 0.68));
  m.lathe([[-0.16, 0.27], [0.16, 0.28], [0.19, 0.285], [0.196, 0.262], [0.188, 0.236], [0.06, 0.222], [0.04, 0.17], [0.075, 0.1], [0.08, 0.07], [0.15, 0.06], [0.155, 0]], 28, (p) => V(-0.5, p[1] * 1.1, p[2] * 1.1), 0.72);
  use(m, STEEL, V(1.1, 1.05, 1)); around(m, 16, () => m.box(0.197, 0.261, 0, 0.008, 0.009, 0.009, 0.004)); around(m, 6, () => m.box(0.084, 0.088, 0, 0.014, 0.012, 0.012, 0.005));
  use(m, BLACK); around(m, 6, () => m.box(0.056, 0.15, 0, 0.004, 0.022, 0.03, 0.008), 0.5); m.lathe([[-0.15, 0.27], [-0.14, 0]], 16, V(1, 0, 0));
}

const body = (m: Shape, bare = false) => {
  const crown = lerpAt([[-2.05, 0.02], [0.7, 0.03], [2.04, 0.05]]), PRIMER = V(0.52, 0.52, 0.48), PLATE = V(1, 0.95, 0.9), DARK = V(0.78, 0.7, 0.64), PALE = V(1.12, 1.02, 0.95);
  const b: Body = { z0: -2.05, z1: 2.04, sill: -0.14, round: 0.06, bulge: 0.02, arch: { r: 0.57, y: -0.26, n: 2.5 }, wide: lerpAt([[-2.05, 0.82], [-0.7, 0.86], [0.7, 0.85], [1.0, 0.8], [2.04, 0.76]]), belt: lerpAt([[-2.05, 0.52], [-0.9, 0.54], [0.8, 0.53], [2.04, 0.46]]), top: (z) => { const w = b.wide(z) - 0.08, h = b.belt(z), c = crown(z); return [[w * 0.75, h + c * 0.4], [w * 0.62, h + c * 0.45], [w * 0.55, h + c], [0, h + c]]; } };
  const top = (x: number, z: number, d = 0.002) => V(x, b.belt(z) + crown(z) * (Math.abs(x) < 0.4 ? 1 : 0.42) + d, z);
  use(m, PAINT); shell(m, b); wells(m, b, 0.48); use(m, FLAT, PRIMER); flare(m, b, 0.075, 0.06);
  use(m, STEEL, V(0.55, 0.53, 0.52)); m.box(0, -0.14, 0, 0.5, 0.09, 1.95, 0.02); for (const z of AXLES) { tube(m, [V(-0.8, -0.33, z), V(0.8, -0.33, z)], 0.055); for (const s of SIDES) tube(m, [V(s * 0.62, -0.3, z + 0.1), V(s * 0.55, 0.15, z + 0.02)], 0.035); }
  // worn patches and gaps on the bonnet
  use(m, FLAT, PRIMER); m.box(-0.35, top(-0.35, 1.5)[1], 1.5, 0.18, 0.004, 0.2, 0.003); use(m, RUSTY, PALE); m.box(0.44, top(0.44, 1.05)[1] + 0.004, 1.05, 0.13, 0.006, 0.12, 0.004); use(m, STEEL); bolts(m, [[0.34, 0.96], [0.54, 0.96], [0.34, 1.14], [0.54, 1.14]].map(([x, z]) => add(top(x, z), V(0, 0.012, 0))), 0.01);
  use(m, PAINT); for (const s of SIDES) seam(m, [0.8, 1.2, 1.6, 1.96].map((z) => top(s * 0.66, z))); for (let i = 0; i < 5; i++) { use(m, BLACK); m.box(0, top(0, 1.0 + i * 0.1)[1], 1.0 + i * 0.1, 0.16, 0.005, 0.022, 0.003); }
  use(m, CHROME, V(0.62, 0.6, 0.57)); m.box(0, 0.3, 2.065, 0.7, 0.115, 0.012, 0.01); use(m, BLACK); for (let i = 0; i < 6; i++) m.box(0, 0.225 + i * 0.03, 2.078, 0.36, 0.009, 0.006, 0.003);
  // steel plates: doors, cabin and rear
  use(m, RUSTY, PLATE); m.box(0, 0.17, 0, 0.9, 0.42, 0.68, 0.018, [0.865, 0.66, 0]); m.box(0, 0.86, -0.12, 0.85, 0.28, 0.78, 0.03, [0.62, 0.46, -0.1]);
  const slope = (x: number, k: number, out = 0.012): Vec3 => V(x, 0.58 + k * 0.56 + out, 0.66 - k * 0.42 + out), slab = (a: Vec3, c: Vec3, d: Vec3, e: Vec3, n: Vec3, t = 0.014) => { const q = [a, c, d, e], o = mul(norm(n), t), mid = mul(q.reduce((x, y) => add(x, y), V(0, 0, 0)), 0.25), near = q.map((p) => add(add(p, mul(sub(mid, p), 0.03)), o)); m.quad(near[0], near[1], near[2], near[3]); for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; m.quad(q[i], q[j], near[j], near[i], 0, 0, 1); } };
  const F = V(0, 0.6, 0.8); use(m, GLASS, V(0, 0, 0)); m.quad(slope(-0.66, 0.38, 0.004), slope(0.5, 0.38, 0.004), slope(0.46, 0.6, 0.004), slope(-0.6, 0.6, 0.004));
  use(m, RUSTY, DARK); slab(slope(-0.68, 0.62, 0.0), slope(0.52, 0.62, 0), slope(0.46, 0.92, 0), slope(-0.6, 0.92, 0), F, 0.035); use(m, RUSTY, PALE); slab(slope(0.16, 0.05, 0), slope(0.7, 0.05, 0), slope(0.62, 0.36, 0), slope(0.16, 0.36, 0), F, 0.025);
  use(m, STEEL); bolts(m, [[-0.62, 0.68], [-0.3, 0.68], [0.1, 0.68], [0.44, 0.68], [-0.56, 0.87], [-0.1, 0.87], [0.4, 0.87], [0.22, 0.1], [0.62, 0.1], [0.22, 0.31], [0.56, 0.31]].map(([x, k]) => slope(x, k, x > 0.1 && k < 0.4 ? 0.026 : 0.034)), 0.012);
  for (const s of SIDES) {
    use(m, GLASS, V(0, 0, 0)); m.quad(V(s * 0.808, 0.7, 0.3), V(s * 0.808, 0.7, -0.3), V(s * 0.722, 0.9, -0.24), V(s * 0.722, 0.9, 0.2)); use(m, RUSTY, DARK); for (const [y, x] of [[0.69, 0.82], [0.9, 0.73]]) m.box(s * x, y, -0.02, 0.018, 0.016, 0.34, 0.006); for (const z of [0.12, -0.12]) tube(m, [V(s * 0.815, 0.69, z), V(s * 0.732, 0.905, z * 0.9)], 0.012, 6);
    m.box(s * 0.897, 0.2, 0.62, 0.016, 0.38, 0.03, 0.008); m.box(s * 0.897, 0.2, -0.62, 0.016, 0.38, 0.03, 0.008); m.box(s * 0.905, -0.19, 0, 0.02, 0.03, 0.66, 0.01); use(m, STEEL); bolts(m, [-0.1, 0.05, 0.2, 0.35, 0.5].flatMap((y) => [-0.62, 0.62].map((z) => V(s * 0.915, y, z))), 0.011);
    use(m, RUSTY, PALE); slab(V(s * 0.86, 0.54, -0.7), V(s * 0.84, 0.54, -1.95), V(s * 0.72, 0.8, -1.8), V(s * 0.72, 0.92, -0.8), V(s, 0.4, 0), 0.02); use(m, RUSTY, DARK); m.box(s * 0.62, 0.22, -2.08, 0.2, 0.2, 0.025, 0.012, [0.22, 0.02, -0.05]);
    use(m, TAIL); m.box(s * 0.62, 0.33, -2.15, 0.1, 0.05, 0.02, 0.012); roundLamp(m, V(s * 0.56, 0.32, 2.075), 0.095, 1, LAMP, STEEL); use(m, STEEL, V(0.5, 0.48, 0.47)); for (const y of [0.28, 0.36]) tube(m, [V(s * 0.45, y, 2.13), V(s * 0.67, y, 2.13)], 0.008, 5);
    use(m, STEEL, V(0.6, 0.58, 0.56)); tube(m, bend([V(s * 0.74, 0.5, 0.75), V(s * 0.6, 0.6, 1.5), V(s * 0.36, 0.52, 2.12)], 0.2), 0.03); tube(m, [V(s * 0.36, 0.62, 2.18), V(s * 0.42, 0.02, 2.26)], 0.04); tube(m, [V(s * 0.8, 0.45, 1.95), V(s * 0.86, 0.15, 2.22)], 0.035);
    tube(m, [V(s * 0.86, 0.58, 0.72), V(s * 0.94, 0.88, 0.74)], 0.012, 6); use(m, PLASTIC); m.box(s * 0.95, 0.9, 0.74, 0.07, 0.08, 0.025, 0.02); use(m, CHROME); m.box(s * 0.95, 0.9, 0.713, 0.055, 0.065, 0.003, 0.002);
    use(m, STEEL, V(0.6, 0.58, 0.56)); tube(m, [V(s * 0.62, 1.12, 0.2), V(s * 0.62, 1.46, 0.22)], 0.02); use(m, STEEL, V(0.8, 0.77, 0.74)); if (!bare) m.box(s * 0.17, 1.5, -0.18, 0.13, 0.2, 0.012, 0.006, [0.15, 0.012, -0.07]); // gun shield
    use(m, FLAT, V(0.78, 0.17, 0.08)); letters("DUSTI", 0.05, (u, v) => m.box(s * 0.882, 0.2 + v, -s * u, 0.016 - v * 0.03, 0.0255, 0.0255, 0.0004)); // painted on the doors
    use(m, RUSTY, PALE); slab(V(s * 0.98, 0.16, 2.28), V(s * 1.12, 0.12, 2.2), V(s * 1.2, -0.46, 2.36), V(s * 1.0, -0.42, 2.46), V(s * 0.6, 0.1, 1), 0.02); // ends of the plough
    use(m, STEEL, V(0.5, 0.48, 0.46)); tube(m, [V(s * 0.55, -0.12, 1.9), V(s * 0.6, -0.1, 2.34)], 0.045);
  }
  use(m, STEEL, V(0.6, 0.58, 0.56)); tube(m, [V(-0.36, 0.62, 2.18), V(0.36, 0.62, 2.18)], 0.04); tube(m, [V(-0.66, 1.17, 0.21), V(0.66, 1.17, 0.21)], 0.02); tube(m, [V(-0.62, 1.46, 0.22), V(0.62, 1.46, 0.22)], 0.02);
  for (let i = 0; i < 6; i++) { const x = (i - 2.5) * 0.205; use(m, PLASTIC); m.box(x, 1.315, 0.2, 0.09, 0.095, 0.05, 0.02); use(m, LAMP); m.box(x, 1.315, 0.252, 0.072, 0.077, 0.008, 0.006); }
  // turret, gun and gear
  use(m, RUSTY, DARK); const old = m.xf; m.xf = (v) => old(V(v[1], 1.13 + v[0], v[2] - 0.3)); m.lathe([[-0.02, 0.36], [0.06, 0.35], [0.075, 0.33], [0.08, 0]], 20, V(-1, 0, 0), 0.7); m.xf = old; use(m, STEEL); bolts(m, Array.from({ length: 10 }, (_, i) => V(Math.cos(i * 0.628) * 0.3, 1.212, -0.3 + Math.sin(i * 0.628) * 0.3)), 0.012);
  if (!bare) { use(m, STEEL, V(0.4, 0.4, 0.42)); tube(m, [V(0, 1.21, -0.35), V(0, 1.45, -0.35)], 0.035); m.box(0, 1.5, -0.36, 0.05, 0.065, 0.2, 0.015); tube(m, [V(0, 1.505, -0.2), V(0, 1.53, 0.7)], 0.02, 10); tube(m, [V(0, 1.5, -0.18), V(0, 1.515, 0.3)], 0.034, 10); tube(m, [V(0, 1.527, 0.68), V(0, 1.53, 0.8)], 0.03, 10); for (const s of SIDES) tube(m, [V(s * 0.03, 1.5, -0.55), V(s * 0.05, 1.53, -0.64)], 0.012, 6); use(m, FLAT, V(0.36, 0.4, 0.27)); m.box(0.12, 1.46, -0.34, 0.07, 0.08, 0.1, 0.012); }
  for (const [z, y, r, l, c] of [[-1.2, 0.68, 0.14, 0.62, V(0.43, 0.41, 0.38)], [-1.56, 0.66, 0.13, 0.56, V(0.36, 0.39, 0.27)]] as [number, number, number, number, Vec3][]) { use(m, FLAT, c); m.skin(Array.from({ length: 17 }, (_, i) => { const a = (i / 16) * Math.PI * 2; return [-1, -0.99, -0.94, -0.62, -0.58, 0, 0.58, 0.62, 0.94, 0.99, 1].map((t, k) => { const q = r * [0.05, 0.7, 1, 1, 0.9, 1.03, 0.9, 1, 1, 0.7, 0.05][k]; return V(t * l, y + Math.cos(a) * q, z + Math.sin(a) * q); }); }), (p) => V(p[0] * 0.8, y, z), 0.3); use(m, PLASTIC); for (const x of [-0.6, 0.6]) { const o2 = m.xf; m.xf = (v) => o2(V(v[0] + x * l, v[1] + y, v[2] + z)); m.lathe([[-0.02, r * 0.93], [-0.02, r * 1.02], [0.02, r * 1.02], [0.02, r * 0.93]], 16, V(0, 0, 0), 0.6); m.xf = o2; } }
  use(m, RUSTY, DARK); m.box(0, 0.13, -2.09, 0.4, 0.13, 0.02, 0.01); plate(m, V(0, 0.34, -2.085), -1, "DUST"); use(m, STEEL, V(0.55, 0.53, 0.51)); tube(m, bend([V(-0.7, -0.04, -1.98), V(-0.78, -0.04, -2.16), V(0.78, -0.04, -2.16), V(0.7, -0.04, -1.98)], 0.1), 0.045, 10); exhaust(m, 0.45, -0.33, -1.44);
  // plough
  use(m, RUSTY, PLATE); slab(V(-1, 0.16, 2.28), V(1, 0.16, 2.28), V(1, -0.42, 2.46), V(-1, -0.42, 2.46), V(0, 0.3, 1), 0.02); use(m, STEEL, V(0.9, 0.86, 0.82)); m.box(0, -0.435, 2.475, 1.0, 0.03, 0.012, 0.006); use(m, STEEL, V(0.6, 0.58, 0.56)); tube(m, [V(-1.08, 0.17, 2.27), V(1.08, 0.17, 2.27)], 0.04, 10); use(m, RUSTY, DARK); tube(m, [V(-1.02, -0.12, 2.385), V(1.02, -0.12, 2.385)], 0.024); for (const x of [-0.62, -0.42, -0.22, 0.22, 0.42, 0.62]) m.box(x, -0.16, 2.44, 0.014, 0.32, 0.12, 0.006, [0.014, 0.03, -0.1]);
}

/** The gun on its roof is only decoration. In modes with guns the real one takes its place. */
const bare = { plainBody: () => plainBody(true), body: (m: Shape) => body(m, true) };
export default { wheelRadius: 0.53, plainBody: () => plainBody(), plainWheel, body: (m: Shape) => body(m), wheel, bare } satisfies CarModel;
