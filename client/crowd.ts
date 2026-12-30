// The zombies this player can see: smooth playback, animation and the bodies left after a hit.
import { add, clamp, lerp, rotate, type Quat, type Vec3 } from "../shared/math";
import type { World } from "../shared/world";
import { CHASE, DOWN, GIANT, HOLD, KINDS, RUNNER, SPOTS } from "../shared/zombies";

export interface Seen { id: number; kind: number; st: number; x: number; z: number; yaw: number; car: number; spot: number; speed: number }
interface Body { p: Vec3; v: Vec3; yaw: number; roll: number; spin: number; age: number; kind: number; id: number }
interface Look { phase: number; fall: number; held: number; bumped: number }
export const STRIDE = 12, MAX_CROWD = 160; // numbers per drawn zombie, see the shader in gl.ts
const CLOTHES: Vec3[] = [[0.24, 0.3, 0.42], [0.36, 0.33, 0.27], [0.42, 0.42, 0.45], [0.25, 0.35, 0.27], [0.44, 0.36, 0.44]];
const near = (a: number, b: number, t: number) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * t;

export class Crowd {
  data = new Float32Array(MAX_CROWD * STRIDE); count = 0;
  private snaps: { at: number; z: Map<number, Seen> }[] = [];
  private looks = new Map<number, Look>();
  private gone = new Map<number, number>(); // crushed on this screen: hidden until this time
  private bodies: Body[] = [];

  clear() { this.snaps = []; this.looks.clear(); this.gone.clear(); this.bodies = []; }
  push(at: number, w: number[]) {
    const last = this.snaps.at(-1);
    if (last && at <= last.at) return;
    const z = new Map<number, Seen>();
    for (let i = 0; i + 6 < w.length; i += 7)
      z.set(w[i], { id: w[i], kind: w[i + 1] >> 3, st: w[i + 1] & 7, x: w[i + 2] / 10, z: w[i + 3] / 10, yaw: (w[i + 4] / 64) * Math.PI * 2, car: w[i + 5], spot: w[i + 6], speed: 0 });
    this.snaps.push({ at, z }); if (this.snaps.length > 12) this.snaps.shift();
  }
  /** Weight of the zombies hanging on a car, from the newest message. */
  load(car: number) { let w = 0; for (const z of this.snaps.at(-1)?.z.values() ?? []) if (z.st === HOLD && z.car === car) w += KINDS[z.kind].weight; return w; }
  look(id: number) { let l = this.looks.get(id); if (!l) this.looks.set(id, l = { phase: id * 1.7, fall: 0, held: -1e9, bumped: -1e9 }); return l; }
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

  /** Shows a zombie being crushed and hides the living one. False if that was already shown. */
  crush(id: number, now: number, carV: Vec3, world: World, seen?: Seen): Vec3 | null {
    const shown = this.hidden(id, now), s = seen ?? this.snaps.at(-1)?.z.get(id) ?? this.snaps.at(-2)?.z.get(id);
    this.gone.set(id, now + 1000);
    if (shown || !s) return null;
    const p: Vec3 = [s.x, world.ground(s.x, s.z).h, s.z], k = s.kind === GIANT ? 0.55 : 1, j = () => Math.random() - 0.5;
    this.bodies.push({ p: [...p], v: [carV[0] * 0.75 * k + j() * 5, (3 + Math.random() * 4) * k + Math.hypot(...carV) * 0.1, carV[2] * 0.75 * k + j() * 5], yaw: s.yaw, roll: 0.3, spin: (3 + Math.random() * 7) * k, age: 0, kind: s.kind, id });
    if (this.bodies.length > 30) this.bodies.shift();
    return p;
  }

  private put(p: Vec3, yaw: number, phase: number, stride: number, fall: number, arms: number, id: number, kind: number, shrink = 1) {
    if (this.count >= MAX_CROWD) return;
    const cloth: Vec3 = kind === RUNNER ? [0.85, 0.24, 0.1] : kind === GIANT ? [0.3, 0.14, 0.34] : CLOTHES[id % CLOTHES.length];
    const size = KINDS[kind].scale * (kind === GIANT ? 1 : 0.94 + (id % 7) * 0.02) * shrink;
    this.data.set([p[0], p[1], p[2], yaw, phase, stride, fall, arms, ...cloth, size], this.count++ * STRIDE);
  }

  /** Fills the draw list. pose: where a car is on this screen, for the zombies hanging on it. */
  animate(seen: Seen[], now: number, dt: number, world: World, pose: (car: number) => { p: Vec3; q: Quat } | null) {
    this.count = 0;
    for (const s of seen) {
      if (this.hidden(s.id, now)) continue;
      const l = this.look(s.id), k = KINDS[s.kind], car = s.st === HOLD ? pose(s.car) : null;
      l.fall = clamp(l.fall + (s.st === DOWN ? 7 : -2.5) * dt, 0, 1);
      if (s.st === HOLD) l.held = now;
      if (car) {
        const [sx, sz] = SPOTS[s.spot], o = rotate(car.q, [sx, -0.55 - (s.kind === GIANT ? 0.3 : 0), sz]);
        l.phase += dt * 14;
        this.put(add(car.p, o), Math.atan2(-o[0], -o[2]), l.phase, 0.45, 0, 1.35, s.id, s.kind);
        continue;
      }
      l.phase += (s.speed / k.scale) * dt * 2.6 + dt * 0.8;
      this.put([s.x, world.ground(s.x, s.z).h - 0.03, s.z], s.yaw, l.phase, l.fall ? 0.25 : Math.min(0.95, 0.12 + s.speed * 0.13), l.fall, s.st === CHASE ? 1.45 : 0.35, s.id, s.kind);
    }
    this.bodies = this.bodies.filter((b) => {
      b.age += dt; b.v[1] -= 16 * dt;
      b.p = [b.p[0] + b.v[0] * dt, b.p[1] + b.v[1] * dt, b.p[2] + b.v[2] * dt]; b.roll += b.spin * dt;
      const h = world.ground(b.p[0], b.p[2]).h;
      if (b.p[1] < h) { // lands flat on its back and slides to a stop
        b.p[1] = h; b.v = [b.v[0] * 0.5, Math.abs(b.v[1]) > 4 ? -b.v[1] * 0.3 : 0, b.v[2] * 0.5];
        if (!b.v[1]) { b.spin = 0; b.roll = 1; }
      }
      const life = b.kind === GIANT ? 4 : 2.2;
      this.put(b.p, b.yaw, b.id, 0.7, b.roll, 0.9, b.id, b.kind, Math.min(1, (life - b.age) * 3));
      return b.age < life;
    });
    if (this.gone.size > 60) for (const [id, t] of this.gone) if (t < now - 5000) this.gone.delete(id);
    if (this.looks.size > 300) this.looks.clear();
  }
}
