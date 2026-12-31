// The map in the corner: the island from above, and an arrow or a dot for every car. North is up: world +x is drawn to the right and +z downwards.
import { clamp, rotate, type Quat, type Vec3 } from "../shared/math";
import { COLOR_NAMES, COLORS } from "../shared/protocol";
import { HALF, N, type World } from "../shared/world";
import { groundColor } from "./graphics/mesh";
import { $ } from "./page";

const MAP = 180; // pixels
/** A car on the map. color: its place in COLORS. */
export interface Dot { id: number; p: Vec3; color: number }

const to = (p: Vec3): [number, number] => [((p[0] + HALF) / (2 * HALF)) * MAP, ((p[2] + HALF) / (2 * HALF)) * MAP];
const edge = (c: number) => (COLOR_NAMES[c] === "Black" ? "#f3e6cc" : "#1c1511"); // it needs a light edge

export class Minimap {
  private island = document.createElement("canvas"); private c: CanvasRenderingContext2D;

  constructor(world: World) {
    this.island.width = this.island.height = N;
    const c = this.island.getContext("2d")!, img = c.createImageData(N, N);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const k = j * (N + 1) + i, h = world.height[k], g = groundColor(world, i, j), sh = clamp(1 + (h - world.height[Math.min(k + N + 2, world.height.length - 1)]) * 0.16, 0.7, 1.25);
      const road = world.roadness[k] > 0.5, o = (j * N + i) * 4;
      for (let q = 0; q < 3; q++) img.data[o + q] = h < 0 ? 0 : (road ? [232, 205, 160][q] : g[q] * 200 * sh);
      img.data[o + 3] = h < 0 ? 0 : 255;
    }
    c.putImageData(img, 0, 0);
    const map = $<HTMLCanvasElement>("map"); this.c = map.getContext("2d")!; map.width = map.height = MAP * 2;
  }

  /** leaders: they get a crown. crates: x, z, and 1 if it is there. */
  draw(me: Dot & { q: Quat }, others: Dot[], leaders: Set<number>, crates: [number, number, 0 | 1][] = []) {
    const { c } = this;
    c.setTransform(2, 0, 0, 2, 0, 0); c.clearRect(0, 0, MAP, MAP); c.drawImage(this.island, 0, 0, MAP, MAP);
    for (const [x, z, there] of crates) { const [a, b] = to([x, 0, z]); c.lineWidth = 1; c.fillStyle = there ? "#ffd23e" : "rgba(28,21,17,.35)"; c.strokeStyle = there ? "#1c1511" : "rgba(28,21,17,.55)"; c.beginPath(); c.rect(a - 4, b - 3, 8, 6); if (there) c.fill(); c.stroke(); }
    c.lineWidth = 1.5;
    for (const o of others) { c.strokeStyle = edge(o.color); c.fillStyle = COLORS[o.color]; c.beginPath(); c.arc(...to(o.p), 4.5, 0, 7); c.fill(); c.stroke(); }
    for (const o of others) if (leaders.has(o.id)) this.crown(...to(o.p));
    const f = rotate(me.q, [0, 0, 1]);
    c.save(); c.translate(...to(me.p)); c.rotate(Math.atan2(f[2], f[0])); c.fillStyle = COLORS[me.color]; c.strokeStyle = edge(me.color);
    c.beginPath(); c.moveTo(9, 0); c.lineTo(-6, 5.5); c.lineTo(-3, 0); c.lineTo(-6, -5.5); c.closePath(); c.fill(); c.stroke(); c.restore();
    if (leaders.has(me.id)) this.crown(...to(me.p));
  }

  private crown(x: number, y: number) {
    const { c } = this;
    c.fillStyle = "#ffd23e"; c.strokeStyle = "#1c1511"; c.lineWidth = 1; c.beginPath(); c.moveTo(x - 6, y - 7);
    for (const [a, b] of [[-7, -15], [-3, -11], [0, -17], [3, -11], [7, -15], [6, -7]]) c.lineTo(x + a, y + b);
    c.closePath(); c.fill(); c.stroke(); c.lineWidth = 1.5;
  }
}
