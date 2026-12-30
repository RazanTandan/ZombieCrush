import { hex, type Mesh } from "../../client/graphics/mesh";
import type { Shape } from "../../client/graphics/shape";
import { mix, mul, type Vec3 } from "../../shared/math";
import { INSIDE, RUSTED, V, type ObjectModel } from "../parts";

const RUST = hex("#8a4a2b"), RUST2 = hex("#6b3a24"), DARK = hex("#241f1d");

function plain(m: Mesh) {
  m.box(0, 0.5, 0, 0.95, 0.32, 2.05, RUST, 0, [0.88, 1.95, 0]);
  m.box(0, 1.05, -0.2, 0.82, 0.28, 1.0, DARK, 0, [0.62, 0.7, -0.05]);
  m.box(0, 1.36, -0.25, 0.64, 0.04, 0.72, RUST2);
  m.box(0.2, 0.86, 1.3, 0.7, 0.05, 0.6, RUST2);
}

function detailed(m: Shape, r: () => number) {
  const rust = mix(V(1, 0.95, 0.9), V(0.9, 0.7, 0.55), r()); m.mat = RUSTED; m.tint = rust;
  m.box(0, 0.48, 1.33, 0.9, 0.24, 0.7, 0.07, [0.82, 0.62, -0.03]); m.box(0, 0.5, -1.45, 0.9, 0.26, 0.58, 0.07, [0.8, 0.5, 0.03]); m.box(0, 0.24, 0, 0.86, 0.07, 1.9, 0.03);
  for (const s of [-1, 1]) {
    m.box(s * 0.88, 0.5, -0.05, 0.05, 0.26, 0.82, 0.03); // sills and doors
    m.tube([V(s * 0.84, 0.74, 0.78), V(s * 0.62, 1.32, 0.3)], [0.045, 0.04], 6); m.tube([V(s * 0.62, 1.32, -0.62), V(s * 0.8, 0.76, -1.15)], [0.05, 0.05], 6); m.tube([V(s * 0.86, 0.74, -0.15), V(s * 0.64, 1.32, -0.18)], [0.04, 0.04], 6);
    for (const z of [1.28, -1.3]) { m.tint = V(0.5, 0.45, 0.42); m.tube([V(s * 0.62, 0.26, z), V(s * 0.9, 0.26, z)], [0.24, 0.24], 12, () => 0, true); m.tint = rust; }
    m.mat = INSIDE; m.tint = V(0.3, 0.24, 0.2); m.box(s * 0.38, 0.55, 0.05, 0.24, 0.1, 0.26, 0.05); m.box(s * 0.38, 0.86, -0.26, 0.23, 0.28, 0.07, 0.05); m.mat = RUSTED; m.tint = rust;
  }
  m.box(0, 1.35, -0.16, 0.65, 0.035, 0.5, 0.03); m.tint = mul(rust, 0.8) as Vec3; const y = r() < 0.5 ? 0.3 : 0.02; m.quad(V(-0.78, 0.76, 0.75), V(0.78, 0.76, 0.75), V(0.74, 0.74 + y, 1.9), V(-0.74, 0.74 + y, 1.9)); // bonnet, sometimes left open
  m.mat = INSIDE; m.tint = V(0.2, 0.18, 0.17); m.box(0, 0.62, 1.95, 0.62, 0.08, 0.06, 0.02); m.box(0, 0.7, 0.62, 0.78, 0.1, 0.12, 0.04);
}

export default {
  plain, detailed,
  dark: (s, _, box) => box(0.95 * s, 2.05 * s, 0.9 * s, 0.75),
  bare: (s) => ({ r: 2.2 * s }),
} satisfies ObjectModel;
