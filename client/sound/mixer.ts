// The mixer: plays the sounds, puts them left, right, near and far, and keeps everything below the point where speakers distort.
import { clamp, type Vec3 } from "../../shared/math";
import { EnginePlayer, type Turn } from "./engine";
import { load, type Clip, type Group, type GunName, type VoiceName } from "./files";
import type { SoundName as Made } from "./recipes";
import { LEVEL, RATE } from "./tone";

declare const MAKER: string; // the program of maker.ts, filled in by the build
export const BUSES = ["car", "zombie", "island", "gun"] as const;
export type Bus = (typeof BUSES)[number];
export type SoundName = Made | VoiceName | GunName;
export const MOST = 32; // sounds at once
export const CROWD = 6; // zombie voices at once
export const SHOTS = 12; // sounds of guns at once: a gun that fires fast has several shots fading out
/** The volume sliders. at: where they stand at first, 0 to 1. gain: how much of the group gets through there. bend: how fast that changes when the slider moves. */
export const START: Record<Bus, { at: number; gain: number; bend: number }> = { car: { at: 0.62, gain: 0.7581, bend: 2 }, zombie: { at: 0.37, gain: 0.1643, bend: 2 }, island: { at: 0.15, gain: 0.0333, bend: 1.6 }, gun: { at: 0.4, gain: 0.14, bend: 2 } }; // chosen by the owner, except gun: that one only starts quieter than the cars. To move a start without changing how loud the slider is elsewhere: new gain = gain * (new at / at) ** bend
/** How much of a group gets through with its slider at v. */
export const share = (b: Bus, v: number) => START[b].gain * (v / START[b].at) ** START[b].bend;
const FAINT = 0.0018; // quieter than this nobody hears it next to an engine

/** Where the player listens from: the camera. right and ahead lie flat and are 1 long. */
export interface Ear { p: Vec3; right: [number, number]; ahead: [number, number] }
/** How a sound at p arrives: how loud (0 to 1), from which side (-1 left to 1 right), and up to which pitch: far away and behind it gets dull. near: full loudness up to here. far: not heard from here on. */
export function arrive(ear: Ear, p: Vec3, near: number, far: number) {
  const x = p[0] - ear.p[0], z = p[2] - ear.p[2], d = Math.hypot(x, p[1] - ear.p[1], z), flat = Math.hypot(x, z) || 1;
  const side = (x * ear.right[0] + z * ear.right[1]) / flat, front = (x * ear.ahead[0] + z * ear.ahead[1]) / flat, close = Math.min(1, d / 4);
  return { loud: (near / Math.max(near, d)) * clamp((far - d) / (far * 0.35), 0, 1), side: side * 0.85 * close, cut: Math.max(500, (15000 / (1 + (d / 55) ** 1.4)) * (front < 0 ? 1 + front * 0.6 * close : 1)) };
}
/** Picks one of several versions, never the same twice in a row. */
export class Shuffle { private last = new Map<string, number>(); pick(name: string, many: number, r = Math.random()) { const l = this.last.get(name); let v = Math.floor(r * (l === undefined || many < 2 ? many : many - 1)); if (l !== undefined && many > 1 && v >= l) v++; this.last.set(name, v); return v; } }
/** Decibels to the number a sound is multiplied with. */
export const power = (db: number) => 10 ** ((db - LEVEL) / 20);

export interface Play {
  bus: Bus; /** in decibels; everything is made at LEVEL */ loud: number;
  /** a place on the island; without one it is in the middle */ at?: Vec3; near?: number; far?: number;
  rate?: number; /** how much the pitch may differ each time */ vary?: number; /** seconds from now */ wait?: number; version?: number; /** takes away everything above this pitch */ cut?: number;
  /** more important than its loudness says: it is not the first to go when there are too many */ keep?: boolean;
}
interface Voice extends Play { src: AudioBufferSourceNode; gain: GainNode; pan?: StereoPannerNode; tone?: BiquadFilterNode; heard: number; /** when it began, and when it is over */ from: number; end: number; key?: string; fresh?: boolean; now: { gain: number; rate: number; side: number; cut: number } }

export class Sound {
  ctx?: BaseAudioContext; volume: Record<Bus, number> = { car: START.car.at, zombie: START.zombie.at, island: START.island.at, gun: START.gun.at }; muted = false; /** false: the player is in the menu, or the tab is hidden */ on = false;
  private voices = new Set<Voice>(); private loops = new Map<string, Voice>(); private engines = new Map<string, EnginePlayer>(); private buses?: Record<Bus, GainNode>; private shuffle = new Shuffle();
  private ear: Ear = { p: [0, 0, 0], right: [1, 0], ahead: [0, 1] }; private hush = 0; /** the start and the end of the limiter, for tests */ master?: GainNode; out?: AudioNode; made = false; onMade = () => {};
  constructor(private bank = new Map<string, AudioBuffer[]>(), private files = new Map<Group, Clip[]>()) {}
  /** A second mixer with the same sounds, for tests. */
  copy() { return new Sound(this.bank, this.files); }
  get playing() { return this.voices.size + this.engines.size; }

  /** Loads and makes all sounds in the background. Nothing can be heard yet. */
  make() {
    const files = load((g, clips) => { if (clips[0].hz) this.files.set(g, clips); else for (const { name, at, long, buffer } of clips) this.add(name, this.bank.get(name)?.length ?? 0, buffer.getChannelData(0).slice(Math.round(at * RATE), Math.round((at + long) * RATE))); });
    try {
      const url = URL.createObjectURL(new Blob([MAKER], { type: "text/javascript" })), w = new Worker(url);
      w.onmessage = ({ data }) => { if (data) return this.add(data.name, data.version, data.w); w.terminate(); URL.revokeObjectURL(url); files.then(() => { this.made = true; this.onMade(); }); };
      w.onerror = (e) => console.error("Making the sounds failed:", e.message);
    } catch (e) { console.error(e); } // the game goes on without sound
  }
  add(name: string, version: number, w: Float32Array<ArrayBuffer>) { const b = new AudioBuffer({ length: w.length, sampleRate: RATE, numberOfChannels: 1 }); b.copyToChannel(w, 0); let l = this.bank.get(name); if (!l) this.bank.set(name, l = []); l[version] = b; }
  versions(name: SoundName) { return this.bank.get(name)?.length ?? 0; }

  /** Only after a click: browsers do not allow sound before that. */
  start(own?: BaseAudioContext) {
    if (!this.ctx) try { this.wire(own ?? this.fresh()); } catch (e) { console.error(e); return; }
    this.on = true; clearTimeout(this.hush); this.resume(); this.level();
  }
  private fresh() { try { return new AudioContext({ sampleRate: RATE, latencyHint: "interactive" }); } catch { return new AudioContext(); } } // the sounds are made for RATE, so nothing has to be converted
  /** Browsers may pause the sound by themselves, for example when headphones are taken off. The next key press wakes it. */
  wake() { if (this.on) this.resume(); }
  private resume() { const c = this.ctx; if (c instanceof AudioContext && c.state !== "running") c.resume().catch(() => {}); }
  private wire(ctx: BaseAudioContext) {
    this.ctx = ctx; const gain = (v: number) => { const g = ctx.createGain(); g.gain.value = v; return g; };
    this.master = gain(0); const bus = (b: Bus) => gain(share(b, this.volume[b])); this.buses = { car: bus("car"), zombie: bus("zombie"), island: bus("island"), gun: bus("gun") };
    // Zombies are softened: sharp highs are what disturbs most.
    const soft = ctx.createBiquadFilter(); soft.type = "highshelf"; soft.frequency.value = 2300; soft.gain.value = -6;
    this.buses.zombie.connect(soft).connect(this.master); this.buses.island.connect(this.master); this.buses.car.connect(this.master); this.buses.gun.connect(this.master);
    // Loud moments are pressed together, and what still gets through is rounded off, so nothing ever reaches the limit of 1.
    const press = ctx.createDynamicsCompressor(); press.threshold.value = -8; press.knee.value = 6; press.ratio.value = 12; press.attack.value = 0.002; press.release.value = 0.16; // it also makes everything 3 dB louder by itself
    const back = gain(1 / 4), round = ctx.createWaveShaper(); round.curve = Float32Array.from({ length: 4097 }, (_, i) => { const x = ((i / 2048) - 1) * 4, a = Math.abs(x); return Math.sign(x) * (a < 0.7 ? a : 0.7 + 0.27 * Math.tanh((a - 0.7) / 0.27)); });
    this.master.connect(press).connect(back).connect(round).connect(ctx.destination); this.out = round;
  }
  setVolume(b: Bus, v: number) { this.volume[b] = v; if (this.buses && this.ctx) this.buses[b].gain.setTargetAtTime(share(b, v), this.ctx.currentTime, 0.03); }
  mute(m: boolean) { this.muted = m; this.level(); }
  /** Fades everything out, and stops working after that: for a hidden tab and the menu. */
  pause() { this.on = false; this.level(); clearTimeout(this.hush); this.hush = window.setTimeout(() => { if (this.ctx instanceof AudioContext) this.ctx.suspend().catch(() => {}); }, 700); }
  private level() { if (this.master && this.ctx) this.master.gain.setTargetAtTime(this.on && !this.muted ? 1 : 0, this.ctx.currentTime, this.on ? 0.05 : 0.12); }

  /** Plays a sound once. Gives back whether it is played. */
  play(name: SoundName, o: Play): boolean { return this.on && !!this.ctx && !this.muted && !(this.ctx instanceof AudioContext && this.ctx.state !== "running") && !!this.begin(name, o); }
  /** A sound that goes on for as long as this is called for every picture. key: which one it is, such as "engine of car 3". */
  hold(key: string, name: SoundName, o: Play) {
    if (!this.on || !this.ctx) return; let v = this.loops.get(key);
    if (!v) { v = this.begin(name, o, key); if (!v) return; } else Object.assign(v, o); v.fresh = true;
  }
  /** An engine from the files, for as long as this is called for every picture. loud: in decibels, 0 = as in the file. at: for friends' cars. */
  engine(key: string, group: Group, o: { fire: number; gas: number; loud: number; cut: number; at?: Vec3; near?: number; far?: number }) {
    const clips = this.files.get(group); if (!this.on || !this.ctx || !clips) return; const w = o.at && arrive(this.ear, o.at, o.near ?? 8, o.far ?? 150), e = this.engines.get(key), t: Turn = { fire: o.fire, gas: o.gas, loud: 10 ** (o.loud / 20) * (w?.loud ?? 1), cut: Math.min(o.cut, w?.cut ?? 16000), side: w?.side ?? 0 };
    if (e) e.set(t); else if (t.loud > 0) this.engines.set(key, new EnginePlayer(this.ctx, clips, this.buses!.car, t));
  }
  /** Once for every picture, after everything else: where the player listens now. */
  frame(ear: Ear) {
    this.ear = ear; if (!this.ctx) return; const t = this.ctx.currentTime; for (const [k, e] of this.engines) { if (!e.fresh) { e.stop(); this.engines.delete(k); } e.fresh = false; }
    for (const v of this.voices) {
      if (v.key && !v.fresh) { this.stop(v, 0.06); continue; }
      v.fresh = false; if (t >= v.end) { this.voices.delete(v); continue; } if (v.key || v.at) this.set(v, 0.03);
    }
  }
  private begin(name: SoundName, o: Play, key?: string): Voice | undefined {
    const ctx = this.ctx!, list = this.bank.get(name); if (!list?.length) return; // not made yet
    const buffer = list[o.version ?? this.shuffle.pick(name, list.length)]; if (!buffer) return;
    const where = o.at && arrive(this.ear, o.at, o.near ?? 8, o.far ?? 150), heard = power(o.loud) * (where?.loud ?? 1); if (heard * share(o.bus, 1) < FAINT) return; // not to be heard, even with the slider all the way up
    for (const v of this.voices) if (ctx.currentTime >= v.end) this.voices.delete(v);
    const all = [...this.voices], same = all.filter((v) => v.bus === o.bus), rivals = all.length >= MOST ? all : same.length >= (o.bus === "zombie" ? CROWD : o.bus === "gun" ? SHOTS : MOST) ? same : undefined;
    const worth = (v: Voice) => v.heard * (v.keep || v.key ? 8 : 1) * (v.bus === "gun" ? 0.5 ** ((ctx.currentTime - v.from) / 0.12) : 1); // a shot fades fast, so an old one makes room for a new one
    if (rivals) { // too many: the quietest has to go
      let least: Voice | undefined, rank = heard * (o.keep || key ? 8 : 1); for (const v of rivals) { const r = worth(v); if (r < rank) { rank = r; least = v; } }
      if (!least) return; this.stop(least, 0.01);
    }
    const src = ctx.createBufferSource(), gain = ctx.createGain(), t = ctx.currentTime + (o.wait ?? 0), rate = (o.rate ?? 1) * (1 + (Math.random() * 2 - 1) * (o.vary ?? (key ? 0 : 0.05)));
    src.buffer = buffer; src.loop = !!key; src.playbackRate.value = rate; gain.gain.value = key ? 0 : heard; let end: AudioNode = src;
    const v: Voice = { ...o, src, gain, heard, key, from: t, end: key ? Infinity : t + buffer.duration / rate + 0.05, now: { gain: key ? 0 : heard, rate, side: where?.side ?? 0, cut: Math.min(o.cut ?? 16000, where?.cut ?? 16000) } };
    if (o.at || o.cut) { v.tone = ctx.createBiquadFilter(); v.tone.type = "lowpass"; v.tone.Q.value = 0; v.tone.frequency.value = v.now.cut; end = end.connect(v.tone); }
    end = end.connect(gain); if (o.at) { v.pan = ctx.createStereoPanner(); v.pan.pan.value = v.now.side; end = end.connect(v.pan); } end.connect(this.buses![o.bus]);
    src.start(t, key ? Math.random() * buffer.duration : 0); this.voices.add(v); if (key) { this.loops.set(key, v); this.set(v, 0.05); } return v;
  }
  private stop(v: Voice, soft: number) { const t = this.ctx!.currentTime; v.gain.gain.cancelScheduledValues(t); v.gain.gain.setTargetAtTime(0, t, soft); try { v.src.stop(t + soft * 6); } catch { /* it has not begun */ } this.voices.delete(v); if (v.key && this.loops.get(v.key) === v) this.loops.delete(v.key); }
  /** Moves loudness, pitch and side to where they should be now, softly. */
  private set(v: Voice, soft: number) {
    const t = this.ctx!.currentTime, w = v.at && arrive(this.ear, v.at, v.near ?? 8, v.far ?? 150), n = v.now, to = (p: AudioParam | undefined, k: keyof typeof n, x: number, least: number) => { if (p && Math.abs(x - n[k]) > least) { n[k] = x; p.setTargetAtTime(x, t, soft); } };
    v.heard = power(v.loud) * (w?.loud ?? 1); to(v.gain.gain, "gain", v.heard, v.heard * 0.02 + 0.0002); if (v.key) to(v.src.playbackRate, "rate", v.rate ?? 1, 0.002);
    to(v.pan?.pan, "side", w?.side ?? 0, 0.01); const cut = Math.min(v.cut ?? 16000, w?.cut ?? 16000); to(v.tone?.frequency, "cut", cut, cut * 0.03);
  }
}
