// Connection to the server, plus smooth playback of the other players' cars.
import { add, lerp, mul, nlerp, type Quat, type Vec3 } from "../shared/math";
import { modeInfo, MODES } from "../modes/list";
import { fastest } from "../shared/car";
import { CAR_DELAY } from "../shared/zombies";
import { unpack, unpackCrowd, type GunState, type Player, type Round, type ToClient, type ToServer, type Wire } from "../shared/protocol";
import { Crowd } from "./crowd";

const DELAY = CAR_DELAY; // show others a moment in the past, so there is always data to blend between
interface Snap { at: number; s: ReturnType<typeof unpack> }

export class Remote {
  snaps: Snap[] = []; roll = 0;
  push(at: number, w: Wire) {
    const last = this.snaps.at(-1);
    if (last && at <= last.at) return;
    this.snaps.push({ at, s: unpack(w) });
    if (this.snaps.length > 20) this.snaps.shift();
  }
  sample(now: number) {
    const s = this.pose(now);
    if (!s) return null;
    const t = now - DELAY, recent = this.snaps.filter((x) => x.at <= t && x.at > t - 220).map((x) => x.s.v);
    return { ...s, hitV: fastest([s.v, ...recent]) };
  }
  private pose(now: number) {
    const S = this.snaps, t = now - DELAY;
    if (!S.length) return null;
    let i = S.length - 1;
    while (i > 0 && S[i - 1].at > t) i--;
    const b = S[i], a = S[i - 1];
    if (t >= b.at || !a) { // no newer data yet: keep going the same way for a moment
      const dt = Math.max(0, Math.min(0.25, (t - b.at) / 1000));
      return { ...b.s, p: add(b.s.p, mul(b.s.v, dt)) };
    }
    const k = (t - a.at) / (b.at - a.at), d = (b.at - a.at) / 1000;
    if (Math.hypot(b.s.p[0] - a.s.p[0], b.s.p[2] - a.s.p[2]) > 15) return b.s; // respawned: jump, don't slide
    const p = a.s.p.map((_, j) => { // curve through both points using the speeds
      const k2 = k * k, k3 = k2 * k;
      return (2 * k3 - 3 * k2 + 1) * a.s.p[j] + (k3 - 2 * k2 + k) * d * a.s.v[j] + (3 * k2 - 2 * k3) * b.s.p[j] + (k3 - k2) * d * b.s.v[j];
    }) as Vec3;
    return { p, q: nlerp(a.s.q, b.s.q, k) as Quat, v: a.s.v.map((x, j) => lerp(x, b.s.v[j], k)) as Vec3, steer: lerp(a.s.steer, b.s.steer, k), slide: a.s.slide };
  }
}

/** Marks this browser tab, so after a reload or a lost connection the server gives the kills back. */
function tabKey() {
  const fresh = Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, "0")).join("");
  try { // a copied tab must get its own key, so reuse the stored one only after a reload
    const nav = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined, old = sessionStorage.getItem("zc-key");
    if (old && nav?.type === "reload") return old;
    sessionStorage.setItem("zc-key", fresh);
  } catch { /* private mode */ }
  return fresh;
}

export class Net {
  crowd = new Crowd(); round: Round = { phase: "lobby", until: 0, mode: MODES[0].id, mins: 5, frenzy: 0, host: 0 }; private key = tabKey();
  onRound = (_was: Round["phase"]) => {}; onHit = (_: { z: number; kind: string; by: number; kills: number; way?: number }) => {}; onGun = (_: GunState) => {}; onCrates = (_: [number, number, 0 | 1][]) => {}; onRare = (_kind: string) => {};
  ws?: WebSocket; id = 0; code = ""; players: Player[] = []; remotes = new Map<number, Remote>();
  ping = 0; private offset: number | null = null; private who = { name: "", color: 0, car: "" }; private tries = 0;
  onJoin = () => {}; onError = (_: string) => {}; onPlayers = () => {}; onLink = (_: boolean) => {}; onFix = (_: Wire) => {};

  constructor() { setInterval(() => this.send({ t: "ping", at: performance.now() }), 2000); }

  start(name: string, color: number, car: string, code?: string, rejoin = false) {
    this.who = { name, color, car };
    const old = this.ws; this.ws = undefined; old?.close();
    const ws = new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/ws`);
    this.ws = ws; ws.binaryType = "arraybuffer";
    ws.onopen = () => this.send(code ? { t: "join", code, name, color, car, rejoin, key: this.key } : { t: "create", name, color, car, key: this.key });
    ws.onmessage = (e) => {
      if (ws !== this.ws) return;
      if (typeof e.data === "string") return this.receive(JSON.parse(e.data));
      const { at, list } = unpackCrowd(e.data); this.crowd.push(at, list);
    };
    ws.onclose = () => {
      if (ws !== this.ws) return;
      this.ws = undefined;
      if (!this.id) return this.onError("Can't reach the game server. Check your internet and try again.");
      this.onLink(false);
      setTimeout(() => this.start(this.who.name, this.who.color, this.who.car, this.code, true), Math.min(8000, 700 * 1.6 ** this.tries++));
    };
  }
  send(m: ToServer) { if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(m)); }
  now() { return performance.now() + (this.offset ?? 0); }

  /** Track the clock difference: follow faster messages at once, slower ones gradually. */
  private sync(at: number) {
    const o = at - performance.now();
    this.offset = this.offset === null || o > this.offset ? o : this.offset + (o - this.offset) * 0.01;
  }

  private receive(m: ToClient) {
    if (m.t === "welcome") {
      const first = !this.id;
      this.id = m.id; this.code = m.code; this.tries = 0; this.offset = null; this.remotes.clear(); this.crowd.clear();
      this.setPlayers(m.players); this.onLink(true);
      if (first) this.onJoin();
    } else if (m.t === "players") this.setPlayers(m.players);
    else if (m.t === "snap") {
      this.sync(m.at);
      if (m.z) this.crowd.push(m.at, m.z);
      for (const [id, s] of m.cars) if (id !== this.id) {
        if (!this.remotes.has(id)) this.remotes.set(id, new Remote());
        this.remotes.get(id)!.push(m.at, s);
      }
    } else if (m.t === "round") {
      this.sync(m.at); const was = this.round.phase; this.round = m.round; this.crowd.wounds = !!modeInfo(m.round.mode).health; this.onRound(was);
    } else if (m.t === "hit") {
      const p = this.players.find((x) => x.id === m.by); if (p) p.kills = m.kills;
      this.onHit(m);
    } else if (m.t === "rare") this.onRare(m.kind);
    else if (m.t === "gun") this.onGun(m); else if (m.t === "crates") this.onCrates(m.list);
    else if (m.t === "pong") this.ping = Math.round(performance.now() - m.at);
    else if (m.t === "fix") this.onFix(m.s);
    else if (m.t === "error") {
      const lost = this.id; this.id = 0; const ws = this.ws; this.ws = undefined; ws?.close();
      if (lost) this.onLink(true);
      this.onError(m.msg);
    }
  }
  private setPlayers(p: Player[]) {
    this.players = p;
    for (const id of this.remotes.keys()) if (!p.some((q) => q.id === id)) this.remotes.delete(id);
    this.onPlayers();
  }
}
