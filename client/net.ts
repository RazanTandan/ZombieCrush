// Connection to the server.
import { modeInfo, MODES } from "../modes/list";
import { unpackSnap, VERSION, type GunState, type Player, type Round, type ToClient, type ToServer, type Wire } from "../shared/protocol";
import type { Vec3 } from "../shared/math";
import { Crowd } from "./crowd";
import { Remote } from "./remote";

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
  onRound = (_was: Round["phase"]) => {}; onHit = (_: Extract<ToClient, { t: "hit" }>) => {}; onGun = (_: GunState) => {}; onCrates = (_: [number, number, 0 | 1][]) => {}; onRare = (_kind: string) => {};
  ws?: WebSocket; id = 0; code = ""; players: Player[] = []; remotes = new Map<number, Remote>();
  ping = 0; private offset: number | null = null; private who = { name: "", color: 0, car: "" }; private tries = 0;
  onWreck = (_: Extract<ToClient, { t: "wreck" }>) => {}; onBorn = (_p: Vec3, _yaw: number) => {}; onShove = (_: [number, number]) => {};
  /** How much health my car has, from 0 for a wreck to 1, from the newest message. Nothing in modes without it, and between rounds. */
  left: number | null = null;
  /** Which side of my car was hit most: 1 left, -1 right, 0 none. */
  side = 0;
  onJoin = () => {}; onError = (_: string) => {}; onPlayers = () => {}; onLink = (_: boolean) => {}; onFix = (_: Wire) => {};

  constructor() { setInterval(() => this.send({ t: "ping", at: performance.now() }), 2000); }

  start(name: string, color: number, car: string, code?: string, rejoin = false) {
    this.who = { name, color, car };
    const old = this.ws; this.ws = undefined; old?.close();
    const ws = new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/ws`);
    this.ws = ws; ws.binaryType = "arraybuffer";
    ws.onopen = () => this.send(code ? { t: "join", v: VERSION, code, name, color, car, rejoin, key: this.key } : { t: "create", v: VERSION, name, color, car, key: this.key });
    ws.onmessage = (e) => {
      if (ws === this.ws) this.receive(typeof e.data === "string" ? JSON.parse(e.data) : unpackSnap(e.data));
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
      this.sync(m.at); this.left = m.mine === undefined ? null : m.mine / 255; this.side = m.side ?? 0;
      if (m.z) this.crowd.push(m.at, m.z);
      for (const [id, s, gun, health] of m.cars) if (id !== this.id) {
        if (!this.remotes.has(id)) this.remotes.set(id, new Remote());
        this.remotes.get(id)!.push(m.at, s, gun, health);
      }
    } else if (m.t === "round") {
      this.sync(m.at); const was = this.round.phase; this.round = m.round; this.crowd.wounds = !!modeInfo(m.round.mode).health; this.crowd.fierce = !!modeInfo(m.round.mode).car; this.onRound(was);
    } else if (m.t === "hit") {
      const who = (id: number) => this.players.find((x) => x.id === id), p = who(m.by); if (p) p.kills = m.kills; for (const [id, n] of m.help ?? []) { const h = who(id); if (h) h.assists = n; }
      this.onHit(m);
    } else if (m.t === "rare") this.onRare(m.kind);
    else if (m.t === "wreck") { const p = this.players.find((x) => x.id === m.id); if (p) p.deaths = m.deaths; this.onWreck(m); } else if (m.t === "born") this.onBorn(m.p, m.yaw); else if (m.t === "shove") this.onShove(m.v);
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
