// The zombies this player can see: smooth playback, animation and the bodies left after a hit.
import type { Part } from "../shared/bullets";
import { add, clamp, lerp, norm, rotate, unrotate, type Quat, type Vec3 } from "../shared/math";
import type { World } from "../shared/world";
import { CHASE, DOWN, HOLD, LIFT, mood, SPOTS } from "../shared/zombies";
import { ZOMBIES, type ZombieInfo } from "../zombies/list";
import { ZOMBIE_MODELS } from "./graphics/models";
import type { Actor, Stain } from "./graphics/undead";
import { HX, HZ } from "../shared/car";
import { blow, lands, SMASH } from "./pound";
import { calm, crushed, dropped, push, settle, shove, tumble, type Doll, type Jolt } from "./hits";

/** health: what is left of it, from 0 to 1. limp: it was hit in the leg a moment ago. In modes without health always 1 and false. */
export interface Seen { id: number; kind: ZombieInfo; st: number; x: number; z: number; yaw: number; car: number; spot: number; speed: number; health: number; limp: boolean }
/** A dead zombie on Low. Medium and High have a doll instead, see hits.ts. shot: it fell to a bullet, and turns to yaw `to` while it falls: 1 = on its back, -1 = on its face. */
interface Body { p: Vec3; v: Vec3; yaw: number; roll: number; spin: number; age: number; kind: ZombieInfo; id: number; shot?: { to: number; over: 1 | -1 } }
/** hit: when a bullet last hit it on this screen, or it lost health. part: where. health: how much it had left then. jolt: how it is thrown about, see hits.ts. */
interface Look { phase: number; fall: number; held: number; bumped: number; down: boolean; hit: number; part: Part; health: number; jolt: Jolt }
export const STRIDE = 13, MAX_CROWD = 400, FLINCH = 380; // numbers per drawn zombie, see the shader in gl.ts; how many; for how long it is clear why somebody lost health, in ms
const BESIDE = 0.75, STILL = 1.6; // whoever stands so close to a car, in metres, and hardly moves, in m/s, goes for it
/** A car that zombies can go for. */
export interface Target { id: number; p: Vec3; q: Quat }
const near = (a: number, b: number, t: number) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * t;

export class Crowd {
  data = new Float32Array(MAX_CROWD * STRIDE); count = 0;
  /** The same zombies for Medium and High, with more to go on for their movements. */
  actors: Actor[] = []; stains: Stain[] = []; /** Places where a body just hit the ground: loop.ts makes dust there. */ puffs: { p: Vec3; v: Vec3; size: number }[] = []; private dolls: Doll[] = [];
  /** This mode has health: bodies get dark stains. net.ts sets it. */
  wounds = false;
  /** In this mode zombies damage cars: they pound on them, and every blow is in knocks, so that the car shakes. car: whose, p: where, way: into the car. */
  fierce = false; knocks: { car: number; p: Vec3; way: Vec3; glass: boolean; big?: boolean }[] = [];
  private snaps: { at: number; z: Map<number, Seen> }[] = [];
  private looks = new Map<number, Look>();
  private gone = new Map<number, number>(); // crushed on this screen: hidden until this time
  private bodies: Body[] = [];

  clear() { this.snaps = []; this.looks.clear(); this.gone.clear(); this.bodies = []; this.dolls = []; this.stains = []; }
  push(at: number, w: number[]) {
    const last = this.snaps.at(-1);
    if (last && at <= last.at) return;
    const z = new Map<number, Seen>();
    for (let i = 0; i + 6 < w.length; i += 7)
      z.set(w[i], { id: w[i], kind: ZOMBIES[w[i + 1] >> 3] ?? ZOMBIES[0], st: w[i + 1] & 7, x: w[i + 2] / 10, z: w[i + 3] / 10, yaw: ((w[i + 4] & 63) / 64) * Math.PI * 2, car: w[i + 5], spot: w[i + 6], speed: 0, limp: !!(w[i + 4] & 64), health: 1 - (w[i + 4] >> 7) / 255 });
    this.snaps.push({ at, z }); if (this.snaps.length > 12) this.snaps.shift();
  }
  /** Weight of the zombies hanging on a car, from the newest message. */
  load(car: number) { let w = 0; for (const z of this.snaps.at(-1)?.z.values() ?? []) if (z.st === HOLD && z.car === car) w += z.kind.weight; return w; }
  /** How much health it has left, from the newest message. */
  health(id: number) { return this.snaps.at(-1)?.z.get(id)?.health ?? 1; }
  look(id: number) { let l = this.looks.get(id); if (!l) this.looks.set(id, l = { phase: id * 1.7, fall: 0, held: -1e9, bumped: -1e9, down: true, hit: -1e9, part: "body", health: -1, jolt: calm() }); return l; }
  /** A bullet hits it on this screen, at p. d: which way the bullet flew. */
  struck(s: Seen, now: number, part: Part, p: Vec3, d: Vec3) { const l = this.look(s.id); l.hit = now; l.part = part; push(l.jolt, part, s.yaw, [p[0] - s.x, 0, p[2] - s.z], d, s.kind); }
  hidden(id: number, now: number) { return (this.gone.get(id) ?? 0) > now; }

  /** Where every zombie was at server time t. */
  sample(t: number): Seen[] {
    const S = this.snaps;
    if (!S.length) return [];
    let i = S.length - 1; while (i > 0 && S[i - 1].at > t) i--;
    const b = S[i], a = S[i - 1], out: Seen[] = [];
    if (!a) return [...b.z.values()];
    const span = b.at - a.at, k = clamp((t - a.at) / span, 0, 1.8); // up to 80 ms further when a message is late
    for (const n of b.z.values()) {
      const o = a.z.get(n.id);
      if (!o) { out.push(n); continue; }
      out.push({ ...n, x: lerp(o.x, n.x, k), z: lerp(o.z, n.z, k), yaw: near(o.yaw, n.yaw, Math.min(1, k)), speed: Math.hypot(n.x - o.x, n.z - o.z) / span * 1000 });
    }
    return out;
  }

  /** Shows a zombie dying and hides the living one. Nothing if that was already shown. v: the speed of the car that crushed it, or with `shot` which way the bullet flew. */
  crush(id: number, now: number, v: Vec3, world: World, seen?: Seen, shot = false): Vec3 | null {
    const shown = this.hidden(id, now), s = seen ?? this.snaps.at(-1)?.z.get(id) ?? this.snaps.at(-2)?.z.get(id);
    this.gone.set(id, now + 1000);
    if (shown || !s) return null;
    const p: Vec3 = [s.x, world.ground(s.x, s.z).h, s.z], k = s.kind.big ? 0.55 : 1, j = () => Math.random() - 0.5, l = this.look(id);
    if (shot) { const front = v[0] * Math.sin(s.yaw) + v[2] * Math.cos(s.yaw) < 0, over = front !== (l.part === "leg") ? 1 : -1, way = Math.atan2(v[0], v[2]); this.bodies.push({ p: [...p], v: [v[0], 0, v[2]], yaw: s.yaw, roll: 0, spin: 0, age: 0, kind: s.kind, id, shot: { to: front ? way + Math.PI : way, over } }); } // it falls the way the bullet flew
    else this.bodies.push({ p: [...p], v: [v[0] * 0.75 * k + j() * 5, (3 + Math.random() * 4) * k + Math.hypot(...v) * 0.1, v[2] * 0.75 * k + j() * 5], yaw: s.yaw, roll: 0.3, spin: (3 + Math.random() * 7) * k, age: 0, kind: s.kind, id });
    if (this.bodies.length > 30) this.bodies.shift();
    this.dolls.push(shot ? dropped(id, s.kind, p, s.yaw, v, l.part) : crushed(id, s.kind, p, s.yaw, v)); if (this.dolls.length > 30) this.dolls.shift();
    this.stain(p, 1.25 * s.kind.scale);
    return p;
  }

  /** Which way is up for someone lying on the ground, feet at s and the head behind it. */
  private slope(world: World, s: Seen, long: number): Vec3 {
    const x = Math.sin(s.yaw), z = Math.cos(s.yaw), at = world.ground(s.x, s.z), n = world.ground(s.x - x * long * 0.5, s.z - z * long * 0.5).n;
    const along = (at.h - world.ground(s.x - x * long, s.z - z * long).h) / long, side = -(n[0] * z - n[2] * x) / n[1]; return norm([-(along * x + side * z), 1, -(along * z - side * x)]);
  }
  private stain(p: Vec3, size: number) { this.stains.push({ x: p[0] + (Math.random() - 0.5) * 0.6, z: p[2] + (Math.random() - 0.5) * 0.6, size: size * (0.85 + Math.random() * 0.5), age: 0 }); if (this.stains.length > 40) this.stains.shift(); }
  private put(p: Vec3, yaw: number, phase: number, stride: number, fall: number, arms: number, id: number, kind: ZombieInfo, hurt: number, shrink = 1) {
    if (this.count >= MAX_CROWD) return;
    const shirts = ZOMBIE_MODELS[kind.id].plainShirts, cloth = shirts[id % shirts.length];
    const size = kind.scale * (kind.big ? 1 : 0.94 + (id % 7) * 0.02) * shrink;
    this.data.set([p[0], p[1], p[2], yaw, phase, stride, fall, arms, ...cloth, size, hurt], this.count++ * STRIDE);
  }

  /** The car that somebody stands next to, and where on it: in its own axes. */
  private beside(s: Seen, cars: Target[]) {
    for (const c of cars) {
      const dx = s.x - c.p[0], dz = s.z - c.p[2]; if (Math.abs(dx) > 4 || Math.abs(dz) > 4) continue;
      const l = unrotate(c.q, [dx, 0, dz]), reach = s.kind.r + BESIDE; if (Math.abs(l[0]) < HX + reach && Math.abs(l[2]) < HZ + reach) return { car: c, l };
    }
    return null;
  }
  /** Notes a blow that lands right now. l: where the zombie is, seen from the car. */
  private knock({ id, p, q }: Target, l: Vec3, s: Seen, rear: boolean, now: number, dt: number) {
    if (!lands(s.id, s.kind.big, rear, now - dt * 1000, now)) return;
    const x = clamp(l[0], -HX, HX), z = clamp(l[2], -HZ, HZ), glass = blow(s.id, s.kind.big, rear, now).style === SMASH && Math.abs(z) < 1; // windows are only in the middle
    this.knocks.push({ car: id, p: add(p, rotate(q, [x * (glass ? 0.85 : 1), glass ? 0.6 : 0.25, z])), way: norm(rotate(q, [x - l[0], 0, z - l[2]])), glass, big: s.kind.big });
  }
  /** Fills the draw list. pose: where a car is on this screen, for the zombies hanging on it. cars: those that zombies can go for. */
  animate(seen: Seen[], now: number, dt: number, world: World, pose: (car: number) => { p: Vec3; q: Quat } | null, cars: Target[] = []) {
    this.count = 0; this.actors = []; this.puffs = []; this.knocks = []; if (!this.fierce) cars = [];
    const dead = this.wounds ? 1 : 0;
    for (const s of seen) {
      if (this.hidden(s.id, now)) continue;
      const l = this.look(s.id), k = s.kind, hurt = 1 - s.health, angry = mood(k, s.health) === "angry", car = s.st === HOLD ? pose(s.car) : null;
      l.fall = clamp(l.fall + (s.st === DOWN ? 7 : -2.5) * dt, 0, 1);
      if (s.st === HOLD) l.held = now;
      if (s.health < l.health - 0.002 && now - l.hit > FLINCH) { l.hit = now; l.part = "body"; shove(l.jolt, s.id, k); } l.health = s.health; const left = settle(l.jolt, dt), jolt = left ? l.jolt : null;
      if (s.st === DOWN && !l.down) this.puffs.push({ p: [s.x, world.ground(s.x, s.z).h, s.z], v: [0, 0, 0], size: k.scale }); l.down = s.st === DOWN;
      if (car) {
        const [sx, sz] = SPOTS[s.spot], o = rotate(car.q, [sx, -0.55 - (k.big ? 0.3 : 0), sz]);
        l.phase += dt * 14; const rear = s.spot > 1, b = this.fierce ? blow(s.id, k.big, rear, now) : null; if (b) this.knock({ id: s.car, ...car }, [sx, 0, sz], s, rear, now, dt);
        this.put(add(car.p, o), Math.atan2(-o[0], -o[2]), l.phase, 0.45, 0, b ? 1.25 + 1.3 * b.up : 1.35, s.id, s.kind, hurt);
        this.actors.push({ id: s.id, kind: s.kind, st: HOLD, p: add(car.p, o), yaw: Math.atan2(-o[0], -o[2]), speed: 0, fall: 0, age: -1, rest: 0, q: null, hurt, jolt, limp: s.limp, angry, blow: b });
        continue;
      }
      l.phase += (s.speed / k.scale) * dt * 2.6 + dt * 0.8;
      const at = s.st === CHASE && s.speed < STILL && !l.fall && !k.tough ? this.beside(s, cars) : null, rear = !!at && Math.abs(at.l[2]) > HZ, b = at && blow(s.id, k.big, rear, now); if (at) this.knock(at.car, at.l, s, rear, now, dt); // a tough one has its own punch
      this.put([s.x, world.ground(s.x, s.z).h - 0.03, s.z], s.yaw, l.phase, l.fall ? 0.25 : Math.min(0.95, 0.12 + s.speed * 0.13), Math.max(l.fall, left * 0.16), s.st === LIFT ? 2.9 : angry ? 2.1 : b ? 1.25 + 1.3 * b.up : s.st === CHASE ? 1.45 : 0.35, s.id, s.kind, hurt);
      this.actors.push({ id: s.id, kind: s.kind, st: s.st, p: [s.x, world.ground(s.x, s.z).h - 0.02, s.z], yaw: s.yaw, speed: s.speed, fall: l.fall, age: -1, rest: 0, q: null, hurt, jolt, limp: s.limp, angry, blow: b, slope: l.fall ? this.slope(world, s, 1.7 * k.scale) : undefined });
    }
    this.bodies = this.bodies.filter((b) => {
      b.age += dt; const life = b.kind.big ? 4 : 2.2;
      if (b.shot) { // goes over like a tree, on the spot
        const slow = Math.exp(-3 * dt); b.v = [b.v[0] * slow, 0, b.v[2] * slow]; b.p = [b.p[0] + b.v[0] * dt, 0, b.p[2] + b.v[2] * dt]; b.p[1] = world.ground(b.p[0], b.p[2]).h; b.yaw = near(b.yaw, b.shot.to, 1 - Math.exp(-9 * dt)); b.roll = b.shot.over * Math.min(1, (b.age / (b.kind.big ? 0.95 : 0.55)) ** 2);
        this.put(b.p, b.yaw, b.id, 0.35, b.roll, 0.7, b.id, b.kind, dead, Math.min(1, (life - b.age) * 3)); return b.age < life;
      }
      b.v[1] -= 16 * dt;
      b.p = [b.p[0] + b.v[0] * dt, b.p[1] + b.v[1] * dt, b.p[2] + b.v[2] * dt]; b.roll += b.spin * dt;
      const h = world.ground(b.p[0], b.p[2]).h;
      if (b.p[1] < h) { // lands flat on its back and slides to a stop
        b.p[1] = h; b.v = [b.v[0] * 0.5, Math.abs(b.v[1]) > 4 ? -b.v[1] * 0.3 : 0, b.v[2] * 0.5];
        if (!b.v[1]) { b.spin = 0; b.roll = 1; }
      }
      this.put(b.p, b.yaw, b.id, 0.7, b.roll, 0.9, b.id, b.kind, dead, Math.min(1, (life - b.age) * 3));
      return b.age < life;
    });
    this.dolls = this.dolls.filter((b) => {
      b.age += dt; const n = Math.ceil(dt / 0.009); for (let i = 0; i < n; i++) tumble(b, dt / n, world, (at, ground, hard, first) => { if (first) this.stain(at, 0.7 * b.kind.scale); if (hard) this.puffs.push({ p: [at[0], ground, at[2]], v: b.v, size: b.kind.scale * (b.shot ? 0.55 : 1) }); });
      const life = b.kind.big ? 6 : 3.6, sink = Math.max(0, b.age - life + 0.9); // then it sinks into the dust
      this.actors.push({ id: b.id, kind: b.kind, st: DOWN, p: add(b.p, [0, -sink * 0.55 * b.kind.scale, 0]), yaw: 0, speed: 0, fall: 0, age: b.age, rest: b.rest, q: b.q, hurt: dead, jolt: null, shot: b.shot, limp: false, angry: false }); return b.age < life;
    });
    this.stains = this.stains.filter((s) => (s.age += dt) < 30);
    if (this.gone.size > 60) for (const [id, t] of this.gone) if (t < now - 5000) this.gone.delete(id);
    if (this.looks.size > 600) { const here = new Set(seen.map((s) => s.id)); for (const id of this.looks.keys()) if (!here.has(id)) this.looks.delete(id); }
  }
}
