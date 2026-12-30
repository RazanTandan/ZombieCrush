import { hex, type Mesh } from "../../client/graphics/mesh";
import type { Shape } from "../../client/graphics/shape";
import { cross, mix, mul, norm, type Vec3 } from "../../shared/math";
import { BARK, card, LEAVES, pick, turnAround, V, type ObjectModel } from "../parts";

const TRUNK = [hex("#7d6a58"), hex("#5b4433")], GREEN = [hex("#6f7d38"), hex("#8a8c40")], DRY = hex("#a88a58");

function plain(m: Mesh, r: () => number) {
  let x = 0; const bend = 0.2 + r() * 0.35;
  for (let i = 0; i < 5; i++) { m.cone(x, i * 1.15 - 0.4, 0, 0.27 - i * 0.025, i * 1.15 + 0.8, 0.21 - i * 0.02, 5, TRUNK[i % 2], bend * i * 0.28); x += bend * i * 0.28; }
  const y = 5.35, c = pick(r, GREEN);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * 6.28 + r() * 0.3, C = Math.cos(a), S = Math.sin(a), dr = 0.7 + r() * 0.8, w = 0.38;
    const a0: Vec3 = [x, y, 0], mid: Vec3 = [x + C * 1.4, y + 0.45, S * 1.4], tip: Vec3 = [x + C * 2.9, y - dr, S * 2.9];
    for (const s of [-1, 1]) {
      const e: Vec3 = [mid[0] - S * w * s, mid[1] - 0.22, mid[2] + C * w * s];
      m.tri(a0, e, mid, c); m.tri(mid, e, tip, mix(c, DRY, 0.35));
    }
  }
}

function detailed(m: Shape, r: () => number) {
  const bend = 0.2 + r() * 0.35, pts: Vec3[] = [V(0, -0.6, 0)], rad = [0.36]; let x = 0;
  for (let i = 0; i <= 14; i++) { const t = i / 14; x = bend * 2.8 * t * t; pts.push(V(x, t * 5.4 - 0.1, 0)); rad.push((0.25 - t * 0.1) * (i % 2 ? 1.09 : 0.94)); }
  m.mat = BARK; m.tint = V(1.25, 1.1, 0.92); m.tube(pts, rad, 9);
  const y = 5.3, n = 13, off = r() * 6; const tone = mix(V(0.85, 0.95, 0.7), V(1.05, 1, 0.75), r());
  for (let i = 0; i < n + 4; i++) { // green leaves, and a few dry ones hanging down
    const old = i >= n, a = off + (i / n) * 6.28 * (old ? 2.7 : 1) + (r() - 0.5) * 0.3, up = old ? -0.9 : 0.75 - (i % 3) * 0.36, d = norm([Math.cos(a), up, Math.sin(a)]), l = old ? 1.7 : 2.7 + r() * 0.5, side = norm(cross(d, [0, 1, 0]));
    m.mat = LEAVES; m.tint = old ? V(1.15, 0.82, 0.55) : (mul(tone, 0.85 + r() * 0.3) as Vec3);
    card(m, V(x, y, 0), d, turnAround(d, side, (r() - 0.5) * 0.6), l, old ? 0.8 : 1.25, old ? 0.5 : l * (0.42 + r() * 0.22), "palm", norm(V(d[0], 0.7, d[2])), 4);
  }
}

export default {
  plain, detailed,
  dark: (s, round) => { round(0, 3.4 * s, 0.22); round(0.25 * s, 0.9 * s, 0.4); },
} satisfies ObjectModel;
