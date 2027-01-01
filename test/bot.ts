// A simulated player: connects like a browser, drives the real car physics and hunts zombies. In a mode with a gun it also aims, fires, reloads and gets ammo crates.
import { carInfo } from "../cars/list";
import { modeInfo } from "../modes/list";
import { newCar, stepCar, STEP, forwardSpeed } from "../shared/car";
import { meets, ON_CAR, stop, type Target } from "../shared/bullets";
import { Gun, joint } from "../shared/gun";
import { norm, rotate, sub, type Vec3 } from "../shared/math";
import { pack, SEND_HZ, unpackSnap, VERSION, type Wire } from "../shared/protocol";
import { weaponInfo } from "../weapons/list";
import { Weak } from "../shared/weak";
import { World } from "../shared/world";
import { DOWN, HOLD } from "../shared/zombies";
import { ZOMBIES } from "../zombies/list";
import { hidingSpots } from "../server/horde";
const world = new World(), spots = hidingSpots(world);

export class Bot {
  ws!: WebSocket; id = 0; code = ""; players: any[] = []; round: any; hits: any[] = []; fixes = 0; held = 0; bytes = 0; parked = false; bait = false; quiet = false; zombies: number[] = [];
  /** How much health its car has (0 is a wreck, 1 is a new one), how often it was destroyed, and how long each car lasted, in seconds. */
  left = 1; side = 0; weak = new Weak(); wrecks = 0; lives: number[] = []; private bornAt = 0; private newGun = false;
  /** Its gun, the ammo crates, how many bullets it has fired, how often it has changed the magazine, how often the server told it what is in the gun, and how many of these were a crate or a new car. */
  /** heard: how many shots of each friend it has seen, by their id. */
  heard = new Map<number, number>();
  /** How late the server's messages were made, in ms, by the server's own clock. */
  late: number[] = []; private snapAt = 0;
  gun?: Gun; crates: [number, number, 0 | 1][] = []; fired = 0; reloads = 0; gunFixes = 0; gunNews = 0;
  car = newCar(world.spawn(0).p, 0); private offset = 0; private timer: any; private reset = true; private goal: [number, number] = [0, 0]; private stuck = 0; private space = 0; private closed = false;
  private old = new Map<number, [number, number]>(); private crowdAt = 0; private crowdGap = 100; private steps: [number, boolean, boolean][] = []; private burst = false;
  constructor(private url: string, public name: string, public key = Math.random().toString(36).slice(2).padEnd(12, "x")) {}

  async join(code?: string) {
    this.closed = false; this.ws = new WebSocket(this.url); this.ws.binaryType = "arraybuffer";
    this.ws.onmessage = (e) => {
      const text = typeof e.data === "string"; this.bytes += text ? e.data.length : e.data.byteLength; this.receive(text ? JSON.parse(e.data) : unpackSnap(e.data));
    };
    await new Promise((r, no) => { this.ws.onopen = r; this.ws.onerror = no; });
    this.send(code ? { t: "join", v: VERSION, code, name: this.name, color: 0, key: this.key } : { t: "create", v: VERSION, name: this.name, color: 0, key: this.key });
    for (let i = 0; i < 100 && !this.round; i++) await new Promise((r) => setTimeout(r, 20));
    this.timer = setInterval(() => this.drive(), 50);
    return this;
  }
  send(m: object) { if (this.ws.readyState === 1) this.ws.send(JSON.stringify(m)); }
  leave() { clearInterval(this.timer); this.closed = true; this.ws.close(); this.round = undefined; this.id = 0; }
  get assists() { return this.players.find((p) => p.id === this.id)?.assists ?? 0; }
  get kills() { return this.players.find((p) => p.id === this.id)?.kills ?? 0; }

  private toStart() { const s = world.spawn(this.players.find((p) => p.id === this.id)?.slot ?? 0); this.place(s.p, s.yaw); }
  private place(p: Vec3, yaw: number) { this.car = newCar(p, yaw); this.reset = true; this.stuck = 0; }
  private receive(m: any) {
    if (this.closed) return;
    if (m.t === "welcome") { this.id = m.id; this.code = m.code; this.players = m.players; this.toStart(); }
    else if (m.t === "players") this.players = m.players;
    else if (m.t === "round") { if (m.round.phase === "countdown" && this.round?.phase !== "countdown") this.toStart(); if (m.round.phase === "play" && this.round?.phase !== "play") { const { gun } = modeInfo(m.round.mode); this.gun = gun && new Gun(weaponInfo(gun.weapon)); this.steps = []; if (this.round) { this.wrecks = 0; this.lives = []; this.bornAt = performance.now(); } } this.round = m.round; }
    else if (m.t === "crates") this.crates = m.list;
    else if (m.t === "wreck") { const p = this.players.find((x) => x.id === m.id); if (p) p.deaths = m.deaths; if (m.id === this.id) { this.wrecks++; this.lives.push((performance.now() - this.bornAt) / 1000); } }
    else if (m.t === "born") { this.place(m.p, m.yaw); this.weak = new Weak(); this.steps = []; this.newGun = true; this.bornAt = performance.now(); }
    else if (m.t === "shove") this.car.v = [this.car.v[0] + m.v[0], this.car.v[1] + 1, this.car.v[2] + m.v[1]];
    else if (m.t === "gun") { this.gunFixes++; if (this.newGun || m.spare === this.gun?.info.spare) this.gunNews++; this.newGun = false; this.gun?.set(m); for (const [t, fire, reload] of this.steps) if (t > m.at) this.gun?.step(t, fire, reload); }
    else if (m.t === "hit") { this.hits.push(m); const p = this.players.find((x) => x.id === m.by); if (p) p.kills = m.kills; for (const [id, n] of m.help ?? []) { const h = this.players.find((x) => x.id === id); if (h) h.assists = n; } }
    else if (m.t === "fix") { this.fixes++; this.place([m.s[0], m.s[1], m.s[2]], 0); }
    else if (m.t === "snap") {
      this.left = (m.mine ?? 255) / 255; this.side = m.side ?? 0;
      this.offset = m.at - performance.now(); if (this.snapAt) this.late.push(Math.max(0, m.at - this.snapAt - 1000 / SEND_HZ)); this.snapAt = m.at; for (const [id, , gun] of m.cars) if (gun) this.heard.set(id, gun[2]);
      if (m.z) { this.old.clear(); for (let i = 0; i < this.zombies.length; i += 7) this.old.set(this.zombies[i], [this.zombies[i + 2], this.zombies[i + 3]]); this.crowdGap = Math.max(50, m.at - this.crowdAt); this.crowdAt = m.at; this.zombies = m.z; }
    }
  }
  /** Aims at the nearest zombie it can see, in the body, and fires in bursts. The answer is what a browser sends with its position. */
  private shoot(s: Wire, seen: number): number[] | undefined {
    const { gun, zombies: Z } = this; if (!gun || this.quiet || !this.left || this.round?.phase !== "play") return;
    const o = joint(s, carInfo(""), gun.info), k = (seen - this.crowdAt) / this.crowdGap, near: { d: number; at: Target }[] = [];
    for (let i = 0; i < Z.length; i += 7) {
      const st = Z[i + 1] & 7, was = this.old.get(Z[i]) ?? [Z[i + 2], Z[i + 3]], x = (Z[i + 2] + (Z[i + 2] - was[0]) * k) / 10, z = (Z[i + 3] + (Z[i + 3] - was[1]) * k) / 10, d = Math.hypot(x - o[0], z - o[2]); // it has walked on since then
      if ((st !== HOLD || Z[i + 5] !== this.id) && d > 3 && d < 90) near.push({ d: st === HOLD ? d - 25 : d, at: { kind: ZOMBIES[Z[i + 1] >> 3], x, z, h: world.ground(x, z).h + (st === HOLD ? ON_CAR : 0), // helping a friend comes first
        yaw: ((Z[i + 4] & 127) / 64) * 6.2832, down: st === DOWN } });
    }
    let aim: Vec3 | null = null; near.sort((a, b) => a.d - b.d);
    for (const { at } of near.slice(0, 4)) { const lie = at.down ? 1.05 * at.kind.scale : 0, to: Vec3 = [at.x - Math.sin(at.yaw) * lie, at.h + (at.down ? 0.2 : 1.15) * at.kind.scale, at.z - Math.cos(at.yaw) * lie], d = norm(sub(to, o)), hit = meets(world, o, d, at); if (hit && stop(world, o, d, hit.t) >= hit.t - 0.01) { aim = d; break; } }
    this.burst = gun.heat < 0.25 || (this.burst && gun.heat < 0.6); const d = aim ?? rotate(this.car.q, [0, 0, 1]), fire = !!aim && this.burst && !this.reset, reload = !aim && gun.loaded < 40 && !this.reset, was = gun.full;
    if (gun.step(seen, fire, reload)) this.fired++; if (gun.full && !was) this.reloads++;
    this.steps.push([seen, fire, reload]); if (this.steps.length > 80) this.steps.shift();
    return [Math.atan2(d[0], d[2]), Math.asin(d[1]), fire ? 1 : 0, reload ? 1 : 0, gun.loaded, gun.spare];
  }
  private drive() {
    const c = this.car, Z = this.zombies, f = rotate(c.q, [0, 0, 1]), v = forwardSpeed(c);
    let best = 1e9, load = 0, aim: [number, number] | null = null;
    for (let i = 0; i < Z.length; i += 7) {
      if ((Z[i + 1] & 7) === HOLD) { if (Z[i + 5] === this.id) load += ZOMBIES[Z[i + 1] >> 3].weight; continue; }
      const d = Math.hypot(Z[i + 2] / 10 - c.p[0], Z[i + 3] / 10 - c.p[2]); if (d < best) { best = d; aim = [Z[i + 2] / 10, Z[i + 3] / 10]; }
    }
    this.held = Math.max(this.held, load);
    if (Math.hypot(this.goal[0] - c.p[0], this.goal[1] - c.p[2]) < 15 || !this.goal[0]) this.goal = spots[Math.floor(Math.random() * spots.length)];
    const far = ([x, z]: number[]) => Math.hypot(x - c.p[0], z - c.p[2]), box = this.gun && (this.gun.spare < 200 || this.left < 0.45) ? this.crates.filter((b) => b[2]).sort((a, b) => far(a) - far(b))[0] : undefined;
    if (box) { this.goal = [box[0], box[1]]; aim = null; } // more bullets or a better car first
    const [ax, az] = aim ?? this.goal, e = Math.atan2(ax - c.p[0], az - c.p[2]) - Math.atan2(f[0], f[2]), err = Math.atan2(Math.sin(e), Math.cos(e));
    if (this.bait) this.parked = best < (this.parked ? 40 : 25); // stops near zombies and waits for them
    const go = this.round?.phase === "play" && !this.parked && this.left > 0;
    this.stuck = go && Math.abs(v) < 2 ? this.stuck + 0.05 : Math.max(0, this.stuck - 0.02);
    const back = this.stuck > 1 && this.stuck < 2.2;
    // Sharp turns are driven as a drift: a tap on Space, then gas until the car almost points at the target, then off the gas to straighten.
    this.space = go && !back && Math.abs(err) > 1 && v > 10 && c.drift === 0 && c.grounded === 4 && this.space < -0.5 ? 0.2 : this.space - 0.05;
    const gas = c.drift > 0 && Math.abs(err) < 0.35 ? 0 : 1, { weak } = this; weak.step(modeInfo(this.round?.mode).car, this.left, this.side, 0.05);
    for (let i = 0; i < 0.05 / STEP; i++) stepCar(c, go ? { throttle: back ? -1 : gas, steer: Math.max(-1, Math.min(1, err * 2.5)) * (back ? -1 : 1), handbrake: this.space > 0, load, power: weak.power, pull: weak.pull } : { throttle: v > 1.5 ? -1 : 0, steer: 0, handbrake: v <= 1.5, load }, world); // Space alone would let it roll past the zombies
    if (this.left && (c.flipped > 1.6 || c.p[1] < -1.6 || this.stuck > 5)) { const r = world.nearestRoad(c.p[0], c.p[2]); this.place([r.x, world.ground(r.x, r.z).h + 1.2, r.z], Math.atan2(r.dx, r.dz)); }
    const s = pack(c.p, c.q, c.v, c.steer, c.slide), seen = performance.now() + this.offset, gun = this.shoot(s, seen);
    this.send({ t: "s", s, seen, ...(gun ? { gun } : {}), ...(this.reset ? { reset: true } : {}) }); this.reset = false;
  }
}
