// All zombies of one round. Runs only on the server, so nobody can fake kills.
import { clamp, lerp, rotate, unrotate, type Quat, type Vec3 } from "../shared/math";
import { HX, HZ } from "../shared/car";
import { objectInfo } from "../objects/list";
import { meets, ON_CAR, type Part } from "../shared/bullets";
import type { World } from "../shared/world";
import { CAR_DELAY, CHASE, DOWN, GRAB_SPEED, HOLD, impact, LIFT, MAX_HOLD, mood, ram, RAM_AGAIN, SEE, SPOTS, touches, WANDER, ZOMBIE_DELAY } from "../shared/zombies";
import type { ModeInfo } from "../modes/list";
import { ZOMBIES, type ZombieInfo } from "../zombies/list";
import { Attacks } from "./attacks";

/** before: its speed one message ago. Every hit slows the car down at once in the player's browser, so the newest speed is already a bit too low. safeUntil: nobody can grab it before. shield: nothing can hurt it before, in modes in which cars have health. */
export interface CarView { id: number; p: Vec3; q: Quat; v: Vec3; speed: number; before?: number; swerve: number; safeUntil: number; shield?: number }
export interface Zombie {
  id: number; kind: ZombieInfo; st: number; x: number; z: number; yaw: number; vx: number; vz: number;
  home: [number, number]; goal: [number, number]; until: number; // until: end of the current state or walk
  car: number; spot: number; grip: number; noGrab: number; immune: number;
  dodgeUntil: number; dodgeNext: number; dodge: [number, number];
  prey: number; // the car it goes for in an attack, however far away, or 0
  jam: number; // how far others pushed it in the last step, in metres
  by: number; // the only car that can't hurt it until immune is over, or 0 for all cars
  health: number; lame: number; stun: number; // only in modes with health: what is left, and until when a hit in the leg, or any hit, slows it down
  hurt?: Map<number, number>; // only in modes with health: how much each player has taken from it, by their id
  hits: number; aim: number; next: number; // only in modes in which cars have health: the car it hits right now, or 0. For those with a punch: the car it lifts its arm against, and when it can punch again
  trail: [number, number, number, number?][]; // recent [time, x, z, state], to check hits as the player saw them
}
/** hurt: see Zombie. */
export interface Hit { z: number; kind: ZombieInfo; worth: number; hurt?: Map<number, number> }
/** A car loses health. x, z: where that came from. shove: how fast it flies away from there, in m/s. What happens then is in damage.ts. */
export interface Blow { car: number; damage: number; x: number; z: number; shove?: number }

/** Hiding places: in the woods, in the village or behind a hill, and always off the roads. */
export function hidingSpots(world: World): [number, number][] {
  const out: [number, number][] = [], trees = world.props.filter((p) => objectInfo(p.type).tree), houses = world.props.filter((p) => objectInfo(p.type).building);
  const near = (list: typeof trees, x: number, z: number, r: number) => { let n = 0; for (const p of list) if ((p.x - x) ** 2 + (p.z - z) ** 2 < r * r) n++; return n; };
  for (let x = -230; x <= 230; x += 4) for (let z = -230; z <= 230; z += 4) {
    const g = world.ground(x, z);
    if (g.h < 1.2 || g.n[1] < 0.8) continue;
    const rp = world.nearestRoad(x, z), d = Math.hypot(rp.x - x, rp.z - z);
    if (d < 13 || near(world.props, x, z, 2.2) || near(houses, x, z, 6)) continue;
    let ridge = -99;
    for (let k = 1; k < 8; k++) ridge = Math.max(ridge, world.ground(lerp(x, rp.x, k / 8), lerp(z, rp.z, k / 8)).h);
    const hill = ridge > Math.max(g.h, rp.h) + 1.5;
    if (hill || near(trees, x, z, 13) >= 4 || near(houses, x, z, 15)) out.push([x, z]);
  }
  return out;
}

const MANY = 5000, first = new Int32Array(200 * 200), next = new Int32Array(MANY), cell = new Int32Array(MANY), near = new Int32Array(MANY); // for separate()
const STUN = 300; // ms: how long a hit makes a zombie stagger, in modes with health
const ARM = 1.1, FOLLOW = 0.4, RUSH = 4; // for those with a punch: how far from the car's side it starts to lift its arm, how much further the arm still reaches when it comes down, in metres, and how fast it has to run for a charge, in m/s
const ROOMY = 0.4, SLOW = 5; // in modes with attacks: how far two zombies move apart in one go, in metres, and how much slower one gets that was pushed

export class Horde {
  list: Zombie[] = [];
  arrived: ZombieInfo[] = []; // rare ones that appeared in this tick, so the server can announce them
  private nextId = 1; private spawnAt = 0; private rare: { kind: ZombieInfo; at: number }[]; // at: when the next one comes
  private attacks?: Attacks; private time = 0; private blows: Blow[] = [];

  constructor(private world: World, private spots: [number, number][], now: number, private rand: () => number = Math.random, private rules: Pick<ModeInfo, "attacks" | "health" | "car"> = {}) {
    this.rare = ZOMBIES.flatMap((kind) => (kind.rare ? [{ kind, at: now + kind.rare.first[0] * 1000 + rand() * ((kind.rare.first[1] - kind.rare.first[0]) * 1000) }] : []));
    if (rules.attacks) this.attacks = new Attacks(rules.attacks, world, spots, now, rand);
  }

  /** The type of a new zombie: by the share of each, and the first type for all the rest. */
  private pick() { let x = this.rand(); for (const k of ZOMBIES) if ((x -= k.share ?? 0) < 0) return k; return ZOMBIES[0]; }
  /** The health of a new one. */
  full(kind: ZombieInfo) { return kind.health * (this.rules.health?.times ?? 1); }
  add(kind: ZombieInfo, x: number, z: number): Zombie {
    const n: Zombie = { id: this.nextId++, kind, st: WANDER, x, z, yaw: this.rand() * 6.28, vx: 0, vz: 0, home: [x, z], goal: [x, z], until: 0, car: 0, spot: 0,
      grip: 0, noGrab: 0, immune: 0, dodgeUntil: 0, dodgeNext: 0, dodge: [0, 0], prey: 0, jam: 0, by: 0, health: this.full(kind), lame: 0, stun: 0, hits: 0, aim: 0, next: 0, trail: [] };
    this.list.push(n);
    return n;
  }
  /** Adds a small group in a hiding place far from every car. */
  private group(cars: CarView[], room: number) {
    let best = this.spots[0], far = -1;
    for (let t = 0; t < 14; t++) {
      const s = this.spots[Math.floor(this.rand() * this.spots.length)], d = Math.min(...cars.map((c) => Math.hypot(c.p[0] - s[0], c.p[2] - s[1])), 999);
      if (d > far) { far = d; best = s; }
      if (d > 65) break;
    }
    this.settle(best, Math.min(room, 1 + Math.floor(this.rand() * 4)));
  }
  /** Adds n zombies around a place. */
  private settle(at: [number, number], n: number, prey = 0) {
    for (let i = 0; i < n; i++) {
      const x = at[0] + (this.rand() - 0.5) * 7, z = at[1] + (this.rand() - 0.5) * 7;
      this.add(this.pick(), ...(i && this.world.roadDist(x, z) > 9 && this.world.ground(x, z).h > 1 ? [x, z] : at) as [number, number]).prey = prey;
    }
  }
  /** The same for modes with attacks: bigger groups, and in an attack they come for somebody. */
  private reinforce(attacks: Attacks, now: number, cars: CarView[], most: number, frenzy: boolean) {
    const { want, due } = attacks.step(now, most, frenzy, this.list, cars), empty = !this.list.length;
    if (!due) return;
    // The island is full, but some are so far away that nobody knows them: they make room for a group that comes closer.
    if (attacks.on && this.list.length >= want) { let n = attacks.size(); this.list = this.list.filter((z) => z.prey || z.kind.rare || z.st === HOLD || cars.some((c) => Math.hypot(c.p[0] - z.x, c.p[2] - z.z) < SEE + 10) || n-- <= 0); }
    do {
      const n = Math.min(want - this.list.length, attacks.size()), to = n > 0 && attacks.place(this.list, cars); if (!to) return;
      this.settle(to.at, n, to.prey);
    } while (empty); // the island fills up when the round starts
  }

  tick(now: number, dt: number, cars: CarView[], target: number, frenzy: boolean) {
    this.arrived = []; this.time = now;
    if (this.attacks) this.reinforce(this.attacks, now, cars, target, frenzy);
    else if (now >= this.spawnAt || this.list.length < target * 0.6) {
      this.spawnAt = now + (frenzy ? 350 : 900);
      do { if (this.list.length < target) this.group(cars, target - this.list.length); } while (this.list.length < target * 0.6);
    }
    for (const r of this.rare) {
      const next = now + r.kind.rare!.again * 1000;
      if (this.list.some((z) => z.kind === r.kind)) r.at = Math.max(r.at, next);
      else if (now >= r.at) { this.group(cars, 1); const z = this.list.at(-1)!; z.kind = r.kind; z.health = this.full(r.kind); r.at = next; this.arrived.push(r.kind); }
    }
    for (const z of this.list) {
      z.hits = 0; if (z.st === HOLD) this.hang(z, now, dt, cars); else if (z.st === LIFT) this.lift(z, now, cars); else this.walk(z, now, dt, cars, frenzy);
      z.trail.push([now, z.x, z.z, z.st]); if (z.trail.length > 18) z.trail.shift();
    }
    if (this.rules.car) this.hurt(now, dt, cars, this.rules.car.most);
    this.separate(this.attacks ? ROOMY : 0.12); if (this.attacks) this.separate(ROOMY); // a dense crowd needs more of it
  }

  /** What all zombies with `hurts` do to each car in this tick, together and with a limit. */
  private hurt(now: number, dt: number, cars: CarView[], most: number) {
    for (const c of cars) {
      if (now < (c.shield ?? 0)) continue; let sum = 0, x = 0, y = 0;
      for (const z of this.list) if (z.hits === c.id) { const n = z.kind.hurts ?? 0; sum += n; x += z.x * n; y += z.z * n; }
      if (sum) this.blows.push({ car: c.id, damage: Math.min(most, sum) * dt, x: x / sum, z: y / sum });
    }
  }
  /** Everything that has hurt a car since the last time. */
  taken() { const b = this.blows; this.blows = []; return b; }

  /** Total weight hanging on a car. */
  weight(car: number) { let w = 0; for (const z of this.list) if (z.st === HOLD && z.car === car) w += z.kind.weight; return w; }
  /** Drops every zombie from a car (the player respawned or left). */
  release(car: number, now: number) { for (const z of this.list) if (z.st === HOLD && z.car === car) this.fall(z, now, 0, 0); }

  /** A car is a wreck: everyone lets go of it and looks for somebody else. */
  forget(car: number, now: number) { this.release(car, now); for (const z of this.list) { if (z.prey === car) z.prey = 0; if (z.aim === car) z.aim = 0; } }

  private fall(z: Zombie, now: number, vx: number, vz: number) {
    z.st = DOWN; z.car = 0; z.vx = vx; z.vz = vz; z.trail = [];
    z.until = now + 2200; z.immune = now + 900; z.by = 0; z.noGrab = now + 3500;
  }

  private hang(z: Zombie, now: number, dt: number, cars: CarView[]) {
    const c = cars.find((k) => k.id === z.car);
    if (!c) return this.fall(z, now, 0, 0);
    const [sx, sz] = SPOTS[z.spot], o = rotate(c.q, [sx, 0, sz]);
    z.x = c.p[0] + o[0]; z.z = c.p[2] + o[2]; z.yaw = Math.atan2(-o[0], -o[2]); if (this.rules.car) z.hits = c.id;
    // Speed and swerving loosen the grip; otherwise it slowly recovers.
    const loss = Math.max(0, (c.speed - 8) / 6) + Math.max(0, (c.swerve - 5) / 9);
    z.grip = Math.min(z.kind.grip, z.grip + (loss > 0 ? -loss : 0.3) * dt);
    if (z.grip <= 0) { const l = Math.hypot(o[0], o[2]) || 1; this.fall(z, now, c.v[0] * 0.4 + (o[0] / l) * 5, c.v[2] * 0.4 + (o[2] / l) * 5); }
  }

  private walk(z: Zombie, now: number, dt: number, cars: CarView[], frenzy: boolean) {
    const k = z.kind, speed = k.speed * (frenzy ? 1.3 : 1) * this.pace(z, now);
    if (z.st === DOWN) {
      z.vx *= 1 - 3 * dt; z.vz *= 1 - 3 * dt;
      if (now >= z.until) { z.st = WANDER; z.until = 0; }
      return this.move(z, dt);
    }
    let c: CarView | undefined, d = (z.st === CHASE ? 55 : 34) * (frenzy ? 1.4 : 1);
    for (const o of cars) { const e = Math.hypot(o.p[0] - z.x, o.p[2] - z.z); if (e < d) { d = e; c = o; } }
    if (!c && z.prey) c = cars.find((o) => o.id === z.prey);
    let tx: number, tz: number, want: number;
    if (c) {
      z.st = CHASE;
      const gap = this.gap(z, c), level = this.level(z, c), beside = gap < 0.6 && level && c.speed < GRAB_SPEED;
      if (this.rules.car && k.punch) { if (level && this.punch(z, c, gap, now)) return; }
      else if (beside && now > z.noGrab && now > c.safeUntil && this.grab(z, c)) return;
      if (this.rules.car && beside) z.hits = c.id; // no place left to hang on to, but it can hit the car
      tx = c.p[0] - z.x; tz = c.p[2] - z.z; want = gap < 0.3 ? 0 : speed;
      if (this.attacks && !k.big) { want *= Math.max(0.05, 1 - z.jam * SLOW); z.jam = 0; } // somebody is in the way: a big crowd doesn't walk into itself
      if (k.dodges && now >= z.lame) this.dodge(z, c, now, -tx, -tz);
      if (now < z.dodgeUntil) { [tx, tz] = z.dodge; want = 9.5; }
    } else {
      if (z.st === CHASE || now >= z.until) {
        z.st = WANDER; z.until = now + 3000 + this.rand() * 5000;
        const a = this.rand() * 6.28, r = this.rand() * 9;
        z.goal = [z.home[0] + Math.cos(a) * r, z.home[1] + Math.sin(a) * r];
        if (this.world.roadDist(...z.goal) < 9) z.goal = z.home;
      }
      tx = z.goal[0] - z.x; tz = z.goal[1] - z.z;
      const far = Math.hypot(tx, tz); want = far < 0.8 ? 0 : far > 15 ? 2.6 : 1.1;
    }
    const l = Math.hypot(tx, tz) || 1, e = 1 - Math.exp(-(now < z.dodgeUntil ? 14 : 5) * dt);
    z.vx = lerp(z.vx, (tx / l) * want, e); z.vz = lerp(z.vz, (tz / l) * want, e);
    if (c || want) z.yaw = Math.atan2(tx, tz);
    this.move(z, dt);
    if (c && c.speed < 3.5) { // a slow car is solid: walk around it, not through it
      const m = unrotate(c.q, [z.x - c.p[0], 0, z.z - c.p[2]]), ox = HX + k.r - Math.abs(m[0]), oz = HZ + k.r - Math.abs(m[2]);
      if (ox > 0 && oz > 0) {
        const o = rotate(c.q, ox < oz ? [Math.sign(m[0] || 1) * ox, 0, 0] : [0, 0, Math.sign(m[2] || 1) * oz]);
        z.x += o[0]; z.z += o[2];
      }
    }
  }

  /** How far it is from the side of a car, in metres. */
  private gap(z: Zombie, c: CarView) { const l = unrotate(c.q, [z.x - c.p[0], 0, z.z - c.p[2]]); return Math.hypot(Math.max(0, Math.abs(l[0]) - HX), Math.max(0, Math.abs(l[2]) - HZ)) - z.kind.r; }
  /** Is the car about as high as the ground it stands on? It can't reach one that jumps over it. */
  private level(z: Zombie, c: CarView) { return Math.abs(c.p[1] - this.world.ground(z.x, z.z).h) < 2.5; }

  /** A heavy one is near a car. Returns true if it stops to lift its arm. An angry one that is running doesn't: it runs into the car. */
  private punch(z: Zombie, c: CarView, gap: number, now: number) {
    const p = z.kind.punch!, x = c.p[0] - z.x, y = c.p[2] - z.z, rush = (x * z.vx + y * z.vz) / (Math.hypot(x, y) || 1); if (now < z.next || now < (c.shield ?? 0)) return false;
    if (rush > RUSH && mood(z.kind, z.health / this.full(z.kind)) === "angry") {
      if (gap > 0.5 || c.speed >= z.kind.crush) return false; // a car that fast rams it, and not the other way round
      z.next = now + p.every * 1000; z.vx *= 0.2; z.vz *= 0.2; this.blows.push({ car: c.id, damage: p.charge, x: z.x, z: z.z, shove: p.shove }); return false;
    }
    if (gap > ARM || c.speed >= GRAB_SPEED) return false;
    z.st = LIFT; z.aim = c.id; z.until = now + p.lift * 1000; z.next = now + p.every * 1000; z.vx = z.vz = 0; z.yaw = Math.atan2(x, y); return true;
  }
  /** It stands there with its arm up, and turns to the car. Whoever drives away in time gets nothing. */
  private lift(z: Zombie, now: number, cars: CarView[]) {
    const c = cars.find((k) => k.id === z.aim); if (!c) { z.st = CHASE; return; }
    z.yaw = Math.atan2(c.p[0] - z.x, c.p[2] - z.z); if (now < z.until) return;
    z.st = CHASE; if (now >= (c.shield ?? 0) && this.level(z, c) && this.gap(z, c) < ARM + FOLLOW) this.blows.push({ car: c.id, damage: z.kind.punch!.damage, x: z.x, z: z.z });
  }

  /** How fast it is compared with a healthy one. Always 1 in modes without health. */
  private pace(z: Zombie, now: number) {
    const { health } = this.rules, { tough } = z.kind; if (!health) return 1;
    const m = mood(z.kind, z.health / this.full(z.kind)); return (now < z.stun ? 0.25 : 1) * (now < z.lame ? health.leg.pace : 1) * (m ? tough![m] : 1);
  }
  /** Only in modes with health: a zombie is hit. by: the player who did it. Returns true if that kills it. Whoever calls this then takes it off the list. */
  wound(z: Zombie, damage: number, part: Part, now: number, by = 0) {
    const { head, leg } = this.rules.health!, { tough } = z.kind, much = Math.min(z.health, damage * (part === "head" && !tough ? head : 1)); // more than it has left doesn't count
    z.health -= much; (z.hurt ??= new Map()).set(by, (z.hurt.get(by) ?? 0) + much);
    if (part === "leg" && !tough) z.lame = now + leg.time * 1000;
    if (!tough || part === "body") z.stun = now + STUN;
    return z.health <= 0;
  }

  private grab(z: Zombie, c: CarView) {
    if (this.weight(c.id) + z.kind.weight > MAX_HOLD) return false;
    const used = new Set(this.list.filter((o) => o.st === HOLD && o.car === c.id).map((o) => o.spot)), l = unrotate(c.q, [z.x - c.p[0], 0, z.z - c.p[2]]);
    let best = -1, d = 1e9;
    SPOTS.forEach(([x, y], i) => { const e = Math.hypot(l[0] - x, l[2] - y); if (!used.has(i) && e < d) { d = e; best = i; } });
    if (best < 0) return false;
    z.st = HOLD; z.car = c.id; z.spot = best; z.grip = z.kind.grip;
    return true;
  }

  /** Some jump out of the way of a fast car that is about to hit them. ax, az: from car to zombie. */
  private dodge(z: Zombie, c: CarView, now: number, ax: number, az: number) {
    if (now < z.dodgeNext || c.speed < 9) return;
    const vx = c.v[0] / c.speed, vz = c.v[2] / c.speed, ahead = ax * vx + az * vz, side = ax * vz - az * vx;
    if (ahead < 0 || ahead / c.speed > 0.75 || Math.abs(side) > 2.6) return;
    z.dodgeNext = now + 2000;
    if (this.rand() > 0.6) return; // sometimes it is too slow
    const s = side < 0 ? -1 : 1;
    z.dodge = [vz * s, -vx * s]; z.dodgeUntil = now + 450;
  }

  private move(z: Zombie, dt: number) {
    const x = z.x + z.vx * dt, y = z.z + z.vz * dt, r = z.kind.r;
    if (this.world.ground(x, y).h > 0.4) { z.x = x; z.z = y; } else { z.vx = z.vz = 0; } // they don't swim
    for (const c of this.world.collidersNear(z.x, z.z)) {
      const dx = z.x - c.x, dz = z.z - c.z;
      if (c.kind === "circle") {
        const d = Math.hypot(dx, dz) || 0.01, reach = c.r + r;
        if (d < reach) { z.x = c.x + (dx / d) * reach; z.z = c.z + (dz / d) * reach; }
      } else {
        const cs = Math.cos(c.yaw), sn = Math.sin(c.yaw), lx = dx * cs - dz * sn, lz = dx * sn + dz * cs;
        const ox = c.hx + r - Math.abs(lx), oz = c.hz + r - Math.abs(lz);
        if (ox <= 0 || oz <= 0) continue;
        const px = ox < oz ? Math.sign(lx || 1) * ox : 0, pz = ox < oz ? 0 : Math.sign(lz || 1) * oz;
        z.x += px * cs + pz * sn; z.z += -px * sn + pz * cs;
      }
    }
  }

  /** Nobody stands inside somebody else. Only those in the same or a neighbouring square of 3 metres are compared, always in the order of the list. */
  private separate(most: number) {
    const L = this.list, W = 200, at = (v: number) => clamp(Math.floor(v / 3) + 100, 1, W - 2); first.fill(-1);
    for (let i = L.length - 1; i >= 0; i--) if (L[i].st < DOWN || L[i].st === LIFT) { const k = at(L[i].z) * W + at(L[i].x); cell[i] = k; next[i] = first[k]; first[k] = i; }
    for (let i = 0; i < L.length; i++) {
      const a = L[i], c = cell[i]; if (a.st >= DOWN && a.st !== LIFT) continue; let n = 0; first[c] = next[i]; // it leaves its square, so only later ones are found
      for (let v = -W; v <= W; v += W) for (let u = -1; u <= 1; u++) for (let j = first[c + v + u]; j >= 0; j = next[j]) { let k = n++; for (; k && near[k - 1] > j; k--) near[k] = near[k - 1]; near[k] = j; }
      for (let k = 0; k < n; k++) this.push(a, L[near[k]], most);
    }
  }
  private push(a: Zombie, b: Zombie, most: number) {
    const dx = b.x - a.x, dz = b.z - a.z, gap = a.kind.r + b.kind.r + 0.25;
    if (Math.abs(dx) > gap || Math.abs(dz) > gap) return;
    const d = Math.hypot(dx, dz) || 0.01, push = clamp(gap - d, 0, most) / 2;
    a.x -= (dx / d) * push; a.z -= (dz / d) * push; b.x += (dx / d) * push; b.z += (dz / d) * push; a.jam += push; b.jam += push;
  }

  /** A car moved from `from` to where it is now. seenAt: the moment the driver's screen was showing. */
  strike(c: CarView, from: Vec3, seenAt: number, now: number): Hit[] {
    const hits: Hit[] = [], dist = Math.hypot(c.p[0] - from[0], c.p[2] - from[2]), steps = clamp(Math.ceil(dist), 1, 8), reach = 40 + dist; // much further than a zombie gets in the moment between now and seenAt
    const { health } = this.rules, fast = Math.max(c.speed, c.before ?? 0), blow = (z: Zombie) => { // what the hit does: nothing, knock it over, or kill it
      if (!health) { const what = impact(z.kind, z.st === DOWN, c.speed); return what === "knock" && z.st === DOWN ? null : what; }
      const hit = ram(z.kind, health, fast); return hit && (z.health <= hit.damage ? "crush" : hit.falls ? "knock" : "stagger");
    };
    const alive = (z: Zombie) => {
      if (z.st === HOLD || (now < z.immune && (!z.by || z.by === c.id)) || !z.trail.length) return true;
      const [x, y] = this.rewind(z, seenAt);
      if (Math.hypot(x - c.p[0], y - c.p[2]) > 6 + dist) return true;
      const what = blow(z), h = this.world.ground(x, y).h;
      if (!what) return true;
      let hit = false;
      for (let i = 1; i <= steps && !hit; i++) hit = touches(c.p.map((v, j) => lerp(from[j], v, i / steps)) as Vec3, c.q, x, y, h, z.kind, 0.2);
      if (!hit) return true;
      if (health) this.wound(z, ram(z.kind, health, fast)!.damage, "body", now, c.id);
      if (this.rules.car && z.kind.punch && fast >= z.kind.crush && now >= (c.shield ?? 0)) this.blows.push({ car: c.id, damage: z.kind.punch.rammed, x, z: y });
      if (what === "stagger") { z.immune = now + RAM_AGAIN; z.by = c.id; return true; }
      if (what === "crush") { hits.push({ z: z.id, kind: z.kind, worth: z.kind.worth, hurt: z.hurt }); return false; }
      const dx = z.x - c.p[0], dz = z.z - c.p[2], l = Math.hypot(dx, dz) || 1;
      // Not immune without health: speeding up while still driving over it is a real crush.
      const trail = z.trail; this.fall(z, now, c.v[0] * 0.9 + (dx / l) * 3, c.v[2] * 0.9 + (dz / l) * 3); z.trail = trail; z.immune = health ? now + RAM_AGAIN : 0; z.by = c.id;
      return true;
    };
    let dead = false; for (const z of this.list) if (Math.abs(z.x - c.p[0]) < reach && Math.abs(z.z - c.p[2]) < reach && !alive(z)) { dead = true; z.trail = []; }
    if (dead) this.list = this.list.filter((z) => !hits.some((h) => h.z === z.id));
    return hits;
  }
  /** The first zombie that a bullet from o in direction d meets within far metres, after how many metres, and where it is hit. seenAt: the moment on the screen of the shooter. car: theirs, because nobody can hit what hangs on their own car. */
  target(o: Vec3, d: Vec3, far: number, seenAt: number, car: number): { z: Zombie; t: number; part: Part } | null {
    let best: { z: Zombie; t: number; part: Part } | null = null;
    for (const z of this.list) {
      if (z.st === HOLD && z.car === car) continue;
      const mid = (z.x - o[0]) * d[0] + (z.z - o[2]) * d[2]; if (mid < -12 || Math.abs((z.x - o[0]) * d[2] - (z.z - o[2]) * d[0]) > 12) continue; // nobody gets further than that between seenAt and now
      const [x, y, st] = z.trail.length ? this.rewind(z, z.st === HOLD ? seenAt + ZOMBIE_DELAY - CAR_DELAY : seenAt) : [z.x, z.z, z.st];
      const hit = meets(this.world, o, d, { kind: z.kind, x, z: y, h: this.world.ground(x, y).h + (st === HOLD ? ON_CAR : 0), yaw: z.yaw, down: st === DOWN }); if (hit && hit.t < far) { best = { z, ...hit }; far = hit.t; }
    }
    return best;
  }
  /** A player who dropped out is back with a new id: the damage they did is still theirs. */
  rename(old: number, id: number) { for (const { hurt } of this.list) if (hurt?.has(old)) { hurt.set(id, hurt.get(old)!); hurt.delete(old); } }
  /** Takes a dead one off the list. */
  remove(z: Zombie) { this.list = this.list.filter((o) => o !== z); }
  /** Where a zombie was at that moment, and what it was doing. */
  private rewind(z: Zombie, at: number): [number, number, number] {
    const T = z.trail; let i = T.length - 1;
    while (i > 0 && T[i][0] > at) i--;
    const a = T[i], b = T[Math.min(i + 1, T.length - 1)], k = b[0] > a[0] ? clamp((at - a[0]) / (b[0] - a[0]), 0, 1) : 0;
    return [lerp(a[1], b[1], k), lerp(a[2], b[2], k), a[3] ?? z.st];
  }

  /** The zombies near a point, as a compact list of numbers (7 per zombie). The type is its place in ZOMBIES here, because this is sent 10 times a second. The fifth number is where it looks (0 to 63), 64 more if it limps, and 128 more for every 255th of its health that is gone. */
  wire(p: Vec3): number[] {
    const out: number[] = [];
    for (const z of this.list) if (Math.hypot(z.x - p[0], z.z - p[2]) < SEE)
      out.push(z.id, ZOMBIES.indexOf(z.kind) * 8 + z.st, Math.round(z.x * 10), Math.round(z.z * 10), (Math.round((z.yaw / 6.2832) * 64) & 63) + (this.time < z.lame ? 64 : 0) + 128 * Math.min(254, Math.ceil((1 - z.health / this.full(z.kind)) * 255)), z.car, z.spot);
    return out;
  }
}
