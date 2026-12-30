// Sanku ko Gadi: a modern electric pickup with a light bar over its whole width, modelled on a Maxus eTerron 9.
// Forward is +z, +x is the car's left, and the origin is the middle of the body. The ground is about 0.85 below it.
import { hex, Mesh } from "../../client/graphics/mesh";
import type { Shape } from "../../client/graphics/shape";
import { add, mul, type Vec3 } from "../../shared/math";
import { arches, around, bend, BLACK, CHROME, FLAT, flare, LAMP, lerpAt, letters, pad, PAINT, pane, PLASTIC, plate, seam, shell, SIDES, sideX, STEEL, TAIL, tube, tyre, use, V, wells, type Body, type CarModel } from "../parts";

// ---------- the simple model: Low, and shadows far away ----------
/** WHITE with paint 1 turns into the player's colour. */
function plainBody() {
  const m = new Mesh(), WHITE: Vec3 = [1, 1, 1], TRIM = hex("#2b2c2f"), DARK = hex("#17181a"), GLASS = hex("#38444e"), STEEL = hex("#6d6e70"), SILVER = hex("#c9ccd0"), GLOW = hex("#fbfdff"), TAIL = hex("#d92a1c");
  m.box(0, -0.2, 0, 0.7, 0.14, 1.95, TRIM);                                     // underbody
  m.box(0, 0.32, 1.4, 0.93, 0.2, 0.68, WHITE, 1, [0.87, 0.64, -0.02]);          // bonnet
  m.box(0, 0.55, 1.3, 0.5, 0.025, 0.5, WHITE, 1, [0.42, 0.46, -0.02]);          // raised middle of the bonnet
  m.box(0, 0.12, -0.05, 0.93, 0.4, 0.8, WHITE, 1, [0.9, 0.8, 0]);               // doors
  for (const s of [-1, 1]) {
    m.box(s * 0.86, 0.36, -1.44, 0.07, 0.24, 0.64, WHITE, 1);                   // sides of the cargo bed
    m.box(s * 0.86, 0.615, -1.44, 0.075, 0.015, 0.64, TRIM);
    m.box(s * 0.95, -0.3, 0, 0.08, 0.05, 0.66, TRIM);                           // side step
    m.box(s * 0.945, 0.3, 0.02, 0.01, 0.022, 0.09, SILVER); m.box(s * 0.945, 0.3, -0.68, 0.01, 0.022, 0.09, SILVER); // door handles
    m.box(s * 0.935, 0.12, -0.2, 0.005, 0.36, 0.008, DARK);                     // gap between the doors
    m.quad([s * 0.89, 0.52, -0.85], [s * 0.89, 0.62, -1.4], [s * 0.72, 1.12, -0.88], [s * 0.72, 1.12, -0.6], WHITE, 1); // sloping rear pillar
    m.bar([s * 0.86, 0.52, 0.72], [s * 0.71, 1.1, 0.22], 0.035, DARK); m.bar([s * 0.875, 0.52, -0.2], [s * 0.725, 1.1, -0.22], 0.035, DARK);
    m.bar([s * 0.6, 1.2, 0.12], [s * 0.6, 1.2, -0.78], 0.03, TRIM);             // roof rails
    m.box(s * 1.02, 0.62, 0.55, 0.1, 0.075, 0.05, WHITE, 1); m.box(s * 1.02, 0.62, 0.495, 0.085, 0.06, 0.01, SILVER); // mirrors
    m.box(s * 0.83, 0.3, 2.08, 0.1, 0.16, 0.035, GLOW); m.box(s * 0.81, 0.3, 2.1, 0.065, 0.11, 0.035, DARK); // C-shaped headlights
    for (const y of [0.24, 0.3, 0.36]) m.box(s * 0.81, y, 2.13, 0.045, 0.014, 0.01, GLOW);
    for (let i = 0; i < 5; i++) m.box(s * (0.24 + i * 0.075), 0.1, 2.1, 0.02, 0.035, 0.02, SILVER);
    m.box(s * 0.85, 0.36, -2.1, 0.06, 0.16, 0.02, TAIL);
  }
  m.box(0, 0.8, -0.13, 0.86, 0.3, 0.86, GLASS, 0, [0.71, 0.55, -0.1]);          // windows
  m.box(0, 1.13, -0.25, 0.73, 0.035, 0.6, WHITE, 1, [0.68, 0.55, 0]);           // roof
  m.box(0, 0.14, -1.44, 0.8, 0.03, 0.62, DARK);                                 // floor of the bed
  m.box(0, 0.36, -2.04, 0.93, 0.25, 0.05, WHITE, 1);                            // tailgate
  m.box(0, 0.5, -2.1, 0.8, 0.02, 0.015, TAIL);                                  // rear light bar
  letters("SANKU", 0.03, (u, v) => m.box(-u, 0.34 + v, -2.1, 0.0155, 0.0155, 0.012, SILVER));
  m.box(0, 0.28, 2.08, 0.73, 0.15, 0.03, DARK);                                 // black front panel
  m.box(0, 0.475, 2.09, 0.9, 0.018, 0.03, GLOW); m.box(0, 0.135, 2.09, 0.74, 0.008, 0.03, GLOW); // front light bar
  letters("SANKU", 0.036, (u, v) => m.box(u, 0.3 + v, 2.12, 0.0185, 0.0185, 0.015, SILVER));
  m.box(0, -0.06, 2.06, 0.96, 0.12, 0.14, TRIM, 0, [0.94, 0.12, -0.01]);        // bumper
  m.box(0, -0.05, 2.205, 0.42, 0.055, 0.015, STEEL);
  m.box(0, -0.24, 2.0, 0.78, 0.06, 0.12, DARK); m.box(0, -0.06, -2.08, 0.9, 0.1, 0.08, TRIM);
  arches(m, 0.94, 0.17, 0.055, TRIM);
  return m;
}
function plainWheel() {
  const m = new Mesh(), DARK = hex("#17181a"), STEEL = hex("#6d6e70"), SILVER = hex("#c9ccd0"), TYRE = hex("#242224");
  m.tubeX(-0.18, 0.18, 0, 0, 0.46, 16, TYRE, DARK);
  for (const x of [-0.185, 0.185]) {
    for (let i = 0; i < 6; i++) for (const d of [-0.13, 0.13]) { // flat spokes in pairs
      const a = (i / 6) * Math.PI * 2 + d, c = Math.cos(a), n = Math.sin(a), pt = (r: number, w: number): Vec3 => [x, c * r - n * w, n * r + c * w];
      m.quad(pt(0.05, -0.02), pt(0.05, 0.02), pt(0.33, 0.032), pt(0.33, -0.032), SILVER);
    }
    m.box(x, 0, 0, 0.02, 0.06, 0.06, STEEL);
  }
  return m;
}

// ---------- the detailed model: Medium and High ----------
function wheel(m: Shape) {
  tyre(m, 0.46, 0.18, 0.31, 20, 0.018); use(m, BLACK); m.lathe([[0.06, 0.31], [0.05, 0]], 20, V(-1, 0, 0)); m.lathe([[-0.13, 0.31], [-0.12, 0]], 20, V(1, 0, 0));
  use(m, CHROME, V(0.62, 0.63, 0.66)); m.lathe([[0.02, 0.306], [0.166, 0.318], [0.178, 0.31], [0.172, 0.294], [0.1, 0.286], [0.06, 0.288]], 32, (p) => V(0, p[1] * 1.2, p[2] * 1.2), 0.7);
  around(m, 6, () => { for (const d of [-1, 1]) { const a = V(0.125, 0.06, d * 0.012), b = V(0.15, 0.3, d * 0.062), n = V(0.05, 0, 0); m.skin([[-0.02, 0], [-0.014, 1], [0.014, 1], [0.02, 0]].map(([w, k]) => [0, 0.5, 1].map((t) => add(add(mul(a, 1 - t), mul(b, t)), add(V(0, 0, w * (1 + t * 0.3)), mul(n, k - 1))))), V(-1, 0.2, 0), 0.6); } });
  m.lathe([[0.08, 0.09], [0.138, 0.075], [0.145, 0.06], [0.145, 0]], 20, V(-1, 0, 0), 0.7); use(m, CHROME, V(0.35, 0.35, 0.37)); around(m, 5, () => m.box(0.142, 0.05, 0, 0.01, 0.008, 0.008, 0.003), 0.3);
  use(m, STEEL, V(0.9, 0.9, 0.9)); m.lathe([[0.075, 0.2], [0.078, 0.1]], 24, V(-1, 0, 0));
}

function body(m: Shape) {
  const bed = (z: number) => z < -0.86 && z > -2.0, crown = lerpAt([[0.7, 0.045], [2.07, 0.03]]);
  const b: Body = { z0: -2.08, z1: 2.07, sill: -0.27, round: 0.05, bulge: 0.035, cuts: [-0.86, -2.0], arch: { r: 0.56, y: -0.35, n: 2.7 }, wide: lerpAt([[-2.08, 0.9], [-1.85, 0.935], [1.75, 0.935], [2.07, 0.885]]), belt: lerpAt([[-2.08, 0.6], [-1.0, 0.6], [-0.7, 0.52], [0.8, 0.51], [2.07, 0.45]]), top: (z) => { const w = b.wide(z), h = b.belt(z), c = crown(z); return bed(z) ? [[0.8, h], [0.785, h - 0.02], [0.78, 0.16], [0, 0.155]] : [[w * 0.72, h + c * 0.45], [w * 0.5, h + c * 0.95], [w * 0.46, h + c * 0.75], [0, h + c]]; } };
  const on = (y: number, z: number, s: number, d = 0.002): Vec3 => V(s * (sideX(b, y, z) + d), y, z), top = (x: number, z: number, d = 0.002) => V(x, b.belt(z) + crown(z) * (Math.abs(x) < 0.43 ? 0.9 : 0.5) + d, z);
  use(m, PAINT); shell(m, b); wells(m, b, 0.5);
  use(m, PLASTIC); flare(m, b, 0.06, 0.085); m.box(0, -0.24, 0, 0.8, 0.06, 1.0, 0.02);
  seam(m, [-0.82, -0.4, 0, 0.4, 0.82].map((x) => top(x, 0.8, Math.abs(x) > 0.8 ? -0.012 : 0.001))); for (const s of SIDES) seam(m, [0.8, 1.2, 1.6, 1.98].map((z) => top(s * 0.8, z, -0.002)));
  // black liner on the floor of the bed, with ribs
  use(m, PLASTIC); for (let i = 0; i < 9; i++) m.box((i - 4) * 0.165, 0.163, -1.43, 0.05, 0.012, 0.55, 0.006);
  for (const s of SIDES) {
    m.box(s * 0.855, 0.605, -1.43, 0.05, 0.014, 0.6, 0.01); // rail on top of the bed
    for (const z of [0.72, -0.2, -0.82]) seam(m, [on(-0.24, z, s), on(-0.05, z, s), on(0.2, z, s), on(0.44, z, s), on(0.5, z, s, -0.02)]); seam(m, [0.72, 0.25, -0.2, -0.7].map((z) => on(-0.22, z, s)));
    use(m, PLASTIC); m.box(s * 0.94, -0.17, 0.02, 0.018, 0.075, 0.74, 0.012); m.box(s * 0.97, -0.31, 0.02, 0.085, 0.022, 0.72, 0.015); // cladding and side step
    use(m, CHROME, V(0.8, 0.8, 0.82)); for (const z of [0.0, -0.66]) m.box(s * (sideX(b, 0.3, z) + 0.006), 0.3, z, 0.012, 0.016, 0.085, 0.008);
    use(m, PAINT); m.box(s * 1.02, 0.63, 0.55, 0.1, 0.07, 0.05, 0.03); use(m, PLASTIC); m.box(s * 0.92, 0.575, 0.57, 0.06, 0.018, 0.03, 0.01); use(m, CHROME); m.box(s * 1.02, 0.63, 0.498, 0.08, 0.052, 0.004, 0.003);
    // C-shaped headlight: a bright outline around a dark inner part
    use(m, BLACK); m.box(s * 0.79, 0.27, 2.075, 0.115, 0.15, 0.035, 0.02); use(m, LAMP); m.box(s * 0.79, 0.405, 2.108, 0.105, 0.012, 0.012, 0.005); m.box(s * 0.79, 0.135, 2.108, 0.105, 0.012, 0.012, 0.005); m.box(s * 0.885, 0.27, 2.095, 0.012, 0.135, 0.02, 0.005); for (const y of [0.21, 0.27, 0.33]) m.box(s * 0.775, y, 2.108, 0.055, 0.016, 0.012, 0.006);
    use(m, CHROME, V(0.7, 0.7, 0.72)); for (let i = 0; i < 5; i++) m.box(s * (0.22 + i * 0.07), 0.1, 2.12, 0.014, 0.04, 0.008, 0.004);
    use(m, TAIL); m.box(s * 0.85, 0.36, -2.092, 0.05, 0.17, 0.022, 0.012); use(m, PLASTIC); tube(m, bend([V(s * 0.6, 1.13, 0.16), V(s * 0.61, 1.19, 0.06), V(s * 0.61, 1.19, -0.72), V(s * 0.6, 1.13, -0.82)], 0.07), 0.018); // roof rail
  }
  // front: dark panel, name and the light bar over the whole width
  use(m, BLACK); m.box(0, 0.27, 2.082, 0.69, 0.15, 0.03, 0.02); use(m, LAMP); m.box(0, 0.437, 2.09, 0.86, 0.013, 0.018, 0.006); m.box(0, 0.128, 2.108, 0.68, 0.006, 0.012, 0.003); use(m, CHROME); letters("SANKU", 0.036, (u, v) => m.box(u, 0.285 + v, 2.115, 0.0185, 0.0185, 0.01, 0.0004));
  use(m, PLASTIC); m.box(0, -0.05, 2.06, 0.94, 0.125, 0.13, 0.05, [0.92, 0.12, -0.01]); use(m, BLACK); m.box(0, -0.03, 2.185, 0.5, 0.05, 0.012, 0.01); use(m, STEEL, V(1.1, 1.1, 1.1)); m.box(0, -0.2, 2.09, 0.6, 0.055, 0.09, 0.025, [0.66, 0.05, 0.04]); use(m, STEEL, V(0.7, 0.25, 0.2)); for (const s of SIDES) tube(m, bend([V(s * 0.6, -0.1, 2.16), V(s * 0.6, -0.1, 2.24), V(s * 0.72, -0.1, 2.24), V(s * 0.72, -0.1, 2.16)], 0.04), 0.014, 6); // tow hooks
  // back
  use(m, TAIL); m.box(0, 0.505, -2.118, 0.8, 0.016, 0.012, 0.006); use(m, CHROME, V(0.85, 0.85, 0.86)); letters("SANKU", 0.03, (u, v) => m.box(-u, 0.34 + v, -2.118, 0.0155, 0.0155, 0.008, 0.0004)); use(m, PAINT); seam(m, [V(-0.76, 0.58, -2.09), V(-0.76, 0.14, -2.092), V(0, 0.14, -2.117), V(0.76, 0.14, -2.092), V(0.76, 0.58, -2.09)]);
  use(m, PLASTIC); m.box(0, -0.05, -2.09, 0.9, 0.105, 0.085, 0.035); m.box(0, -0.21, -2.07, 0.86, 0.075, 0.06, 0.03); m.box(0, 0.062, -2.12, 0.42, 0.008, 0.05, 0.004); plate(m, V(0, -0.02, -2.18), -1, "SANK"); use(m, STEEL, V(0.6, 0.6, 0.6)); tube(m, [V(0, -0.2, -1.9), V(0, -0.2, -2.18)], 0.03); use(m, TAIL, V(0.4, 0.4, 0.4)); for (const s of SIDES) m.box(s * 0.7, -0.03, -2.178, 0.07, 0.016, 0.005, 0.003);
  // cabin
  const inside = V(0, 0.6, -0.2), w = 0.86, u = 0.7, y0 = 0.52, y1 = 1.1; pane(m, V(-w + 0.05, y0 + 0.02, 0.84), V(w - 0.05, y0 + 0.02, 0.84), V(u - 0.03, y1, 0.22), V(-u + 0.03, y1, 0.22), 0.07, inside, true); pane(m, V(w - 0.1, y0 + 0.03, -0.9), V(-w + 0.1, y0 + 0.03, -0.9), V(-u + 0.04, y1, -0.8), V(u - 0.04, y1, -0.8), 0.02, inside);
  for (const s of SIDES) {
    pane(m, V(s * w, y0 - 0.01, 0.78), V(s * w, y0 - 0.01, -0.6), V(s * u, y1, -0.6), V(s * u, y1, 0.2), 0.02, inside); use(m, PLASTIC); tube(m, [V(s * (w - 0.005), y0, 0.83), V(s * (u - 0.004), y1 + 0.005, 0.215)], 0.032); m.skin([[-0.16, 1], [-0.24, 1]].map(([z]) => [V(s * (w + 0.032), y0 - 0.01, z), V(s * (u + 0.75 * 0.05), y1, z)]), inside); m.box(s * (w + 0.004), y0 + 0.004, 0.05, 0.012, 0.014, 0.76, 0.006);
    use(m, PAINT); m.skin([[-0.52, -0.5], [-0.62, -0.62], [-0.98, -0.82], [-1.36, -0.92], [-1.42, -0.94]].map(([z, t], i) => [V(s * (0.89 - (i === 4 ? 0.02 : 0)), 0.51 + (i > 2 ? 0.08 : 0), z), V(s * 0.83, 0.75, (z * 0.6 + t * 0.4)), V(s * 0.715, 1.1, t)]), inside, 0.6); // sloping rear pillar
  }
  use(m, PAINT); pad(m, 0.73, -0.9, 0.27, 1.105, 0.045, 0.06, lerpAt([[-0.9, 0.7], [-0.3, 0.73], [0.27, 0.7]])); use(m, BLACK); pad(m, 0.5, -0.45, 0.14, 1.133, 0.022, 0.012); use(m, PLASTIC); m.skin([[0.86, 0.545], [0.8, 0.585]].map(([z, y]) => [-0.8, -0.4, 0, 0.4, 0.8].map((x) => V(x, y, z + 0.06 * (1 - (x / 0.8) ** 2)))), V(0, 0, 0)); for (const x of [-0.5, 0.06]) tube(m, [V(x, 0.575, 0.87), V(x + 0.42, 0.625, 0.8)], 0.009, 5); m.box(0, 1.17, -0.72, 0.02, 0.03, 0.06, 0.012);
  // load: spare wheel, crate, fuel can
  const old = m.xf; m.xf = (v) => old(V(v[1] * 0.9 + 0.32, v[0] * 0.9 + 0.31, v[2] * 0.9 - 1.42)); wheel(m); m.xf = old;
  use(m, FLAT, V(0.42, 0.33, 0.22)); m.box(-0.42, 0.31, -1.2, 0.26, 0.13, 0.2, 0.015); use(m, FLAT, V(0.3, 0.24, 0.17)); for (const y of [0.26, 0.36]) m.box(-0.42, y, -1.2, 0.265, 0.008, 0.205, 0.002); use(m, FLAT, V(0.62, 0.14, 0.09)); m.box(-0.5, 0.33, -1.68, 0.13, 0.15, 0.08, 0.03); m.box(-0.5, 0.5, -1.68, 0.08, 0.02, 0.02, 0.01);
}

export default { wheelRadius: 0.46, plainBody, plainWheel, body, wheel } satisfies CarModel;
