// Decides what the player hears: it looks at what the game already knows (cars, zombies, the round) and tells the mixer (sound.ts) what to play. It changes nothing in the game.
import { forwardSpeed, TOP_SPEED } from "../shared/car";
import { add, clamp, lerp, rotate, type Quat, type Vec3 } from "../shared/math";
import { HALF, N, type World } from "../shared/world";
import { blend, Drive, MOTORS } from "./gears";
import { FIRE } from "./rates";
import type { Ear, Sound } from "./sound";
import type { Round } from "../shared/protocol";
import { CHASE, DOWN, GIANT, HOLD, RUNNER, SPOTS, WANDER } from "../shared/zombies";
import type { Seen } from "./crowd";

const ramp = (a: number, b: number, x: number) => clamp((x - a) / (b - a), 0, 1);
const FRIENDS = 3; // only the nearest friends' engines are played
const DEATHS = 4; // complete death sounds at once
/** Kills quickly after each other: every tick is a little higher, and after 3 seconds it starts again. Gives the playing speed. */
export class Streak { private last = -99; private n = 0; next(t: number) { this.n = t - this.last < 3 ? Math.min(this.n + 1, 14) : 0; this.last = t; return 2 ** (this.n / 12); } }
/** Growls come from roughly the right direction, never from the exact place: up to 25 metres beside it. The same zombie is always off by the same amount, so listening longer doesn't help either. */
export function vague(id: number, x: number, z: number, eye: Vec3, share: number): [number, number] {
  const a = Math.abs(Math.sin(id * 12.9898) * 43758.5453) % 6.2832, off = Math.min(25, Math.hypot(x - eye[0], z - eye[2]) * share) * (0.7 + (Math.abs(Math.sin(id * 78.233) * 9631.7) % 0.3)); return [x + Math.sin(a) * off, z + Math.cos(a) * off];
}
/** Points on the water's edge. */
function coastline(w: World) { const out: [number, number][] = []; for (let j = 0; j < N; j += 2) for (let i = 0; i < N; i += 2) { const k = j * (N + 1) + i, h = w.height[k]; if (h > 0 !== w.height[k + 2] > 0 || h > 0 !== w.height[Math.min(k + 2 * (N + 1), w.height.length - 1)] > 0) out.push([i * 2 - HALF, j * 2 - HALF]); } return out; }
/** A car on the screen. push: how fast it gains speed, in m/s². down: a wheel touches the ground. */
export interface Heard { id: number; type: number; p: Vec3; q: Quat; v: Vec3; slide: number; push: number; down: boolean }

export class Ears {
  /** The player's own pedal, -1 to 1. */ pedal = 0; /** the player's own car */ me = 0;
  private drives = new Map<number, Drive>(); private cars: Heard[] = []; private ear: Ear = { p: [0, 0, 0], right: [1, 0], ahead: [0, 1] }; private time = 0;
  private jerk = 0; private knocked = 0; private rattle = 0; private lastCrash = { t: -9, p: [0, 0, 0] as Vec3 };
  constructor(private sound: Sound, private world: World) {}
  private birdAt = 2; private shore?: [number, number][]; private coast?: { at: Vec3; far: number }; private coastAt = 0; private trees?: Vec3[];
  private phase?: Round["phase"]; private second = 0; private left = 0; private hot = 0; private heartAt = 0;

  /** The round: countdown, start, last minute, winner. now: the server's time in ms. */
  clock(r: Round, now: number, me: number) {
    const S = this.sound, left = (r.until - now) / 1000, was = this.phase, second = Math.ceil(left), at = { bus: "effects" as const, vary: 0, keep: true }; this.phase = r.phase; this.hot = 0;
    if (r.phase === "countdown") { if (second !== this.second && second >= 1 && second <= 3) S.play("beep", { ...at, loud: -19 }); }
    else if (r.phase === "play") {
      if (was === "countdown") S.play("go", { ...at, loud: -16 }); const last = r.frenzy / 1000;
      if (left < last && left > 0) { this.hot = 1 - left / last; if (was === "play" && this.left >= last && left > 5) S.play("siren", { ...at, loud: -19 }); if (left <= 10 && second !== this.second && second >= 1) S.play("beep", { ...at, loud: -24, rate: second <= 3 ? 1.5 : 1.2 }); }
    } else if (r.phase === "over" && was === "play") { const best = r.results?.[0]?.kills ?? 0, mine = r.results?.find((p) => p.id === me)?.kills ?? 0; S.play(best && mine === best ? "win" : "over", { ...at, loud: -16, wait: 0.15 }); }
    this.second = second; this.left = left;
  }
  /** The last minute: a low chord that swells, and a heart that beats faster and faster. */
  private tension(dt: number) {
    if (!this.hot) { this.heartAt = 0; return; } this.sound.hold("dread", "dread", { bus: "effects", loud: -39 + 9 * this.hot, rate: 1 + 0.06 * this.hot });
    if ((this.heartAt -= dt) <= 0) { this.heartAt = lerp(1.05, 0.42, this.hot ** 1.5); this.sound.play("heart", { bus: "effects", loud: -26 + 6 * this.hot, rate: 1 + 0.12 * this.hot, vary: 0.02 }); }
  }
  /** Wind, sea and birds. */
  private island(zombies: Seen[], dt: number) {
    const S = this.sound, W = this.world, [x, y, z] = this.ear.p, high = ramp(3, 26, y);
    S.hold("wind", "wind", { bus: "island", loud: -37 + 7 * high, rate: 0.92 + 0.16 * high });
    if ((this.coastAt -= dt) <= 0) { // where the nearest beach is
      this.coastAt = 0.25; this.shore ??= coastline(W); let far = 1e9, sx = 0, sz = 0, sum = 0;
      for (const [a, b] of this.shore) { const d = Math.hypot(a - x, b - z); if (d > 130) continue; far = Math.min(far, d); const w = 1 / (d + 3) ** 3; sum += w; sx += a * w; sz += b * w; }
      this.coast = sum ? { at: [sx / sum, 0, sz / sum], far } : undefined;
    }
    if (this.coast) S.hold("sea", "sea", { bus: "island", loud: -27, at: this.coast.at, near: 16, far: 130 });
    if ((this.birdAt -= dt) > 0) return; this.birdAt = 0.7 + Math.random() * 3.4;
    // Birds sit in the trees. None of them sings with a zombie around, so silence is a warning.
    this.trees ??= W.props.filter((p) => p.type !== "house" && p.type !== "wreck" && p.type !== "rock").map((p): Vec3 => [p.x, p.y + 4, p.z]); const sea = this.coast && this.coast.far < 55 && Math.random() < 0.45, near = (a: number, b: number, d: number) => zombies.some((q) => Math.hypot(q.x - a, q.z - b) < d); if (near(x, z, 40)) return;
    let at: Vec3 | undefined; if (sea) { const a = Math.random() * 6.28; at = [this.coast!.at[0] + Math.sin(a) * 25, 12, this.coast!.at[2] + Math.cos(a) * 25]; } else for (let i = 0; i < 12 && !at; i++) { const t = this.trees[Math.floor(Math.random() * this.trees.length)], d = t ? Math.hypot(t[0] - x, t[2] - z) : 0; if (t && d > 8 && d < 85) at = t; }
    if (at && !near(at[0], at[2], 45)) S.play(sea ? "gull" : Math.random() < 0.14 ? "crow" : "bird", { bus: "island", at, near: 18, far: 110, loud: sea ? -22 : -21, vary: 0.08 });
  }
  private states = new Map<number, number>(); private growlAt = 1; private snarlAt = 0; private giantAt = 0; private scratchAt = 0; private hitAt = new Map<number, number>();
  private deaths: number[] = []; private rest = 0; private restAt: Vec3 = [0, 0, 0]; private mashAt = -9; private streak = new Streak(); private tickAt = 0;

  /** A zombie is crushed. own: by the player, then it is played at once and full. speed: of the car, in m/s. version: which voice, only for the test page. */
  crushed(p: Vec3, kind: number, speed: number, own: boolean, version?: number) {
    const S = this.sound, k = ramp(8, 33, speed), at: Vec3 = [p[0], p[1] + 1, p[2]], place = { bus: "effects" as const, at, near: own ? 14 : 9, far: 130 }, less = own ? 0 : -5; if (own) { this.lastCrash = { t: this.time, p: [...p] }; S.duck(kind === GIANT ? 11 : 7, kind === GIANT ? 0.9 : 0.4); }
    this.deaths = this.deaths.filter((t) => t > this.time - 0.5);
    if (kind === GIANT) { // worth many kills: everyone around hears it
      S.play("giant", { ...place, near: own ? 20 : 32, far: 230, loud: -8, vary: 0.04, version, keep: true }); S.play("impact", { ...place, loud: -9 + less, rate: 0.7 }); S.play("mash", { ...place, loud: -12 + less, rate: 0.8 }); return;
    }
    if (this.deaths.length >= (own ? DEATHS : DEATHS - 1)) { this.rest++; this.restAt = at; return; } // the rest becomes one bigger crunch
    this.deaths.push(this.time); const runner = kind === RUNNER, late = 0.015 + Math.random() * 0.05;
    S.play("impact", { ...place, loud: lerp(-17, -11, k) + less, rate: lerp(1.22, 0.78, k), keep: own });
    S.play("crunch", { ...place, loud: -15 + less, vary: 0.1, wait: 0.008 + Math.random() * 0.02, keep: own });
    S.play(runner ? "runner" : "walker", { ...place, loud: (runner ? -16 : -14) + less, vary: 0.08, wait: late, version });
  }
  /** Run over too slowly: it is down, but not dead. */
  toppled(id: number, p: Vec3, kind: number, speed: number, own: boolean) {
    if (this.time - (this.hitAt.get(id) ?? -9) < 1.6) return; this.hitAt.set(id, this.time); const S = this.sound, big = kind === GIANT, place = { bus: "effects" as const, at: [p[0], p[1] + 1, p[2]] as Vec3, near: own ? 14 : 9, far: big ? 150 : 90 }, less = own ? 0 : -5;
    if (own) { this.lastCrash = { t: this.time, p: [...p] }; S.duck(4, 0.25); }
    S.play("topple", { ...place, loud: lerp(-19, -14, ramp(3, 12, speed)) + less, rate: big ? 0.7 : 1 }); S.play(big ? "rumble" : "grunt", { ...place, loud: (big ? -14 : -17) + less, rate: big ? 1.35 : kind === RUNNER ? 1.55 : 1, vary: 0.08, wait: 0.07 + Math.random() * 0.06 });
  }
  /** The server has counted the player's kill. */
  tick(kind: number) {
    const from = Math.max(this.time, this.tickAt), rate = this.streak.next(from); this.tickAt = from + 0.075;
    for (let i = 0; i < (kind === GIANT ? 4 : 1); i++) this.sound.play("tick", { bus: "effects", loud: -17, rate: rate * [1, 1.26, 1.5, 2][i], vary: 0, wait: from - this.time + i * 0.085, keep: true });
  }

  /** All zombies this player knows about: they growl, chase and scratch. */
  private horde(zombies: Seen[], dt: number) {
    const S = this.sound, [ex, , ez] = this.ear.p, far = (z: Seen) => Math.hypot(z.x - ex, z.z - ez), quiet: Seen[] = [], angry: Seen[] = [], hanging: Seen[] = [], giants: Seen[] = [], states = new Map<number, number>();
    const at = (z: Seen, share: number): Vec3 => { const [x, y] = vague(z.id, z.x, z.z, this.ear.p, share); return [x, this.world.ground(x, y).h + 1.5, y]; }, some = <T>(a: T[]) => a[Math.floor(Math.random() * a.length)];
    const voice = (z: Seen, loud: number) => S.play(z.kind === RUNNER ? "shriek" : "snarl", { bus: "effects", at: at(z, 0.12), near: 12, far: 110, loud, vary: 0.1 });
    for (const z of zombies) {
      const was = this.states.get(z.id); states.set(z.id, z.st);
      if (z.kind === GIANT) giants.push(z); else if (z.st === WANDER) quiet.push(z); else if (z.st === CHASE) angry.push(z); if (z.st === HOLD) hanging.push(z);
      if (was === undefined || was === z.st) continue;
      if (z.st === DOWN) this.toppled(z.id, [z.x, this.world.ground(z.x, z.z).h, z.z], z.kind, 6, false);
      else if (z.st === CHASE && was === WANDER && z.kind !== GIANT && far(z) < 70 && this.snarlAt < 1.2) { voice(z, -14); this.snarlAt = Math.max(this.snarlAt, 0.25); }
      else if (z.st === HOLD) S.play("impact", { bus: "effects", at: this.on(z), near: 9, far: 80, loud: -23, rate: 1.3, cut: 3000 });
      if (z.kind === GIANT && z.st === CHASE && was === WANDER) this.giantAt = Math.min(this.giantAt, 0.2);
    }
    this.states = states; if (this.hitAt.size > 60) for (const [id, t] of this.hitAt) if (this.time - t > 5) this.hitAt.delete(id);
    // Wandering ones: a growl now and then, more often when there are many. The nearer of two is chosen.
    if ((this.growlAt -= dt) <= 0) {
      this.growlAt = (1.7 + 7 / (quiet.length + 2)) * (0.6 + Math.random() * 0.9); if (quiet.length) { const a = some(quiet), b = some(quiet), z = far(a) < far(b) ? a : b; S.play(z.kind === RUNNER ? "hiss" : "growl", { bus: "effects", at: at(z, 0.4), near: 24, far: 175, loud: -20, vary: 0.1 }); }
    }
    if ((this.snarlAt -= dt) <= 0) { this.snarlAt = angry.length ? (0.35 + 2.2 / (angry.length + 1)) * (0.6 + Math.random() * 0.8) : 0.2; if (angry.length) { const z = some(angry); voice(z, -15); } }
    if ((this.giantAt -= dt) <= 0) { this.giantAt = 0.5; const z = some(giants); if (z && z.st !== DOWN) { const wild = z.st !== WANDER; S.play(wild ? "roar" : "rumble", { bus: "effects", at: at(z, wild ? 0.12 : 0.4), near: wild ? 26 : 34, far: 200, loud: wild ? -14 : -17, vary: 0.06, keep: true }); this.giantAt = (wild ? 3.5 : 7) + Math.random() * 4; } }
    // The ones that hang on a car scratch on its metal
    if ((this.scratchAt -= dt) <= 0) { this.scratchAt = 0.15; const z = some(hanging); if (z) { const own = z.car === this.me; S.play("scratch", { bus: "effects", at: this.on(z), near: own ? 12 : 6, far: 70, loud: own ? -19 : -22, rate: z.kind === GIANT ? 0.6 : 1, vary: 0.15 }); if (Math.random() < 0.45) S.play(z.kind === GIANT ? "roar" : z.kind === RUNNER ? "shriek" : "snarl", { bus: "effects", at: this.on(z), near: own ? 12 : 6, far: 70, loud: -20, vary: 0.1, wait: 0.15 }); this.scratchAt = (0.3 + 0.7 / hanging.length) * (0.7 + Math.random() * 0.6); } }
    // More deaths than fit: one bigger crunch, which grows with their number
    if (this.rest && this.time - this.mashAt > 0.2) { S.play("mash", { bus: "effects", at: this.restAt, near: 14, far: 130, loud: -14 + Math.min(4, this.rest), keep: true }); this.rest = 0; this.mashAt = this.time; }
  }
  /** Where a zombie hangs on a car. */
  private on(z: Seen): Vec3 { const c = this.cars.find((x) => x.id === z.car); if (!c) return [z.x, this.world.ground(z.x, z.z).h + 1, z.z]; const [x, y] = SPOTS[z.spot] ?? SPOTS[0]; return add(c.p, rotate(c.q, [x, 0, y])); }

  /** For every car in every picture. */
  car(c: Heard) { this.cars.push(c); }
  /** How hard the ground pushes the player's own car up, in m/s². */
  bump(up: number) { this.jerk = Math.max(this.jerk, up); }
  /** A car hits something. hard: the speed it loses at once, in m/s. */
  crash(id: number, p: Vec3, hard: number) {
    if (this.time - this.lastCrash.t < 0.14 && Math.hypot(p[0] - this.lastCrash.p[0], p[2] - this.lastCrash.p[2]) < 7) return; // two cars that hit each other make one crash
    this.lastCrash = { t: this.time, p: [...p] }; const k = ramp(1.2, 16, hard), own = id === this.me;
    this.sound.play("crash", { bus: "effects", loud: lerp(-27, -9, Math.sqrt(k)), at: own ? undefined : [...p], near: 9, far: 190, rate: lerp(1.25, 0.82, k), cut: lerp(2200, 14000, k), keep: k > 0.4 }); if (own) this.rattle = Math.max(this.rattle, k);
  }
  /** A car comes down after a jump. hard: how fast it falls, in m/s. */
  land(id: number, p: Vec3, hard: number) {
    const k = ramp(1.5, 11, hard), own = id === this.me; if (!k) return;
    this.sound.play("land", { bus: "effects", loud: lerp(-27, -13, Math.sqrt(k)), at: own ? undefined : [...p], near: 8, far: 110, rate: lerp(1.3, 0.85, k), cut: lerp(1800, 12000, k) }); if (own) this.rattle = Math.max(this.rattle, 0.5 + k);
  }

  /** Once for every picture, last. */
  frame(eye: Vec3, look: Vec3, dt: number, zombies: Seen[] = []) {
    const x = look[0] - eye[0], z = look[2] - eye[2], l = Math.hypot(x, z) || 1; this.time += dt;
    this.ear = { p: eye, ahead: [x / l, z / l], right: [-z / l, x / l] };
    this.horde(zombies, dt); this.island(zombies, dt); this.tension(dt);
    const far = (c: Heard) => (c.id === this.me ? -1 : Math.hypot(c.p[0] - eye[0], c.p[1] - eye[1], c.p[2] - eye[2]));
    this.cars.sort((a, b) => far(a) - far(b)); this.cars.forEach((c, i) => this.drive(c, i <= FRIENDS, dt)); this.cars = [];
    for (const id of this.drives.keys()) if (!this.seen.has(id)) this.drives.delete(id); this.seen.clear();
    this.sound.frame(this.ear);
  }
  private seen = new Set<number>();

  private drive(c: Heard, near: boolean, dt: number) {
    let d = this.drives.get(c.id); if (!d) this.drives.set(c.id, d = new Drive()); this.seen.add(c.id);
    const own = c.id === this.me, ahead = forwardSpeed(c), speed = Math.hypot(c.v[0], c.v[2]), S = this.sound, k = speed / TOP_SPEED;
    // What a friend's foot does has to be guessed: gaining speed, or keeping it up against the wind.
    const gas = own ? (this.pedal * ahead > -0.8 ? Math.abs(this.pedal) : 0) : c.push * Math.sign(ahead || 1) < -1.5 ? 0 : clamp((c.push * Math.sign(ahead || 1)) / 6 + k * 0.6, 0, 1);
    const spin = !c.down || (c.slide > 0.4 && gas > 0.5), m = MOTORS[c.type], changed = m ? d.step(m, ahead, gas, spin, dt) : 0; if (!m) d.load = lerp(d.load, gas, 1 - Math.exp(-6 * dt));
    if (!near) return;
    const at = own ? undefined : c.p, name = c.type === 2 ? "diesel" : "buggy", place = { bus: "engine" as const, at, near: 7, far: 150 }, id = `${c.id} `;
    // A friend who comes closer sounds a little higher, and lower when driving away.
    const dx = c.p[0] - this.ear.p[0], dz = c.p[2] - this.ear.p[2], away = own ? 0 : (c.v[0] * dx + c.v[2] * dz) / (Math.hypot(dx, dz) || 1), pass = 340 / (340 + clamp(away, -40, 40));
    if (m) {
      const revs = d.fire / m.max, loud = (own ? -37 : -30) + revs * 4.5 + d.load * 4.5, dull = 700 + 2600 * revs + 5200 * d.load;
      for (const [i, share, rate] of blend(FIRE[name], d.fire)) if (share > 0.02) S.hold(id + name + i, `${name}${i}` as "buggy0", { ...place, loud: loud + 20 * Math.log10(share), rate: rate * pass, cut: dull });
      if (changed && own) S.play("knock", { bus: "engine", loud: -37, rate: 1.7, cut: 3000 });
      if (changed > 0 && c.type === 2) S.play("valve", { ...place, loud: (own ? -35 : -30) + d.load * 3, rate: 1, vary: 0.08, at: at && [...at] });
    } else {
      S.hold(id + "whine", "electric", { ...place, loud: (own ? -50 : -44) + 15 * Math.sqrt(k) + d.load * 5 * ramp(0, 6, speed), rate: (0.3 + 2.3 * k) * pass, cut: 1400 + 5200 * k });
      if (own || speed < 14) S.hold(id + "fan", "fan", { ...place, loud: (own ? -41 : -38) + d.load * 3, rate: 0.9 + d.load * 0.25 + k * 0.3 });
    }
    // Tyres: rolling, and sliding sideways or braking hard
    const slip = c.down ? Math.max(c.slide, ramp(4, 13, -c.push * Math.sign(ahead)) * 0.7) * ramp(1.5, 9, speed) : 0, road = this.world.ground(c.p[0], c.p[2]).h > 0.1 ? 1 : 0;
    const roll = c.down ? ramp(0.5, 7, speed) * (0.35 + 0.65 * k) : 0, tyres = { bus: "effects" as const, at, near: 6, far: 100 };
    if (roll && own) S.hold(id + "dirt", "dirt", { ...tyres, loud: -32 + 20 * Math.log10(roll), rate: 0.72 + 0.5 * k, cut: road ? 1200 + 7000 * k : 700 });
    if (slip > 0.04) S.hold(id + "skid", "skid", { ...tyres, loud: (own ? -26 : -21) + 20 * Math.log10(slip) * 0.8, rate: 0.8 + 0.3 * k + 0.12 * slip }); else if (roll && !own) S.hold(id + "dirt", "dirt", { ...tyres, loud: -26 + 20 * Math.log10(roll), rate: 0.75 + 0.5 * k });
    if (!own) return;
    if (speed > 8) S.hold("rush", "rush", { bus: "effects", loud: -62 + 31 * ramp(6, 33, speed) ** 0.7, rate: 0.75 + 0.5 * k });
    // Suspension: every hard bump knocks, and shakes the loose parts of the buggy
    this.knocked -= dt; const hard = ramp(7, 42, this.jerk); this.jerk = 0;
    if (hard > 0 && this.knocked <= 0 && c.down) { this.knocked = 0.11; S.play("knock", { bus: "effects", loud: lerp(-33, -20, Math.sqrt(hard)), rate: lerp(1.15, 0.9, hard) * (c.type === 2 ? 0.8 : 1), vary: 0.09 }); this.rattle = Math.max(this.rattle, 0.25 + hard * 0.75); }
    this.rattle *= Math.exp(-3.2 * dt);
    if (c.type === 0) S.hold("rattle", "rattle", { bus: "engine", loud: -47 + 5 * d.load + 7 * k + 11 * Math.min(1, this.rattle), rate: 0.85 + 0.35 * k });
  }
}
