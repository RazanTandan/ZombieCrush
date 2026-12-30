// Dust from the wheels, flying dirt, and what splashes off a crushed zombie: where every particle is. Each screen works it out for itself.
import type { Vec3 } from "../shared/math";
import { HALF, N, type World } from "../shared/world";
import { GIANT } from "../shared/zombies";
import { SPECK } from "./trail";

const DUST: Vec3 = [0.66, 0.48, 0.35], GOO: Vec3 = [0.2, 0.3, 0.07], DARK: Vec3 = [0.23, 0.14, 0.1];
const MAX = 1500, PLAIN = 420; // particles at once: Medium and High, and Low
interface Bit { x: number; y: number; z: number; vx: number; vy: number; vz: number; age: number; life: number; size: number; grow: number; a: number; col: Vec3; fall: number; seed: number }
const jit = () => Math.random() - 0.5;

/** What the ground at a place throws up: colour, how dusty it is, and how clear a tyre mark is. */
export function soil(world: World, x: number, z: number, h: number): { col: Vec3; dust: number; mark: number } {
  if (world.roadness[Math.round((z + HALF) / 2) * (N + 1) + Math.round((x + HALF) / 2)] > 0.5) return { col: [0.76, 0.58, 0.43], dust: 1, mark: 0.42 };
  if (h < 2.2) return { col: [0.83, 0.71, 0.53], dust: 0.8, mark: 0.62 };
  return { col: [0.68, 0.56, 0.41], dust: 0.5, mark: 0.26 };
}

export class Dust {
  /** Medium and High: soft clouds in the sun and solid bits of dirt. Off: the plain dust of Low. */
  rich = false;
  data = new Float32Array(MAX * SPECK); count = 0;
  private bits: Bit[] = Array.from({ length: MAX }, () => ({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, age: 9, life: 1, size: 1, grow: 0, a: 0, col: DUST, fall: 0, seed: Math.random() })); private next = 0;
  private add(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, size: number, grow: number, a: number, col: Vec3, fall: number) {
    const b = this.bits[this.next++ % (this.rich ? MAX : PLAIN)]; b.x = x; b.y = y; b.z = z; b.vx = vx; b.vy = vy; b.vz = vz; b.age = 0; b.life = life; b.size = size; b.grow = grow; b.a = a; b.col = col; b.fall = fall;
  }
  /** One wheel that touches the ground at p. */
  wheel(world: World, p: Vec3, v: Vec3, slide: number, rear: boolean, dt: number, far: number) {
    const speed = Math.hypot(v[0], v[1], v[2]); if (speed <= 4) return;
    if (!this.rich) {
      if (Math.random() > Math.min(0.9, speed / 60 + slide * 0.8) * dt * 60) return;
      return this.add(p[0] + jit() * 0.4, p[1] + 0.1, p[2] + jit() * 0.4, v[0] * 0.18 + jit() * 1.4, 0.7 + Math.random(), v[2] * 0.18 + jit() * 1.4, 0.7 + Math.random() * 0.9, 0.5 + Math.random() * 0.5, 3, 0.34, DUST, 0);
    }
    if (far > 150) return;
    const s = soil(world, p[0], p[2], p[1]), thin = far > 70 ? 0.5 : 1; // far away: fewer, but bigger
    if (Math.random() < speed * dt * ((rear ? 1.8 * s.dust : 0) + slide * 1.3) * thin) {
      const k = 0.8 + Math.random() * 0.5; // blown sideways a little by the wind
      this.add(p[0] + jit() * 0.5, p[1] + 0.22, p[2] + jit() * 0.5, v[0] * 0.13 + jit() * 1.1 + 0.5, 0.5 + Math.random() * 0.8, v[2] * 0.13 + jit() * 1.1 + 0.3, (1.4 + Math.random() * 1.4) * (0.7 + s.dust * 0.3), (0.75 / Math.sqrt(thin)) * k, 3.6, (0.4 + slide * 0.1) * (0.6 + 0.4 * s.dust), s.col, 0);
    }
    if (slide > 0.3 && far < 90 && Math.random() < slide * dt * 34) for (let i = 0; i < 2; i++) { // dirt that the tyres tear loose
      const c = 0.55 + Math.random() * 0.3;
      this.add(p[0] + jit() * 0.3, p[1] + 0.08, p[2] + jit() * 0.3, v[0] * (0.35 + Math.random() * 0.4) + jit() * 3.4, 1.8 + Math.random() * 3, v[2] * (0.35 + Math.random() * 0.4) + jit() * 3.4, 0.5 + Math.random() * 0.5, 0.06 + Math.random() * Math.random() * 0.17, 0, 0.95, [s.col[0] * c, s.col[1] * c, s.col[2] * c], 14);
    }
  }
  splat(p: Vec3, v: Vec3, kind: number) {
    const big = kind === GIANT ? 2.2 : 1;
    if (this.rich) this.puff(p, [v[0] * 0.35, 0, v[2] * 0.35], big * 1.1, 9);
    for (let i = 0; i < 16 * big; i++) this.add(p[0] + jit() * big, p[1] + (0.4 + Math.random()) * big, p[2] + jit() * big, v[0] * 0.6 + jit() * 9, 2 + Math.random() * 5, v[2] * 0.6 + jit() * 9,
      0.5 + Math.random() * 0.5, (0.14 + Math.random() * 0.22) * big * (this.rich ? 0.5 : 1), 0, 0.95, this.rich ? DARK : GOO, 15);
  }
  /** A low cloud of dust, where a body or a car hits the ground. Only on Medium and High. */
  puff(p: Vec3, v: Vec3, size: number, n: number) {
    if (this.rich) for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.28, out = (1 + Math.random() * 1.8) * size, x = Math.sin(a), z = Math.cos(a);
      this.add(p[0] + x * 0.3 * size, p[1] + 0.15 * size, p[2] + z * 0.3 * size, v[0] * 0.5 + x * out, 0.4 + Math.random() * 0.9, v[2] * 0.5 + z * out, 0.8 + Math.random() * 0.8, (0.45 + Math.random() * 0.4) * size, 3, 0.26, DUST, 0);
    }
  }
  /** Moves everything on and writes down what to draw. */
  step(dt: number) {
    let n = 0; const D = this.data, drag = 1 - 1.6 * dt;
    for (const b of this.bits) {
      if (b.age >= b.life) continue;
      b.age += dt; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; b.vx *= drag; b.vy = b.vy * drag - b.fall * dt; b.vz *= drag;
      const t = b.age / b.life, o = n++ * SPECK; D[o] = b.x; D[o + 1] = b.y; D[o + 2] = b.z; D[o + 3] = b.size * (1 + t * b.grow); D[o + 4] = b.col[0]; D[o + 5] = b.col[1]; D[o + 6] = b.col[2];
      D[o + 7] = b.fall ? b.a * (1 - t * t) : b.a * (1 - t) * Math.min(1, t * 8); D[o + 8] = b.seed; D[o + 9] = b.fall ? 1 : 0;
    }
    this.count = n;
  }
}
