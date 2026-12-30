import { hex, type Mesh } from "../../client/graphics/mesh";
import type { Shape } from "../../client/graphics/shape";
import { add, mix, mul, norm, type Vec3 } from "../../shared/math";
import { GONE, V, type ObjectModel } from "../parts";

const WOOD = hex("#7d6a58");

function plain(m: Mesh, r: () => number) {
  m.cone(0, -0.5, 0, 0.32, 3.4, 0.15, 5, WOOD, 0.3, 0.1);
  for (let i = 0; i < 5; i++) {
    const a = r() * 6.28, y = 1.6 + r() * 1.7, l = 1 + r() * 1.2, k = y / 3.4;
    m.bar([0.3 * k, y, 0.1 * k], [0.3 * k + Math.cos(a) * l, y + 0.7 + r(), Math.sin(a) * l], 0.07, WOOD);
  }
}

function detailed(m: Shape, r: () => number) {
  m.mat = GONE; m.tint = mix(V(0.95, 0.9, 0.85), V(0.75, 0.68, 0.62), r());
  const limb = (from: Vec3, d: Vec3, l: number, w: number, n: number) => {
    const pts: Vec3[] = [from], rad = [w]; let q = from, e = d; const parts = n > 2 ? 5 : 3;
    for (let i = 1; i <= parts; i++) { e = norm(add(e, [(r() - 0.5) * 0.5, (r() - 0.3) * 0.28, (r() - 0.5) * 0.5])); q = add(q, mul(e, l / parts)); pts.push(q); rad.push(w * (1 - (i / parts) * (n > 2 ? 0.8 : n ? 0.65 : 0.85))); }
    m.tube(pts, rad, n > 2 ? 8 : n > 1 ? 6 : 4, () => 0, true);
    if (n) for (let i = 0; i < (n > 2 ? 5 : 3); i++) { const k = 1 + Math.floor((0.35 + r() * 0.65) * (parts - 1)), a = r() * 6.28; limb(pts[k], norm(add(mul(e, 0.55), [Math.cos(a) * 0.9, 0.25 + r() * 0.5, Math.sin(a) * 0.9])), l * (0.34 + r() * 0.22), Math.max(rad[k] * 0.62, w * 0.3), n - 1); }
    if (n > 1) for (const s of [-1, 1]) limb(q, norm(add(e, [s * 0.5, 0.2, s * (r() - 0.5)])), l * 0.3, rad[parts] * 0.95, n - 2);
  };
  m.tube([V(0, -0.6, 0), V(0, 0, 0), V(0.05, 0.5, 0.02)], [0.46, 0.34, 0.27], 8); limb(V(0.05, 0.45, 0.02), norm([0.08, 1, 0.03]), 3.4, 0.27, 3);
}

export default {
  plain, detailed,
  dark: (s, round) => round(0.25 * s, 1.1 * s, 0.5),
} satisfies ObjectModel;
