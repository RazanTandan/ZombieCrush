// Dust from the wheels, flying dirt, car smoke, and what splashes off a crushed zombie: where every particle is. Each screen works it out for itself.
import { carInfo } from "../../cars/list";
import { forwardSpeed, HX, HZ } from "../../shared/car";
import { add, clamp, cross, dot, lerp, mul, norm, rotate, sub, type Quat, type Vec3 } from "../../shared/math";
import { HALF, N, type World } from "../../shared/world";
import type { ZombieInfo } from "../../zombies/list";
import type { ObjectInfo } from "../../objects/list";
import { CHIP, CLOD, CLOUD, FIRE, FLARE, SHELL, SMOKE, SPARK, SPECK, STAR, TONGUE, ZAP } from "./trail";

const DUST: Vec3 = [0.66, 0.48, 0.35], GOO: Vec3 = [0.2, 0.3, 0.07], DARK: Vec3 = [0.23, 0.14, 0.1];
const MAX = 1500, PLAIN = 420; // particles at once: Medium and High, and Low
const PUFFS = 300, FEW = 110; // on top of that for smoke, so that smoke never pushes dust away
const RODS = 260, SOME = 90; // and for shells, sparks, splinters and the flames of guns
const WIND = [1.5, 1] as const; // metres a second to +x and +z, the way the grass bends
const PALE: Vec3 = [0.85, 0.8, 0.74], GREY: Vec3 = [0.62, 0.61, 0.62], SOOT: Vec3 = [0.33, 0.31, 0.3], BLACK: Vec3 = [0.075, 0.07, 0.07], FLAME: Vec3 = [1, 0.55, 0.16], SEA: Vec3 = [0.8, 0.86, 0.86], SPLINTER: Vec3 = [0.62, 0.72, 0.76];
interface Bit { x: number; y: number; z: number; vx: number; vy: number; vz: number; age: number; life: number; size: number; grow: number; a: number; col: Vec3; fall: number; seed: number; clear: number; want: number } // clear: thinner than normal while it is in front of a zombie, want: where that is going
/** Smoke: like a bit of dust, but the wind takes it along, it rises (lift, metres a second) and turns. */
interface Puff extends Bit { kind: number; lift: number }
/** A small stiff thing from trail.ts. way: how it lies, turn: the axis it tumbles around and how fast. long, thick: half of its size in metres. floor: how high the ground is where it comes down. */
interface Rod { kind: number; p: Vec3; v: Vec3; way: Vec3; axis: Vec3; turn: number; long: number; thick: number; age: number; life: number; floor: number; seed: number }
const THICK = 0.4, AHEAD = 0.9; // the most that dust and smoke may add up to in front of a zombie, and in front of the road ahead
/** A car as dust.ts needs it. type: the id of the car. feet: where its rear wheels touch dry ground. down: a wheel touches something. hurt: engine smoke, 0 = none, 1 = light grey, 2 = heavy black, 3 = black with a small fire. An electric car has blue sparks instead, more of them each time. */
export interface Smoker { id: number; type: string; p: Vec3; q: Quat; v: Vec3; slide: number; feet: Vec3[]; down: boolean; hurt: number }
/** How a car has been moving. push: how fast it gains speed (m/s², below 0 = brakes). gas: the same a moment ago. bump: speed lost in a crash that is going on. */
interface Motion { p: Vec3; v: Vec3; push: number; gas: number; bump: [number, number]; falling: number }
const mix = (a: Vec3, b: Vec3, k: number): Vec3 => [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)], ramp = (a: number, b: number, x: number) => clamp((x - a) / (b - a), 0, 1);
/** How many come out in this picture, for so many a second. The same on fast and slow screens. */
const some = (perSecond: number, dt: number) => { const n = perSecond * dt; return Math.floor(n) + (Math.random() < n % 1 ? 1 : 0); };
const jit = () => Math.random() - 0.5;

/** What the ground at a place throws up: colour, how dusty it is, and how clear a tyre mark is. */
export function soil(world: World, x: number, z: number, h: number): { col: Vec3; dust: number; mark: number } {
  if (world.roadness[Math.round((z + HALF) / 2) * (N + 1) + Math.round((x + HALF) / 2)] > 0.5) return { col: [0.76, 0.58, 0.43], dust: 1, mark: 0.42 };
  if (h < 2.2) return { col: [0.83, 0.71, 0.53], dust: 0.8, mark: 0.62 };
  return { col: [0.68, 0.56, 0.41], dust: 0.5, mark: 0.26 };
}

export class Dust {
  /** For the sounds: a car crashed or landed. hard: the speed it lost, or how fast it fell, in m/s. */
  /** Medium and High: soft clouds in the sun and solid bits of dirt. Off: the plain dust of Low. */
  rich = false;
  data = new Float32Array((MAX + PUFFS + RODS) * SPECK); count = 0;
  private bits: Bit[] = Array.from({ length: MAX }, () => ({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, age: 9, life: 1, size: 1, grow: 0, a: 0, col: DUST, fall: 0, seed: Math.random(), clear: 1, want: 1 })); private next = 0;
  private puffs: Puff[] = Array.from({ length: PUFFS }, () => ({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, age: 9, life: 1, size: 1, grow: 0, a: 0, col: DUST, fall: 0, seed: Math.random(), kind: SMOKE, lift: 0, clear: 1, want: 1 })); private nextPuff = 0;
  private rods: Rod[] = []; private cars = new Map<number, Motion>(); private eye: Vec3 = [0, 0, 0]; private room = 1; private turn = 0; private calm = 0;
  private add(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, size: number, grow: number, a: number, col: Vec3, fall: number) {
    const b = this.bits[this.next++ % (this.rich ? MAX : PLAIN)]; b.x = x; b.y = y; b.z = z; b.vx = vx; b.vy = vy; b.vz = vz; b.age = 0; b.life = life; b.size = size; b.grow = grow; b.a = a; b.col = col; b.fall = fall; b.clear = 0.6; b.want = 1;
  }
  /** One puff of smoke. When there is no place left it is simply not made: smoke that is already there never disappears suddenly. */
  private smoke(p: Vec3, v: Vec3, life: number, size: number, grow: number, a: number, col: Vec3, lift: number, kind = SMOKE) {
    const b = this.puffs[this.nextPuff++ % (this.rich ? PUFFS : FEW)]; if (b.age < b.life) return;
    b.x = p[0]; b.y = p[1]; b.z = p[2]; b.vx = v[0]; b.vy = v[1]; b.vz = v[2]; b.age = 0; b.life = life * (0.8 + Math.random() * 0.4); b.size = size * (0.8 + Math.random() * 0.4); b.grow = grow; b.a = a; b.col = this.rich ? col : [col[0], col[1] * 0.9, col[2] * 0.79]; // Low has no sunlight on smoke, so it gets the warm colour here
    b.lift = lift; b.kind = kind; b.clear = 0.6; b.want = 1;
  }
  /** One small stiff thing. The oldest one goes when there are too many. */
  private rod(kind: number, p: Vec3, v: Vec3, way: Vec3, long: number, thick: number, life: number, turn = 0, floor = -1e9) {
    const side = norm(cross(way, [jit(), jit() + 0.01, jit()])); if (this.rods.length >= (this.rich ? RODS : SOME)) this.rods.shift();
    this.rods.push({ kind, p: [...p], v: [...v], way: [...way], axis: side, turn, long, thick, age: 0, life, floor, seed: Math.random() });
  }
  /** How fast a car gains speed, in m/s². Below 0 it brakes. */
  push(id: number) { return this.cars.get(id)?.push ?? 0; }
  /** All smoke of one car, worked out from how it moves. So it is the same for the player's own car and for a friend's, and nothing has to be sent. */
  car(world: World, c: Smoker, dt: number) {
    const { p, q, v } = c, ahead = forwardSpeed(c), old = this.cars.get(c.id); if (dt <= 0) return;
    if (!old || Math.hypot(p[0] - old.p[0], p[1] - old.p[1], p[2] - old.p[2]) > 60 * dt + 0.02) return void this.cars.set(c.id, { p: [...p], v: [...v], push: 0, gas: 0, bump: [0, 0], falling: 0 }); // new, or put somewhere else
    const m = old, far = Math.hypot(p[0] - this.eye[0], p[2] - this.eye[2]), less = (this.rich ? 1 : 0.32) * (far > 70 ? 0.5 : 1) * Math.min(1, this.room * 2), wide = far > 70 ? 1.4 : 1;
    // Along the nose of the car, and only what really pushes it: a car that swings around in a drift doesn't brake.
    m.push = lerp(m.push, clamp(dot(sub(v, m.v), rotate(q, [0, 0, 1])) / dt, -20, 20), 1 - Math.exp(-10 * dt));

    // Crashes: the speed changes faster than tyres ever could. Over a few pictures, because friends' cars come in steps.
    const dx = v[0] - m.v[0], dz = v[2] - m.v[2], d = Math.hypot(dx, dz), hit = Math.hypot(...m.bump);
    if (d > 30 * dt + 0.05) { m.bump[0] += dx; m.bump[1] += dz; }
    else if (hit) { if (hit > 4.5 && far < 150) this.crash(world, p, q, v, [-m.bump[0] / hit, 0, -m.bump[1] / hit], hit); m.bump = [0, 0]; }
    // Landings
    if (!c.down) m.falling = Math.min(m.falling, v[1]); else if (m.falling) { const y = world.ground(p[0], p[2]).h; if (m.falling < -4.5 && y > 0.3 && far < 150) this.land(world, [p[0], y, p[2]], v, -m.falling); m.falling = 0; }
    m.p = [...p]; m.v = [...v];
    if (far > 150) return;
    const { engine } = carInfo(c.type);

    // Tyres: rear wheels that slide sideways or brake hard. An electric car only throws up dust in the colour of the ground, thinner and lower, so it never looks as if it smokes.
    const speed = Math.hypot(v[0], v[2]), skid = Math.max(c.slide, ramp(3, 13, -m.push * Math.sign(ahead)) * 0.8) * ramp(2, 9, speed);
    if (skid > 0.06) for (const f of c.feet) for (let i = some((6 + 26 * skid) * ramp(0, 0.35, skid) * less, dt); i--;) {
      const back = Math.random() * dt, s = soil(world, f[0], f[2], f[1]);
      this.smoke([f[0] - v[0] * back + jit() * 0.4, f[1] + 0.2, f[2] - v[2] * back + jit() * 0.4], [v[0] * 0.32 + jit() * 1.6, 0.5 + Math.random() * 0.7, v[2] * 0.32 + jit() * 1.6], 1.1 + skid * 0.6, (0.75 + skid * 0.45) * wide, 3.2, (0.2 + skid * 0.27) * (engine ? 1 : 0.65), mix(s.col, PALE, engine ? 0.55 : 0), engine ? 1 : 0.45);
    }
    if (far > 70) return;
    if (!engine) { if (c.hurt && Math.random() < [0.6, 1.4, 2.6][c.hurt - 1] * dt) this.zap(world, add(p, rotate(q, [(Math.random() < 0.5 ? 1 : -1) * 0.8, 0.05 + Math.random() * 0.35, 1.9 - Math.random() * 1.6])), v, 8 + c.hurt * 4); return; } // nothing on an electric car burns

    // Exhaust: thin grey puffs when the engine runs slowly, a dark burst when the driver steps on it
    const gas = ramp(4, 9, m.push * Math.sign(ahead || 1)), burst = Math.max(0, gas - m.gas), idle = 1 - ramp(0, 4, speed), diesel = engine.diesel ? 1.35 : 1;
    m.gas = lerp(m.gas, gas, 1 - Math.exp(-1.7 * dt));
    for (const pipe of engine.pipes) for (let i = some((4 + idle * 11 + burst * 40 + gas * 8) * less, dt); i--;) {
      const back = Math.random() * dt, at = add(p, rotate(q, pipe)), out = rotate(q, [0, 0.1, -1.3]), dark = clamp(burst * 1.5 + gas * 0.3, 0, 1), k = 1 + burst * 1.5;
      this.smoke([at[0] - v[0] * back, at[1] - v[1] * back, at[2] - v[2] * back], [v[0] * 0.55 + out[0] * k + jit() * (0.3 + dark), v[1] * 0.4 + out[1] * k, v[2] * 0.55 + out[2] * k + jit() * (0.3 + dark)],
        1.1 + dark * 0.3, (0.2 + dark * 0.1) * diesel, 4 + dark, (0.4 + dark * 0.08) * (0.8 + 0.2 * diesel), mix(GREY, SOOT, dark), 0.5 + dark * 0.4);
    }

    // Engine smoke of a damaged car
    if (!c.hurt) return;
    const at = add(p, rotate(q, engine.smoke)), from = (): Vec3 => { const back = Math.random() * dt; return [at[0] - v[0] * back + jit() * 0.6, at[1] - v[1] * back, at[2] - v[2] * back + jit() * 0.6]; }, along = (): Vec3 => [v[0] * 0.85 + jit() * 0.7, 1.9 + v[1] * 0.6, v[2] * 0.85 + jit() * 0.7];
    for (let i = some((c.hurt > 1 ? 21 : 9) * less, dt); i--;) if (c.hurt > 1) this.smoke(from(), along(), 1.9, 0.6, 3.8, 0.42, BLACK, 1.8); else this.smoke(from(), along(), 1.6, 0.45, 3.8, 0.3, PALE, 1.3);
    if (c.hurt > 2) for (let i = some(24 * less, dt); i--;) this.smoke(from(), [v[0] * 0.8, 1.1, v[2] * 0.8], 0.34, 0.55, -0.55, 0.85, FLAME, 2.2, FIRE);
  }
  /** Blue sparks from a broken electric car, with a small blue glow. Never more than three times a second in the whole picture: quick flashing is bad for some people. */
  private zap(world: World, p: Vec3, v: Vec3, n: number) {
    if (this.calm > 0) return; this.calm = 0.34; this.rod(FLARE, p, v, [0, 1, 0], 0.1, 0.3, 0.16);
    const floor = world.ground(p[0], p[2]).h + 0.02; for (let i = Math.round(n * (this.rich ? 1 : 0.5)); i--;) { const u: Vec3 = [v[0] + jit() * 7, v[1] + 0.5 + Math.random() * 4, v[2] + jit() * 7]; this.rod(ZAP, p, u, norm(u), 0, 0.02, 0.25 + Math.random() * 0.45, 0, floor); }
  }
  /** A car has just been destroyed: fire and black smoke for a moment, and bits of metal. An electric one only throws blue sparks. */
  blast(world: World, p: Vec3, electric: boolean) {
    const k = this.rich ? 1 : 0.4, floor = world.ground(p[0], p[2]).h + 0.02; if (Math.hypot(p[0] - this.eye[0], p[2] - this.eye[2]) > 150) return;
    if (electric) { this.calm = 0; return this.zap(world, add(p, [0, 0.4, 0]), [0, 1, 0], 34); }
    for (let i = Math.round(16 * k); i--;) { const a = Math.random() * 6.28, out = 1 + Math.random() * 2.5; this.smoke(add(p, [Math.sin(a) * 0.6, 0.3 + Math.random() * 0.6, Math.cos(a) * 0.9]), [Math.sin(a) * out, 1.5 + Math.random() * 2.5, Math.cos(a) * out], 0.5, 1, 1, 0.85, FLAME, 2.5, FIRE); }
    for (let i = Math.round(14 * k); i--;) this.smoke(add(p, [jit() * 1.4, 0.6, jit() * 2.4]), [jit() * 4, 2 + Math.random() * 2, jit() * 4], 2, 1, 3.2, 0.42, BLACK, 1.6);
    for (let i = Math.round(18 * k); i--;) { const u: Vec3 = [jit() * 12, 2 + Math.random() * 6, jit() * 12]; this.rod(SPARK, add(p, [0, 0.4, 0]), u, norm(u), 0, 0.014, 0.4 + Math.random() * 0.5, 0, floor); }
    for (let i = Math.round(10 * k); i--;) this.add(p[0] + jit(), p[1] + 0.5, p[2] + jit() * 2, jit() * 8, 3 + Math.random() * 4, jit() * 8, 0.8 + Math.random() * 0.5, 0.08 + Math.random() * 0.12, 0, 0.95, BLACK, 13);
  }
  /** A burning wreck. age: seconds since it was destroyed. The fire goes out after about 12 seconds, the smoke a little later. An electric car has no smoke and no fire, only sparks. */
  burn(world: World, p: Vec3, q: Quat, age: number, electric: boolean, dt: number) {
    const far = Math.hypot(p[0] - this.eye[0], p[2] - this.eye[2]); if (far > 170) return;
    if (electric) { if (far < 70 && Math.random() < 2.6 * ramp(18, 3, age) * dt) this.zap(world, add(p, rotate(q, [jit() * 1.6, 0.1 + Math.random() * 0.6, jit() * 3.4])), [0, 0.5, 0], 9); return; }
    const less = (this.rich ? 1 : 0.4) * (far > 70 ? 0.4 : 1) * Math.min(1, this.room * 2), fire = ramp(12, 5, age), smoke = 0.25 + 0.75 * ramp(16, 6, age), at = (): Vec3 => add(p, rotate(q, Math.random() < 0.6 ? [jit() * 1.1, 0.4, 1.3 + jit() * 1.1] : [jit(), 0.45, -0.3 + jit() * 1.2]));
    if (age < 18.5) for (let i = some(13 * smoke * less, dt); i--;) this.smoke(at(), [jit() * 0.7, 1.6, jit() * 0.7], 2.4, 0.8, 3.6, 0.4 * (0.6 + 0.4 * smoke), BLACK, 1.9);
    for (let i = some(30 * fire * less, dt); i--;) this.smoke(at(), [jit() * 0.5, 0.9, jit() * 0.5], 0.5, 0.75 * (0.5 + 0.5 * fire), -0.5, 0.85, FLAME, 2.3, FIRE);
  }
  /** A zombie hits a car at p. way: into the car. glass: on a window. */
  knock(p: Vec3, way: Vec3, v: Vec3, glass: boolean) {
    if (Math.hypot(p[0] - this.eye[0], p[2] - this.eye[2]) > 45) return;
    for (let i = glass ? (this.rich ? 5 : 2) : this.rich ? 2 : 1; i--;) this.add(p[0] + jit() * 0.15, p[1] + jit() * 0.1, p[2] + jit() * 0.15, v[0] - way[0] * (0.5 + Math.random() * 1.6) + jit() * 1.4, v[1] + 0.8 + Math.random() * 1.4, v[2] - way[2] * (0.5 + Math.random() * 1.6) + jit() * 1.4, 0.4 + Math.random() * 0.25, glass ? 0.02 + Math.random() * 0.035 : 0.03 + Math.random() * 0.04, 0, 0.9, glass ? SPLINTER : SOOT, 12);
  }
  /** A car comes down hard: a ring of dust, bigger after a longer fall. */
  private land(world: World, p: Vec3, v: Vec3, hard: number) {
    const col = mix(soil(world, p[0], p[2], p[1]).col, PALE, 0.2), k = clamp(hard / 10, 0.4, 1.5), n = Math.round((6 + 14 * k) * (this.rich ? 1 : 0.4));
    for (let i = 0; i < n; i++) {
      const a = ((i + Math.random()) / n) * 6.28, x = Math.sin(a), z = Math.cos(a), out = (2 + Math.random() * 2.2) * (0.5 + k * 0.7);
      this.smoke([p[0] + x * 1.2, p[1] + 0.2, p[2] + z * 1.2], [v[0] * 0.45 + x * out, 0.4 + Math.random() * k, v[2] * 0.45 + z * out], 0.8 + k * 0.4, 0.7 + k * 0.45, 2.6, 0.18 + k * 0.12, col, 0.2);
    }
    this.dirt(p, v, col, k, 1.3);
  }
  /** A car hits something at the side where `way` points. hard: how much speed it lost at once. */
  private crash(world: World, p: Vec3, q: Quat, v: Vec3, way: Vec3, hard: number) {
    const reach = Math.abs(dot(way, rotate(q, [0, 0, 1]))) * HZ + Math.abs(dot(way, rotate(q, [1, 0, 0]))) * HX, at: Vec3 = [p[0] + way[0] * reach, p[1], p[2] + way[2] * reach], h = world.ground(at[0], at[2]).h; if (h < 0.1) return;
    const col = mix(soil(world, at[0], at[2], h).col, PALE, 0.3), k = clamp(hard / 14, 0.35, 1.5), n = Math.round((5 + 13 * k) * (this.rich ? 1 : 0.4));
    for (let i = 0; i < n; i++) { // up, and to both sides along what was hit
      const s = jit() * 2, out = (1.5 + Math.random() * 2.5) * k;
      this.smoke([at[0] + way[2] * s * 0.8, h + 0.2 + Math.random() * 0.8, at[2] - way[0] * s * 0.8], [v[0] * 0.3 + way[2] * s * out * 1.6 - way[0] * out * 0.5, 0.6 + Math.random() * 1.8 * k, v[2] * 0.3 - way[0] * s * out * 1.6 - way[2] * out * 0.5], 0.7 + k * 0.45, 0.6 + k * 0.4, 2.6, 0.2 + k * 0.12, col, 0.2);
    }
    this.dirt([at[0], h, at[2]], v, col, k, 0.6);
  }
  private dirt(p: Vec3, v: Vec3, col: Vec3, k: number, wide: number) {
    if (this.rich) for (let i = 0; i < 16 * k; i++) {
      const c = 0.5 + Math.random() * 0.3; this.add(p[0] + jit() * 2 * wide, p[1] + 0.1, p[2] + jit() * 2 * wide, v[0] * 0.4 + jit() * 7 * k, 1.5 + Math.random() * 4 * k, v[2] * 0.4 + jit() * 7 * k, 0.5 + Math.random() * 0.5, 0.05 + Math.random() * Math.random() * 0.16, 0, 0.95, [col[0] * c, col[1] * c, col[2] * c], 14);
    }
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
  splat(p: Vec3, v: Vec3, kind: ZombieInfo, shot = false) {
    const big = kind.big ? 2.2 : 1; if (shot) { for (let i = 0; i < 2; i++) this.bleed(add(p, [0, 1.25 * kind.scale, 0]), v, kind.scale); return; } // a bullet only makes it bleed: it falls over where it stood
    if (this.rich) this.puff(p, [v[0] * 0.35, 0, v[2] * 0.35], big * 1.1, 9);
    for (let i = 0; i < 16 * big; i++) this.add(p[0] + jit() * big, p[1] + (0.4 + Math.random()) * big, p[2] + jit() * big, v[0] * 0.6 + jit() * 9, 2 + Math.random() * 5, v[2] * 0.6 + jit() * 9,
      0.5 + Math.random() * 0.5, (0.14 + Math.random() * 0.22) * big * (this.rich ? 0.5 : 1), 0, 0.95, this.rich ? DARK : GOO, 15);
  }
  /** A gun fires: a flame and a star of light at the end of the barrel, and a little smoke. v: the speed of the car. */
  flash(p: Vec3, way: Vec3, v: Vec3) {
    const k = 0.8 + Math.random() * 0.5; this.rod(STAR, add(p, mul(way, 0.05)), v, way, 0.1, 0.3 * k, 0.055); if (this.rich) this.rod(TONGUE, add(p, mul(way, 0.3 * k)), v, way, 0.32 * k, 0.12, 0.05);
    if (this.rich || Math.random() < 0.3) this.smoke(p, [v[0] * 0.8 + way[0] * 3, v[1] * 0.5 + way[1] * 3, v[2] * 0.8 + way[2] * 3], 0.45, 0.16, 4, 0.16, GREY, 0.7);
  }
  /** An empty shell falls out of a gun at p, to the side where `out` points. */
  shell(world: World, p: Vec3, out: Vec3, v: Vec3) {
    const u: Vec3 = [v[0] + out[0] * (2.2 + Math.random()) + jit() * 0.6, v[1] * 0.5 + 1.3 + Math.random() * 0.8, v[2] + out[2] * (2.2 + Math.random()) + jit() * 0.6], fly = 0.75; // about when it lands
    this.rod(SHELL, p, u, norm(cross(out, [jit() * 0.5, 1, jit() * 0.5])), 0.045, 0.011, 2.6 + Math.random(), 14 + Math.random() * 14, world.ground(p[0] + u[0] * fly, p[2] + u[2] * fly).h + 0.015);
  }
  /** Thin smoke from a barrel that is hot. much: 0 to 1. */
  wisp(p: Vec3, v: Vec3, much: number, dt: number) {
    for (let i = some(much * (this.rich ? 16 : 7), dt); i--;) this.smoke(p, [v[0] * 0.9 + jit() * 0.2, 0.5 + v[1] * 0.5, v[2] * 0.9 + jit() * 0.2], 0.9, 0.07, 5, 0.1 + 0.1 * much, GREY, 0.9);
  }
  /** A bullet hits the sea. */
  splash(p: Vec3) { for (let i = 0; i < (this.rich ? 9 : 4); i++) this.add(p[0], 0.05, p[2], jit() * 1.6, 2 + Math.random() * 3, jit() * 1.6, 0.4 + Math.random() * 0.3, 0.07 + Math.random() * 0.08, 0, 0.7, SEA, 11); }
  /** A bullet that flew along d hits the ground or something solid at p. made: what that thing is made of. Without it, it is the ground. */
  strike(world: World, p: Vec3, d: Vec3, made?: ObjectInfo["made"]) {
    const few = this.rich ? 1 : 0.4, back = (k: number): Vec3 => [-d[0] * k * Math.random() + jit() * 3, 0.6 + Math.random() * 2.6 - d[1] * k * 0.5, -d[2] * k * Math.random() + jit() * 3]; // away from what was hit
    if (made) {
      const dust: Vec3 = made === "wood" ? [0.6, 0.47, 0.34] : made === "stone" ? [0.72, 0.68, 0.62] : GREY, at = add(p, mul(d, -0.08)), floor = world.ground(p[0] - d[0], p[2] - d[2]).h + 0.02;
      for (let i = 0; i < (this.rich ? 2 : 1); i++) this.add(at[0], at[1], at[2], -d[0] * 0.7 + jit() * 0.6, 0.3 + Math.random() * 0.5, -d[2] * 0.7 + jit() * 0.6, 0.4 + Math.random() * 0.3, 0.16, 3, made === "metal" ? 0.16 : 0.4, dust, 0);
      for (let i = Math.round((made === "metal" ? 9 : made === "stone" ? 3 : 0) * few); i--;) { const v = back(7); this.rod(SPARK, at, [v[0] * 1.5, v[1] * 1.3, v[2] * 1.5], norm(v), 0, 0.012, 0.14 + Math.random() * 0.22, 0, floor); }
      if (made === "wood") for (let i = Math.round(6 * few); i--;) this.rod(CHIP, at, back(3), norm([jit(), jit(), jit() + 0.01]), 0.03 + Math.random() * 0.06, 0.006 + Math.random() * 0.008, 0.9 + Math.random() * 0.8, 9 + Math.random() * 12, floor);
      if (made === "stone") for (let i = Math.round(5 * few); i--;) { const v = back(3), c = 0.6 + Math.random() * 0.35; this.add(at[0], at[1], at[2], v[0], v[1], v[2], 0.4 + Math.random() * 0.3, 0.04 + Math.random() * 0.05, 0, 0.95, [dust[0] * c, dust[1] * c, dust[2] * c], 14); }
      return;
    }
    const { col } = soil(world, p[0], p[2], p[1]), n = this.rich ? 3 : 1;
    for (let i = 0; i < n; i++) this.add(p[0], p[1] + 0.06, p[2], jit() * 0.8, 1 + Math.random() * 1.4, jit() * 0.8, 0.45 + Math.random() * 0.35, 0.22, 3.2, this.rich ? 0.42 : 0.3, this.rich ? mix(col, PALE, 0.25) : mul(col, 0.8), 0); // Low has no light on its dust, so a bright one would glow
    for (let i = 0; i < n * 2; i++) this.add(p[0], p[1] + 0.05, p[2], jit() * 3, 1.6 + Math.random() * 2.4, jit() * 3, 0.35 + Math.random() * 0.3, 0.05 + Math.random() * 0.06, 0, 0.95, [col[0] * 0.65, col[1] * 0.65, col[2] * 0.65], 14);
  }
  /** A bullet hits a zombie at p: a few dark drops that fly on with it. */
  bleed(p: Vec3, way: Vec3, size: number) {
    for (let i = 0; i < (this.rich ? 7 : 4); i++) { const k = 1 + Math.random() * 3; this.add(p[0], p[1], p[2], way[0] * k + jit() * 2.2, way[1] * k + 0.4 + Math.random() * 1.4, way[2] * k + jit() * 2.2, 0.35 + Math.random() * 0.3, (0.05 + Math.random() * 0.08) * Math.sqrt(size) * (this.rich ? 1 : 1.6), 0, 0.9, this.rich ? DARK : GOO, 13); }
  }
  /** A low cloud of dust, where a body or a car hits the ground. Only on Medium and High. */
  puff(p: Vec3, v: Vec3, size: number, n: number) {
    if (this.rich) for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.28, out = (1 + Math.random() * 1.8) * size, x = Math.sin(a), z = Math.cos(a);
      this.add(p[0] + x * 0.3 * size, p[1] + 0.15 * size, p[2] + z * 0.3 * size, v[0] * 0.5 + x * out, 0.4 + Math.random() * 0.9, v[2] * 0.5 + z * out, 0.8 + Math.random() * 0.8, (0.45 + Math.random() * 0.4) * size, 3, 0.26, DUST, 0);
    }
  }
  /** Finds the clouds between the eye and each place, and thins them out when together they would hide it. */
  private thin(eye: Vec3, keep: Vec3[], zombies: number) {
    const clouds: Bit[] = [], X: number[] = [], Y: number[] = [], Z: number[] = [], far: number[] = []; // from the eye
    for (const list of this.rich ? [this.bits, this.puffs] : [this.puffs]) for (const b of list) if (b.age < b.life && !b.fall) { b.want = 1; const x = b.x - eye[0], y = b.y - eye[1], z = b.z - eye[2]; clouds.push(b); X.push(x); Y.push(y); Z.push(z); far.push(x * x + y * y + z * z); }
    const behind: number[] = [];
    keep.forEach((k, j) => {
      const x = k[0] - eye[0], y = k[1] - eye[1], z = k[2] - eye[2], l = Math.hypot(x, y, z) || 1, most = j < zombies ? THICK : AHEAD; let sum = 0; behind.length = 0;
      for (let i = 0; i < clouds.length; i++) {
        const on = (X[i] * x + Y[i] * y + Z[i] * z) / l; if (on < 0 || on > l - 0.5) continue;
        const b = clouds[i], t = b.age / b.life, r = b.size * (1 + b.grow * t) * 0.5 + 0.6; if (far[i] - on * on < r * r) { sum += b.a * (1 - t); behind.push(i); }
      }
      if (sum > most) for (const i of behind) clouds[i].want = Math.min(clouds[i].want, most / sum);
    });
  }
  /** Moves everything on and writes down what to draw. keep: places that smoke must not hide from the eye: first the zombies, then the way ahead. */
  step(dt: number, eye: Vec3, keep: Vec3[], zombies: number) {
    let n = 0; const D = this.data, drag = 1 - 1.6 * dt, soon = Math.min(1, 12 * dt); this.eye = eye; if ((this.turn = (this.turn + 1) % 3) === 0) this.thin(eye, keep, zombies); // every third picture is enough
    for (const b of this.bits) {
      if (b.age >= b.life) continue;
      b.age += dt; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; b.vx *= drag; b.vy = b.vy * drag - b.fall * dt; b.vz *= drag;
      const t = b.age / b.life, o = n++ * SPECK; D[o] = b.x; D[o + 1] = b.y; D[o + 2] = b.z; D[o + 3] = b.size * (1 + t * b.grow); D[o + 4] = b.col[0]; D[o + 5] = b.col[1]; D[o + 6] = b.col[2];
      D[o + 7] = b.fall ? b.a * (1 - t * t) : b.a * (1 - t) * Math.min(1, t * 8) * (this.rich ? (b.clear += (b.want - b.clear) * soon) : 1); D[o + 8] = b.seed; D[o + 9] = b.fall ? CLOD : CLOUD; D[o + 10] = b.age;
    }
    const pull = 1 - Math.exp(-1.9 * dt), all = this.rich ? PUFFS : FEW; let used = 0;
    for (const b of this.puffs) {
      if (b.age >= b.life) continue; used++;
      const w = b.age * 2.6 + b.seed * 40; b.age += dt; b.vx += (WIND[0] - b.vx) * pull + Math.cos(w) * 2.6 * dt; b.vy += (b.lift - b.vy) * pull; b.vz += (WIND[1] - b.vz) * pull + Math.sin(w * 1.3) * 2.6 * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
      const t = Math.min(1, b.age / b.life), size = b.size * (1 + b.grow * t * (2 - t)), dx = b.x - eye[0], dy = b.y - eye[1], dz = b.z - eye[2], dd = dx * dx + dy * dy + dz * dz;
      b.clear += (b.want - b.clear) * soon;
      const a = b.a * Math.min(1, t * 18) * (1 - t) ** 1.3 * b.clear * ramp(0.8, 1.6 + size * 1.1, Math.sqrt(dd)); if (a < 0.012) continue; // hardly to be seen, but a close one would cover half the screen
      const o = n++ * SPECK; D[o] = b.x; D[o + 1] = b.y + size * 0.12; D[o + 2] = b.z; D[o + 3] = size; D[o + 4] = b.col[0]; D[o + 5] = b.col[1]; D[o + 6] = b.col[2];
      D[o + 7] = a; D[o + 8] = b.seed; D[o + 9] = b.kind; D[o + 10] = b.age;
    }
    this.room = 1 - used / all;
    this.calm -= dt; this.rods = this.rods.filter((b) => (b.age += dt) < b.life);
    for (const b of this.rods) {
      const { kind, p, v, axis } = b, heavy = kind === SHELL || kind === CHIP, t = b.age / b.life; if (kind < TONGUE) v[1] -= 9.8 * dt; for (let i = 0; i < 3; i++) p[i] += v[i] * dt;
      if (p[1] < b.floor) { p[1] = b.floor; v[1] = v[1] < -1 ? -v[1] * 0.35 : 0; v[0] *= 0.5; v[2] *= 0.5; b.turn *= 0.35; if (heavy && !v[1]) { b.turn = 0; b.way = norm([b.way[0], 0, b.way[2] + 1e-6]); } } // bounces once or twice, then lies flat
      const w = b.way, [x, y, z] = w; if (b.turn) { const c = Math.cos(b.turn * dt), s = Math.sin(b.turn * dt); w[0] = x * c + (axis[1] * z - axis[2] * y) * s; w[1] = y * c + (axis[2] * x - axis[0] * z) * s; w[2] = z * c + (axis[0] * y - axis[1] * x) * s; } // the axis always stands across it
      const spark = kind === SPARK || kind === ZAP, line = spark ? v : w, k = spark ? 0.011 + 0.02 / (Math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]) + 1) : b.long, o = n++ * SPECK; // a spark is a line along its way, longer when it is fast
      D[o] = p[0]; D[o + 1] = p[1]; D[o + 2] = p[2]; D[o + 3] = b.thick; D[o + 4] = line[0] * k; D[o + 5] = line[1] * k; D[o + 6] = line[2] * k; D[o + 7] = heavy ? Math.min(1, (1 - t) * 6) : 1 - t * t; D[o + 8] = b.seed; D[o + 9] = kind; D[o + 10] = b.age;
    }
    this.count = n;
  }
}
