// A simulated player: connects like a browser, drives the real car physics and hunts zombies.
import { newCar, stepCar, STEP, forwardSpeed } from "../shared/car";
import { rotate, type Vec3 } from "../shared/math";
import { pack, unpackCrowd } from "../shared/protocol";
import { World } from "../shared/world";
import { HOLD } from "../shared/zombies";
import { ZOMBIES } from "../zombies/list";
import { hidingSpots } from "../server/horde";
const world = new World(), spots = hidingSpots(world);

export class Bot {
  ws!: WebSocket; id = 0; code = ""; players: any[] = []; round: any; hits: any[] = []; fixes = 0; held = 0; bytes = 0; parked = false; bait = false; zombies: number[] = [];
  car = newCar(world.spawn(0).p, 0); private offset = 0; private timer: any; private reset = true; private goal: [number, number] = [0, 0]; private stuck = 0; private space = 0; private closed = false;
  constructor(private url: string, public name: string, public key = Math.random().toString(36).slice(2).padEnd(12, "x")) {}

  async join(code?: string) {
    this.closed = false; this.ws = new WebSocket(this.url); this.ws.binaryType = "arraybuffer";
    this.ws.onmessage = (e) => {
      if (typeof e.data === "string") { this.bytes += e.data.length; return this.receive(JSON.parse(e.data)); }
      this.bytes += e.data.byteLength; if (!this.closed) this.zombies = unpackCrowd(e.data).list;
    };
    await new Promise((r, no) => { this.ws.onopen = r; this.ws.onerror = no; });
    this.send(code ? { t: "join", code, name: this.name, color: 0, key: this.key } : { t: "create", name: this.name, color: 0, key: this.key });
    for (let i = 0; i < 100 && !this.round; i++) await new Promise((r) => setTimeout(r, 20));
    this.timer = setInterval(() => this.drive(), 50);
    return this;
  }
  send(m: object) { if (this.ws.readyState === 1) this.ws.send(JSON.stringify(m)); }
  leave() { clearInterval(this.timer); this.closed = true; this.ws.close(); this.round = undefined; this.id = 0; }
  get kills() { return this.players.find((p) => p.id === this.id)?.kills ?? 0; }

  private toStart() { const s = world.spawn(this.players.find((p) => p.id === this.id)?.slot ?? 0); this.place(s.p, s.yaw); }
  private place(p: Vec3, yaw: number) { this.car = newCar(p, yaw); this.reset = true; this.stuck = 0; }
  private receive(m: any) {
    if (this.closed) return;
    if (m.t === "welcome") { this.id = m.id; this.code = m.code; this.players = m.players; this.toStart(); }
    else if (m.t === "players") this.players = m.players;
    else if (m.t === "round") { if (m.round.phase === "countdown" && this.round?.phase !== "countdown") this.toStart(); this.round = m.round; }
    else if (m.t === "hit") { this.hits.push(m); const p = this.players.find((x) => x.id === m.by); if (p) p.kills = m.kills; }
    else if (m.t === "fix") { this.fixes++; this.place([m.s[0], m.s[1], m.s[2]], 0); }
    else if (m.t === "snap") { this.offset = m.at - performance.now(); if (m.z) this.zombies = m.z; }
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
    const [ax, az] = aim ?? this.goal, e = Math.atan2(ax - c.p[0], az - c.p[2]) - Math.atan2(f[0], f[2]), err = Math.atan2(Math.sin(e), Math.cos(e));
    if (this.bait) this.parked = best < (this.parked ? 40 : 25); // stops near zombies and waits for them
    const go = this.round?.phase === "play" && !this.parked;
    this.stuck = go && Math.abs(v) < 2 ? this.stuck + 0.05 : Math.max(0, this.stuck - 0.02);
    const back = this.stuck > 1 && this.stuck < 2.2;
    // Sharp turns are driven as a drift: a tap on Space, then gas until the car almost points at the target, then off the gas to straighten.
    this.space = go && !back && Math.abs(err) > 1 && v > 10 && c.drift === 0 && c.grounded === 4 && this.space < -0.5 ? 0.2 : this.space - 0.05;
    const gas = c.drift > 0 && Math.abs(err) < 0.35 ? 0 : 1;
    for (let i = 0; i < 0.05 / STEP; i++) stepCar(c, go ? { throttle: back ? -1 : gas, steer: Math.max(-1, Math.min(1, err * 2.5)) * (back ? -1 : 1), handbrake: this.space > 0, load } : { throttle: 0, steer: 0, handbrake: true, load }, world);
    if (c.flipped > 1.6 || c.p[1] < -1.6 || this.stuck > 5) { const r = world.nearestRoad(c.p[0], c.p[2]); this.place([r.x, world.ground(r.x, r.z).h + 1.2, r.z], Math.atan2(r.dx, r.dz)); }
    this.send({ t: "s", s: pack(c.p, c.q, c.v, c.steer, c.slide), seen: performance.now() + this.offset, ...(this.reset ? { reset: true } : {}) }); this.reset = false;
  }
}
