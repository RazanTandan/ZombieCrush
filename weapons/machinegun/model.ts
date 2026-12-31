// The machine gun: a heavy old gun on a round mount, with a green ammo box on its left side.
// Forward is +z, +x is its left, and the origin is the joint around which it looks up and down. The roof is 0.42 below it.
import { hex, Mesh } from "../../client/graphics/mesh";
import type { Shape } from "../../client/graphics/shape";
import { BLACK, bolts, FLAT, PLASTIC, RUSTY, SIDES, STEEL, tube, use, V } from "../../cars/parts";
import { OLIVE, type WeaponModel } from "../parts";

// ---------- the simple model: for Low ----------
function plainMount() {
  const m = new Mesh(), METAL = hex("#6d6e70"), DARK = hex("#2b2c2f"), RUST = hex("#7d5a45");
  m.cone(0, -0.43, 0, 0.33, -0.36, 0.3, 12, RUST);             // ring on the roof
  m.box(0, -0.25, 0, 0.06, 0.13, 0.06, METAL);                 // post
  m.box(0, -0.13, 0, 0.13, 0.025, 0.09, DARK);                 // fork
  for (const s of SIDES) m.box(s * 0.115, -0.03, 0, 0.018, 0.1, 0.06, DARK);
  return m;
}
function plainGun() {
  const m = new Mesh(), METAL = hex("#55575a"), DARK = hex("#26272a"), GREEN = hex("#5c6640");
  m.box(0, 0.01, -0.08, 0.085, 0.09, 0.32, DARK);              // housing
  m.box(0, 0.115, -0.02, 0.07, 0.02, 0.2, METAL);              // lid
  m.box(0, 0.02, 0.42, 0.045, 0.045, 0.2, METAL);              // barrel in its cooling jacket
  m.bar([0, 0.02, 0.6], [0, 0.02, 1.03], 0.026, DARK);         // barrel
  m.box(0, 0.02, 1.07, 0.036, 0.036, 0.05, METAL);             // muzzle
  m.box(0.2, -0.02, -0.02, 0.095, 0.11, 0.15, GREEN);          // ammo box
  m.box(0, 0.16, 0.12, 0.008, 0.035, 0.008, DARK); m.box(0, 0.085, 0.98, 0.006, 0.045, 0.006, DARK); // sights
  for (const s of SIDES) m.bar([s * 0.06, 0.0, -0.4], [s * 0.06, 0.03, -0.55], 0.018, DARK); // handles
  m.box(0, 0.04, -0.55, 0.075, 0.015, 0.015, DARK);
  return m;
}

// ---------- the detailed model: for Medium and High ----------
const GUNMETAL = V(0.42, 0.42, 0.44), WORN = V(0.7, 0.68, 0.66);
function mount(m: Shape) {
  const old = m.xf; m.xf = (v) => old(V(v[1], v[0], v[2]));    // lathe() turns around the x axis: this puts it upright
  use(m, RUSTY, V(0.8, 0.74, 0.68)); m.lathe([[-0.45, 0.35], [-0.4, 0.345], [-0.375, 0.325], [-0.37, 0.25], [-0.37, 0]], 26, V(-0.6, 0, 0), 0.6);
  use(m, STEEL, WORN); m.lathe([[-0.37, 0.21], [-0.335, 0.205], [-0.325, 0.18], [-0.32, 0.075], [-0.16, 0.06], [-0.15, 0]], 20, V(-0.4, 0, 0), 0.6); m.xf = old;
  use(m, STEEL); bolts(m, Array.from({ length: 10 }, (_, i) => V(Math.cos(i * 0.6283) * 0.285, -0.366, Math.sin(i * 0.6283) * 0.285)), 0.014);
  use(m, STEEL, GUNMETAL); m.box(0, -0.135, 0, 0.13, 0.022, 0.085, 0.01);
  for (const s of SIDES) { m.box(s * 0.118, -0.04, 0, 0.015, 0.105, 0.055, 0.01, [0.015, 0.035, 0]); tube(m, [V(s * 0.095, 0, 0), V(s * 0.15, 0, 0)], 0.026, 10); }
}
function gun(m: Shape) {
  use(m, STEEL, GUNMETAL); m.box(0, 0.01, -0.08, 0.075, 0.085, 0.32, 0.012); m.box(0, 0.1, -0.02, 0.068, 0.022, 0.21, 0.012); m.box(0, 0.128, -0.2, 0.03, 0.01, 0.03, 0.006); // housing and lid
  use(m, STEEL, WORN); bolts(m, SIDES.flatMap((s) => [[-0.36, 0.06], [-0.36, -0.05], [0.2, 0.06], [0.2, -0.05], [-0.1, -0.05]].map(([z, y]) => V(s * 0.077, y, z))), 0.01); tube(m, [V(-0.075, 0.03, -0.05), V(-0.14, 0.03, -0.05)], 0.012, 8);
  use(m, STEEL, V(0.5, 0.5, 0.52)); tube(m, [V(0, 0.02, 0.23), V(0, 0.02, 0.64)], 0.047, 14); use(m, BLACK); // jacket, with rows of cooling holes
  for (let i = 0; i < 6; i++) for (let k = 0; k < 8; k++) { const a = (k / 8) * Math.PI * 2 + (i % 2) * 0.39, x = Math.cos(a) * 0.0465, y = 0.02 + Math.sin(a) * 0.0465, z = 0.29 + i * 0.058; m.box(x, y, z, 0.003 + Math.abs(Math.sin(a)) * 0.008, 0.003 + Math.abs(Math.cos(a)) * 0.008, 0.016, 0.002); }
  use(m, STEEL, GUNMETAL); tube(m, [V(0, 0.02, 0.62), V(0, 0.02, 1.02)], 0.026, 12); m.tube([V(0, 0.02, 1.0), V(0, 0.02, 1.02), V(0, 0.02, 1.1), V(0, 0.02, 1.12)], [0.03, 0.04, 0.04, 0.034], 12, () => 0, true); use(m, BLACK); tube(m, [V(0, 0.02, 1.1), V(0, 0.02, 1.1215)], 0.016, 10);
  use(m, STEEL, GUNMETAL); m.box(0, 0.15, 0.13, 0.006, 0.03, 0.006, 0.002); for (const s of SIDES) m.box(s * 0.018, 0.15, 0.13, 0.004, 0.035, 0.012, 0.002); m.box(0, 0.08, 0.98, 0.004, 0.04, 0.006, 0.002); // sights
  for (const s of SIDES) { use(m, STEEL, GUNMETAL); tube(m, [V(s * 0.055, -0.01, -0.39), V(s * 0.06, 0.0, -0.47), V(s * 0.06, 0.05, -0.52)], 0.012, 8); use(m, PLASTIC); tube(m, [V(s * 0.06, -0.06, -0.5), V(s * 0.06, 0.055, -0.52)], 0.019, 10); } // handles
  use(m, STEEL, GUNMETAL); m.box(0, 0.05, -0.515, 0.06, 0.01, 0.012, 0.004); m.box(0.11, -0.12, -0.02, 0.05, 0.012, 0.1, 0.005);
  use(m, FLAT, OLIVE); m.box(0.2, -0.02, -0.02, 0.09, 0.1, 0.145, 0.012); m.box(0.2, 0.085, -0.02, 0.095, 0.012, 0.15, 0.008); use(m, STEEL, WORN); m.box(0.293, 0.03, -0.02, 0.006, 0.035, 0.02, 0.003); // ammo box
  use(m, STEEL, V(0.95, 0.72, 0.4)); for (let i = 0; i < 5; i++) m.box(0.095 + i * 0.018, 0.075 + Math.sin((i / 4) * Math.PI) * 0.018, -0.02, 0.007, 0.008, 0.05, 0.004); // the belt that runs into it
}

export default { plainMount, mount, plainGun, gun } satisfies WeaponModel;
