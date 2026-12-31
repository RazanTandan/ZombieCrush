// Plays one engine: its loops for every engine speed, with gas and without, all run at the same time and beat together. Only how loud each one is changes, so nothing clicks.
import { clamp } from "../../shared/math";
import type { Clip } from "./files";

/** How loud every loop is at this engine speed. gas: 0 rolls along, 1 works hard. "idle" fits both. */
export function layers(clips: { name: string; hz?: number }[], fire: number, gas: number): number[] {
  const speeds = [...new Set(clips.map((c) => c.hz!))].sort((a, b) => a - b); let i = 0; while (i < speeds.length - 2 && fire > speeds[i + 1]) i++;
  const k = clamp(Math.log(fire / speeds[i]) / Math.log(speeds[i + 1] / speeds[i]), 0, 1) * 1.5708, g = clamp(gas, 0, 1) * 1.5708;
  return clips.map((c) => (c.hz === speeds[i] ? Math.cos(k) : c.hz === speeds[i + 1] ? Math.sin(k) : 0) * (c.name === "on" ? Math.sin(g) : c.name === "off" ? Math.cos(g) : 1));
}
/** loud: how much louder than the file (1 = as it is). cut: takes away everything above this pitch. side: -1 left to 1 right. */
export interface Turn { fire: number; gas: number; loud: number; cut: number; side: number }

export class EnginePlayer {
  private turn: ConstantSourceNode; private srcs: AudioBufferSourceNode[]; private gains: GainNode[]; private tone: BiquadFilterNode; private pan: StereoPannerNode; private all: GainNode; fresh = true;
  constructor(private ctx: BaseAudioContext, private clips: Clip[], to: AudioNode, first: Turn) {
    this.turn = ctx.createConstantSource(); this.turn.offset.value = first.fire; this.tone = ctx.createBiquadFilter(); this.tone.type = "lowpass"; this.tone.Q.value = 0; this.tone.frequency.value = first.cut; this.pan = ctx.createStereoPanner(); this.pan.pan.value = first.side; this.all = ctx.createGain(); this.all.gain.value = 0;
    this.tone.connect(this.all).connect(this.pan).connect(to); const now = ctx.currentTime + 0.01, at = layers(clips, first.fire, first.gas);
    this.gains = clips.map((_, i) => { const g = ctx.createGain(); g.gain.value = at[i]; g.connect(this.tone); return g; });
    this.srcs = clips.map((c, i) => {
      const s = ctx.createBufferSource(), speed = ctx.createGain(); s.buffer = c.buffer; s.loop = true; s.loopStart = c.at; s.loopEnd = c.at + c.long;
      // One number, the engine speed, drives all loops. So they can never drift apart.
      s.playbackRate.value = 0; speed.gain.value = 1 / c.hz!; this.turn.connect(speed).connect(s.playbackRate); s.connect(this.gains[i]); s.start(now, c.at); return s;
    });
    this.turn.start(now); this.set(first);
  }
  set(t: Turn) {
    this.fresh = true; const now = this.ctx.currentTime, to = (p: AudioParam, v: number, soft: number) => p.setTargetAtTime(v, now, soft); layers(this.clips, t.fire, t.gas).forEach((v, i) => to(this.gains[i].gain, v, 0.04));
    to(this.turn.offset, t.fire, 0.025); to(this.all.gain, t.loud, 0.05); to(this.tone.frequency, t.cut, 0.05); to(this.pan.pan, t.side, 0.05);
  }
  stop() { const t = this.ctx.currentTime; this.all.gain.setTargetAtTime(0, t, 0.06); for (const s of [this.turn, ...this.srcs]) s.stop(t + 0.4); }
}
