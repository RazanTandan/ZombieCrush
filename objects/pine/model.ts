import { hex, type Mesh } from "../../client/graphics/mesh";
import type { Shape } from "../../client/graphics/shape";
import { cross, mix, mul, norm, type Vec3 } from "../../shared/math";
import { BARK, card, LEAVES, pick, turnAround, V, type ObjectModel } from "../parts";

const TRUNK = hex("#5b4433"), GREEN = [hex("#4a5238"), hex("#59603c"), hex("#3f4b35")], GRASS = hex("#8b7a4a");

function plain(m: Mesh, r: () => number) {
  const c = pick(r, GREEN), lean = (r() - 0.5) * 0.5;
  m.cone(0, -0.5, 0, 0.3, 2.2, 0.2, 5, TRUNK);
  m.cone(0, 1.4, 0, 1.9, 4.0, 0, 7, c, lean * 0.3);
  m.cone(lean * 0.2, 2.9, 0, 1.45, 5.4, 0, 7, mix(c, GRASS, 0.18), lean * 0.4);
  m.cone(lean * 0.4, 4.4, 0, 0.95, 6.8, 0, 6, mix(c, GRASS, 0.34), lean * 0.5);
}

function detailed(m: Shape, r: () => number) {
  const kind = r(), thin = kind > 0.62, sick = kind < 0.14, lean = (r() - 0.5) * 0.3, top = 6.8;
  m.mat = BARK; m.tint = [0.95, 0.85, 0.78];
  const trunk = (y: number): Vec3 => [lean * (y / top) ** 2 * 1.6, y, lean * 0.6 * Math.sin(y * 0.8) * 0.4];
  m.tube([V(0, -0.6, 0), trunk(0.1), trunk(1.6), trunk(3.4), trunk(5.2), trunk(top - 0.15)], [0.42, 0.29, 0.23, 0.17, 0.1, 0.02], 8);
  const green = sick ? V(1.3, 0.95, 0.6) : mix(V(0.74, 0.86, 0.66), V(1.02, 1.0, 0.72), r()), levels = thin ? 9 : 13, low = thin ? 2.3 + r() * 0.5 : 0.95 + r() * 0.3;
  for (let i = 0; i < levels; i++) {
    const t = i / (levels - 1), y = low + (top - 0.75 - low) * Math.pow(t, 0.92), reach = (thin ? 1.85 * (1 - t * t * 0.75) * (0.75 + 0.3 * Math.sin(t * 3.1)) : 2.0 * (1 - t) ** 0.85 + 0.28), n = Math.round(thin ? 5 + r() * 2 : 8 - t * 3), from = r() * 6.28;
    for (let k = 0; k < n; k++) {
      if (r() < (sick ? 0.45 : thin ? 0.12 : 0.05)) continue;
      const a = from + (k / n) * 6.28 + (r() - 0.5) * 0.5, up = (thin ? 0.1 : -0.12) + t * 0.55 + (r() - 0.5) * 0.25, l = reach * (0.8 + r() * 0.36), d = norm([Math.cos(a), up, Math.sin(a)]), side = norm(cross(d, [0, 1, 0]));
      const b = trunk(y + (r() - 0.5) * 0.25); m.mat = LEAVES; const c = 0.8 + r() * 0.35; m.tint = mul(green, c) as Vec3;
      const roll = (r() - 0.5) * 0.9, puff = norm(V(d[0], 0.55, d[2]));
      card(m, b, d, turnAround(d, side, roll), l, l * 0.92, l * (thin ? 0.12 : 0.26), "pine", puff);
      if (i % 2 || !thin) { m.tint = mul(green, c * 0.86) as Vec3; card(m, b, d, turnAround(d, side, roll + 1.25 + r() * 0.4), l * 0.9, l * 0.62, l * 0.2, "pine", puff, 1); }
    }
  }
  m.mat = LEAVES; m.tint = green; for (const a of [0, 1.05, 2.1]) card(m, trunk(top - 1.15), V(0, 1, 0), V(Math.cos(a), 0, Math.sin(a)), 1.3, 0.85, 0, "pine", V(Math.cos(a), 0.8, Math.sin(a)), 1);
}

export default {
  plain, detailed,
  dark: (s, round) => { round(0, 2.6 * s, 0.5); round(0.25 * s, 0.9 * s, 0.4); },
} satisfies ObjectModel;
