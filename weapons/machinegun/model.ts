// The machine gun: a heavy old gun on a round mount, with a green ammo box on its left side and a belt that runs from the box into the gun.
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
  const m = new Mesh(), METAL = hex("#55575a"), DARK = hex("#26272a");
  m.box(0, 0.01, -0.08, 0.085, 0.09, 0.32, DARK);              // housing
  m.box(0, 0.115, -0.02, 0.07, 0.02, 0.2, METAL);              // lid
  m.box(0, 0.02, 0.42, 0.045, 0.045, 0.2, METAL);              // barrel in its cooling jacket
  m.bar([0, 0.02, 0.6], [0, 0.02, 1.03], 0.026, DARK, 1);      // barrel
  m.box(0, 0.02, 1.07, 0.036, 0.036, 0.05, METAL, 1);          // muzzle
  m.box(0.13, -0.135, -0.02, 0.08, 0.012, 0.1, DARK);          // the shelf for the ammo box
  m.box(0, 0.16, 0.12, 0.008, 0.035, 0.008, DARK); m.box(0, 0.085, 0.98, 0.006, 0.045, 0.006, DARK); // sights
  for (const s of SIDES) m.bar([s * 0.06, 0.0, -0.4], [s * 0.06, 0.03, -0.55], 0.018, DARK); // handles
  m.box(0, 0.04, -0.55, 0.075, 0.015, 0.015, DARK);
  return m;
}

function plainBox() {
  const m = new Mesh(), GREEN = hex("#5c6640"), DARK = hex("#3f472c");
  m.box(0.2, -0.025, -0.02, 0.092, 0.1, 0.148, GREEN); m.box(0.2, 0.082, -0.02, 0.097, 0.012, 0.153, DARK); return m;
}

// ---------- the belt: bullets on part of a circle, from inside the box over its edge into the side of the gun ----------
const ROUND = 0.056, STEP = 0.36, AT: [number, number] = [0.122, 0.056], each = (put: (x: number, y: number, a: number) => void) => { for (let i = -1; i <= 9; i++) { const a = i * STEP - 0.1; put(Math.cos(a) * ROUND, Math.sin(a) * ROUND, a); } };
function plainBelt() {
  const m = new Mesh(), BRASS = hex("#c9973f"), COPPER = hex("#9c5a38");
  each((x, y) => { m.box(x, y, -0.03, 0.0085, 0.0085, 0.045, BRASS); m.box(x, y, 0.035, 0.006, 0.006, 0.022, COPPER, 0, [0.002, 0.018, 0]); }); return m;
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
  use(m, STEEL, GUNMETAL); m.box(0, 0.05, -0.515, 0.06, 0.01, 0.012, 0.004); m.box(0.13, -0.135, -0.02, 0.08, 0.01, 0.1, 0.005); m.box(0.213, -0.115, -0.02, 0.005, 0.028, 0.09, 0.003); // shelf for the ammo box
  use(m, BLACK); m.box(0.0755, 0.06, -0.02, 0.003, 0.02, 0.075, 0.002); m.box(-0.0755, 0.02, -0.1, 0.003, 0.018, 0.055, 0.002); // where the belt goes in, and the empty shells come out
}
function box(m: Shape) {
  use(m, FLAT, OLIVE); m.box(0.2, -0.025, -0.02, 0.09, 0.098, 0.145, 0.012); m.box(0.2, 0.08, -0.02, 0.095, 0.012, 0.15, 0.008); // box and lid
  for (const z of [-0.12, 0.08]) m.box(0.2, -0.025, z, 0.0925, 0.085, 0.008, 0.004); // ribs
  use(m, FLAT, V(0.85, 0.7, 0.28)); m.box(0.2915, 0.0, -0.02, 0.0015, 0.013, 0.06, 0.001); m.box(0.2915, -0.045, -0.035, 0.0015, 0.007, 0.045, 0.001); // painted stripes
  use(m, STEEL, WORN); m.box(0.294, 0.05, -0.02, 0.006, 0.035, 0.02, 0.003); tube(m, [V(0.2, 0.09, -0.1), V(0.2, 0.118, -0.08), V(0.2, 0.118, 0.04), V(0.2, 0.09, 0.06)], 0.005, 6); // catch and handle
}
function belt(m: Shape) {
  each((x, y, a) => {
    use(m, STEEL, V(1, 0.78, 0.4)); tube(m, [V(x, y, -0.075), V(x, y, 0.004)], 0.0085, 10); tube(m, [V(x, y, 0.004), V(x, y, 0.014)], 0.006, 8);       // brass case
    use(m, STEEL, V(0.86, 0.5, 0.34)); m.tube([V(x, y, 0.014), V(x, y, 0.036), V(x, y, 0.054)], [0.006, 0.0052, 0.001], 8);                                  // copper bullet
    use(m, STEEL, GUNMETAL); const c = Math.cos(a + STEP / 2) * ROUND, s = Math.sin(a + STEP / 2) * ROUND; m.box(c, s, -0.03, 0.009, 0.009, 0.012, 0.003); // link to the next one
  });
}

export default { plainMount, mount, plainGun, gun, plainBox, box, belt: { at: AT, step: STEP, plain: plainBelt, fine: belt }, shells: [-0.1, 0.02, -0.1] } satisfies WeaponModel;
