// My own car: driving, the start line, getting back to the road, and hitting zombies.
// This browser drives it, so that steering reacts at once, and tells the server where it is. The server checks that (server/checks.ts) and decides about every kill.
import { forwardSpeed, newCar, STEP, stepCar, type Car, type Input, type Other } from "../shared/car";
import { lerp, nlerp, rotate, type Quat, type Vec3 } from "../shared/math";
import { pack, SEND_HZ, unpack, type Wire } from "../shared/protocol";
import type { World } from "../shared/world";
import { modeInfo } from "../modes/list";
import { Weak } from "../shared/weak";
import { DOWN, HOLD, impact, ram, RAM_AGAIN, touches, ZOMBIE_DELAY } from "../shared/zombies";
import type { Camera } from "./camera";
import type { Seen } from "./crowd";
import type { Dust } from "./graphics/dust";
import type { MyGun } from "./gun";
import type { Net } from "./net";
import type { Pose } from "./shots";
import type { Ears } from "./sound/ears";

/** How the chosen car stands behind the menu: with the sun on its front. */
export const SHOW_YAW = -2.5;

export class MyCar {
  car: Car;
  /** The chosen car behind the menu. */
  parked: Car;
  /** When the zombies let go after the player asked to get back to the road, or 0. */
  escapeAt = 0;
  private prevP: Vec3; private prevQ: Quat; private acc = 0; // one step of the physics ago, and the time that is left for the next step
  private weak = new Weak(); // how much worse a damaged car drives
  private jumped = false; private sendAt = 0; private lastReset = -9999; private falling = 0;

  constructor(private world: World, private net: Net, private camera: Camera, private dust: Dust, private ears: Ears) {
    const start = world.spawn(0); this.parked = newCar(start.p, SHOW_YAW);
    for (let i = 0; i < 300; i++) stepCar(this.parked, { throttle: 0, steer: 0, handbrake: true }, world);
    this.car = newCar(start.p, start.yaw); this.prevP = [...this.car.p]; this.prevQ = this.car.q;
  }

  /** My car is destroyed: it only rolls to a stop. */
  get dead() { return this.net.left === 0; }

  // ---------- where it stands ----------
  private place(p: Vec3, yaw: number) {
    this.car = newCar(p, yaw); this.prevP = [...p]; this.prevQ = this.car.q; this.camera.jump(yaw); this.jumped = true; this.falling = 0;
  }
  /** To its place on the start line. */
  toStart() { this.weak = new Weak(); const s = this.world.spawn(this.net.players.find((p) => p.id === this.net.id)?.slot ?? 0); this.place(s.p, s.yaw); }
  /** Back to the nearest road. */
  private respawn() {
    if (performance.now() - this.lastReset < 2000) return;
    this.lastReset = performance.now();
    const { car, world } = this, r = world.nearestRoad(car.p[0], car.p[2]), f = rotate(car.q, [0, 0, 1]), s = f[0] * r.dx + f[2] * r.dz < 0 ? -1 : 1;
    this.place([r.x, world.ground(r.x, r.z).h + 1.2, r.z], Math.atan2(r.dx * s, r.dz * s));
  }
  /** A new car, where the server wants it. */
  born(p: Vec3, yaw: number) { this.place(p, yaw); this.escapeAt = 0; this.weak = new Weak(); }
  /** Something heavy ran into my car. */
  shove([x, z]: [number, number]) { const { car } = this; car.v = [car.v[0] + x, car.v[1] + 1, car.v[2] + z]; }
  /** R, or T in modes with a gun: at once when free, but slow while zombies hold the car, so it is no easy way out. */
  askRespawn() {
    if (this.net.round.phase === "countdown" || this.dead) return;
    if (!this.net.crowd.load(this.net.id)) this.respawn(); else if (!this.escapeAt) this.escapeAt = performance.now() + 4000;
  }
  /** The server says where the car really is. */
  fix(w: Wire) { const { car } = this, s = unpack(w); car.p = s.p; car.q = s.q; car.v = [0, 0, 0]; car.w = [0, 0, 0]; this.prevP = [...car.p]; this.prevQ = car.q; }

  /** Which way it looks. */
  get yaw() { const f = rotate(this.car.q, [0, 0, 1]); return Math.atan2(f[0], f[2]); }

  // ---------- driving ----------
  /** Drives on for dt seconds. load: the weight of the zombies on the car. others: friends' cars. */
  drive(now: number, dt: number, pedals: Input, load: number, others: Other[], zombies: Seen[]) {
    const { ears, dead, weak, net } = this, { phase, mode } = net.round; weak.step(modeInfo(mode).car, net.left, net.side, dt);
    const v = forwardSpeed(this.car), inp: Input = phase === "countdown" ? { throttle: 0, steer: 0, handbrake: true } : dead ? { throttle: Math.abs(v) > 1.5 ? -Math.sign(v) : 0, steer: 0, handbrake: Math.abs(v) <= 1.5 } : { ...pedals, load, power: weak.power, pull: weak.pull };
    this.acc += dt;
    while (this.acc >= STEP) {
      const { car } = this; this.prevP = [...car.p]; this.prevQ = car.q;
      stepCar(car, inp, this.world, others); this.acc -= STEP;
      if (!car.grounded) this.falling = Math.min(this.falling, car.v[1]); else if (this.falling) this.land();
    }
    ears.me = this.net.id; ears.pedal = inp.throttle;
    if (dead) { this.escapeAt = 0; return; }
    if (phase === "play") this.hitZombies(zombies, now);
    if (this.escapeAt) { if (!load) this.escapeAt = 0; else if (now >= this.escapeAt) { this.escapeAt = 0; this.respawn(); } }
    if (this.car.flipped > 1.6 || this.car.p[1] < -1.6) { this.lastReset = Math.min(this.lastReset, now - 2000); this.respawn(); }
  }
  /** Tells the server where it is, 20 times a second. gun: my gun fires together with these messages. type: the id of my car. pose: where a car is on this screen. */
  report(now: number, gun: MyGun, type: string, zombies: Seen[], pose: Pose) {
    const { net, car, jumped } = this, seen = Math.round(net.now() - ZOMBIE_DELAY), first = gun.eager(seen); if (now < this.sendAt && !first) return;
    this.sendAt = first ? now + 1000 / SEND_HZ : Math.max(now, this.sendAt + 1000 / SEND_HZ); const s = pack(car.p, car.q, car.v, car.steer, car.slide), shot = gun.step(s, seen, jumped, type, zombies, pose);
    net.send({ t: "s", s, seen, ...(shot ? { gun: shot } : {}), ...(jumped ? { reset: true } : {}) }); this.jumped = false;
  }
  /** Where to draw it: between the last two steps, so that it moves smoothly on every screen. */
  pose(): { p: Vec3; q: Quat } { const k = this.acc / STEP; return { p: this.prevP.map((v, i) => lerp(v, this.car.p[i], k)) as Vec3, q: nlerp(this.prevQ, this.car.q, k) }; }

  /** The car touches the ground again: a hard landing shakes the camera. The dust comes from dust.car, for all cars. */
  private land() {
    const hard = -this.falling; this.falling = 0; if (hard < 4.5) return;
    this.camera.jolt(Math.min(0.9, (hard - 3) / 11));
  }

  /** Shows a hit the moment it happens on this screen. The server confirms the kill a little later. */
  private hitZombies(seen: Seen[], now: number) {
    const { car, world, dust, ears, net: { crowd, round } } = this, speed = Math.hypot(...car.v), { health } = modeInfo(round.mode);
    for (const s of seen) {
      const l = crowd.look(s.id);
      if (s.st === HOLD || now - l.held < 1100 || crowd.hidden(s.id, now) || !touches(car.p, car.q, s.x, s.z, world.ground(s.x, s.z).h, s.kind)) continue;
      const blow = health && ram(s.kind, health, speed); if (health && (!blow || now - l.bumped < RAM_AGAIN)) continue;
      const what = !blow ? impact(s.kind, s.st === DOWN, speed) : blow.damage >= crowd.health(s.id) * s.kind.health * health!.times ? "crush" : "knock";
      if (what === "crush") {
        const p = crowd.crush(s.id, now, car.v, world, s);
        if (p) { dust.splat(p, car.v, s.kind); ears.crushed(p, s.kind, true); this.camera.jolt(s.kind.big ? 0.8 : 0.32); const k = s.kind.big ? 0.62 : 0.96; car.v = [car.v[0] * k, car.v[1], car.v[2] * k]; }
      } else if (what === "knock" && (blow || (s.st !== DOWN && now - l.bumped > 1500))) {
        l.bumped = now; if (blow) { l.hit = now; this.camera.jolt(s.kind.big ? 0.5 : 0.14); }
        const k = s.st === DOWN ? 0.96 : s.kind.big ? 0.4 : 0.9; car.v = [car.v[0] * k, car.v[1], car.v[2] * k];
      }
    }
  }
}
