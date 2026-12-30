// The cars players can choose. They look different but drive the same, so nobody has an advantage.
// Forward is +z, +x is the car's left, and the origin is the middle of the body. The ground is about 0.85 below it.
import type { Vec3 } from "../shared/math";
import { carMesh, hex, Mesh, wheelMesh } from "./graphics/mesh";

const WHITE: Vec3 = [1, 1, 1], TRIM = hex("#2b2c2f"), DARK = hex("#17181a"), GLASS = hex("#38444e"), STEEL = hex("#6d6e70"), SILVER = hex("#c9ccd0"), GLOW = hex("#fbfdff"), LAMP = hex("#fff0b8");
const TAIL = hex("#d92a1c"), TYRE = hex("#242224"), MUD = hex("#4b4036"), RUST = hex("#7d5a45"), RUST2 = hex("#5f4031"), RUST3 = hex("#8f6a50"), PRIMER = hex("#a7a79e"), CLOTH = hex("#6f6a62"), OLIVE = hex("#5c6645"), DAUB = hex("#e2573a");

const FONT: Record<string, string> = { // 3 wide, 5 high, from the top left
  S: "111100111001111", A: "111101111101101", N: "111101101101101", K: "101101110101101", U: "101101101101111", D: "110101101101110", T: "111010010010010", I: "111010010010111",
};
/** Block letters. put(u, v) places one square: u to the reader's right, v up, both measured from the middle of the word. */
export function letters(word: string, size: number, put: (u: number, v: number) => void) {
  const wide = word.length * 4 - 1;
  [...word].forEach((ch, n) => [...FONT[ch]].forEach((on, i) => { if (on === "1") put((n * 4 + (i % 3) + 0.5 - wide / 2) * size, (2 - Math.floor(i / 3)) * size); }));
}
/** Angular wheel arches over all four wheels. */
function arches(m: Mesh, x: number, y: number, w: number, color: Vec3) {
  for (const s of [-1, 1]) for (const z of [1.32, -1.28]) {
    const pts: Vec3[] = [[s * x, y - 0.42, z + 0.66], [s * x, y, z + 0.42], [s * x, y, z - 0.42], [s * x, y - 0.42, z - 0.66]];
    for (let i = 0; i < 3; i++) m.bar(pts[i], pts[i + 1], w, color);
  }
}

/** "Sanku ko Gadi": a modern electric pickup with a full-width light bar. */
function sanku() {
  const m = new Mesh();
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
function sankuWheel() {
  const m = new Mesh();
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

/** "Dusti": an old car armoured with rusty plates, a plough in front and a gun turret on the roof. */
function dusti() {
  const m = new Mesh();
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
    m.box(s * 0.17, 1.5, -0.18, 0.13, 0.2, 0.018, STEEL, 0, [0.15, 0.018, -0.07]); // gun shield
    letters("DUSTI", 0.05, (u, v) => m.box(s * 0.89, 0.2 + v, -s * u, 0.022, 0.026, 0.026, DAUB)); // painted on the doors
    m.quad([s * 0.98, 0.16, 2.28], [s * 1.12, 0.12, 2.2], [s * 1.2, -0.46, 2.36], [s * 1.0, -0.42, 2.46], RUST3); // ends of the plough
  }
  m.bar([-0.36, 0.62, 2.18], [0.36, 0.62, 2.18], 0.045, STEEL);
  m.bar([-0.66, 1.17, 0.21], [0.66, 1.17, 0.21], 0.025, STEEL); m.bar([-0.62, 1.46, 0.22], [0.62, 1.46, 0.22], 0.025, STEEL);
  for (let i = 0; i < 6; i++) { const x = (i - 2.5) * 0.205; m.box(x, 1.315, 0.2, 0.09, 0.095, 0.05, TRIM); m.box(x, 1.315, 0.255, 0.07, 0.075, 0.01, LAMP); }
  m.box(0, 1.17, -0.3, 0.34, 0.04, 0.3, RUST2);                                 // turret
  m.bar([0, 1.5, -0.45], [0, 1.53, 0.8], 0.026, DARK); m.box(0, 1.5, -0.36, 0.05, 0.065, 0.2, TRIM); m.box(0.12, 1.46, -0.34, 0.07, 0.08, 0.1, OLIVE);
  m.tubeX(-0.62, 0.62, 0.68, -1.2, 0.14, 8, CLOTH); m.tubeX(-0.56, 0.56, 0.66, -1.56, 0.13, 8, OLIVE); // rolled blankets
  for (const x of [-0.38, 0.38]) { m.box(x, 0.68, -1.2, 0.025, 0.15, 0.15, DARK); m.box(x, 0.66, -1.56, 0.025, 0.14, 0.14, DARK); }
  m.quad([-1, 0.16, 2.28], [1, 0.16, 2.28], [1, -0.42, 2.46], [-1, -0.42, 2.46], RUST); // plough
  m.bar([-1.08, 0.17, 2.27], [1.08, 0.17, 2.27], 0.045, STEEL); m.bar([-1.02, -0.12, 2.37], [1.02, -0.12, 2.37], 0.03, RUST2);
  for (const x of [-0.62, -0.42, -0.22, 0.22, 0.42, 0.62]) m.box(x, -0.16, 2.44, 0.016, 0.32, 0.12, RUST2, 0, [0.016, 0.03, -0.1]);
  arches(m, 0.9, 0.3, 0.05, PRIMER);
  m.box(0.45, -0.33, -1.66, 0.1, 0.08, 0.24, RUST2); m.bar([0.45, -0.33, -1.84], [0.45, -0.31, -2.28], 0.05, STEEL); // silencer and exhaust
  return m;
}
function dustiWheel() {
  const m = new Mesh();
  m.tubeX(-0.2, 0.2, 0, 0, 0.5, 14, TYRE, STEEL);
  for (let i = 0; i < 14; i++) { // knobbly tread
    const a = (i / 14) * Math.PI * 2, x = i % 2 ? 0.1 : -0.1, y = Math.cos(a), z = Math.sin(a);
    m.quad([x - 0.1, y * 0.53 - z * 0.05, z * 0.53 + y * 0.05], [x + 0.1, y * 0.53 - z * 0.05, z * 0.53 + y * 0.05], [x + 0.1, y * 0.53 + z * 0.05, z * 0.53 - y * 0.05], [x - 0.1, y * 0.53 + z * 0.05, z * 0.53 - y * 0.05], MUD);
  }
  for (const x of [-0.21, 0.21]) { m.box(x, 0, 0, 0.02, 0.09, 0.09, TRIM); for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2; m.box(x, Math.cos(a) * 0.18, Math.sin(a) * 0.18, 0.012, 0.03, 0.03, DARK); } }
  return m;
}

/** Same order as CARS in shared/protocol.ts. r: the radius of the wheel model. */
// pipes: where exhaust smoke comes out: under the rear bumper, where the owner wants it. engine: where smoke comes out of a damaged car. The Sanku is electric, so the owner wants no smoke from it at all: no pipes, no engine.
export const MODELS: { body: () => Mesh; wheel: () => Mesh; r: number; pipes: Vec3[]; engine?: Vec3 }[] = [
  { body: carMesh, wheel: wheelMesh, r: 0.45, pipes: [[-0.45, -0.31, -2.3]], engine: [0, 0.42, 1.5] },
  { body: sanku, wheel: sankuWheel, r: 0.46, pipes: [] },
  { body: dusti, wheel: dustiWheel, r: 0.53, pipes: [[0.45, -0.31, -2.32]], engine: [0, 0.58, 1.45] },
];
