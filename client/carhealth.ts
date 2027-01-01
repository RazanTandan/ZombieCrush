// The health of my car on the screen: the bar below the bullets, red edges when something hurts it, and the time until the new car after a wreck.
// Only in modes in which cars have health. The server decides about all of it (server/damage.ts).
import { clamp } from "../shared/math";
import { modeInfo } from "../modes/list";
import type { Camera } from "./camera";
import type { Net } from "./net";
import { $ } from "./page";

/** Below this much the bar turns red. */
export const LOW = 0.3;
const PAIN = 32, CALM = 2.4, HEAVY = 0.05; // how red one lost car would make the edges, how fast they fade, and how much health a punch takes at least

export class CarHealth {
  /** The server time when I get a new car, or 0. */
  back = 0;
  private was: number | null = null; private pain = 0; private safeUntil = 0; private last: Record<string, unknown> = {};
  constructor(private net: Net, private camera: Pick<Camera, "jolt">) {}

  /** I have a new car. Nothing can hurt it for a moment. */
  born(now: number) { this.back = 0; this.safeUntil = now + (modeInfo(this.net.round.mode).car?.back.safe ?? 0) * 1000; }
  clear() { this.back = this.pain = this.safeUntil = 0; this.was = null; }

  /** Only when something is different: otherwise the browser has to lay out the page again for every picture. */
  private put<T>(what: string, value: T, write: (v: T) => void) { if (this.last[what] !== value) { this.last[what] = value; write(value); } }
  draw(now: number, dt: number) {
    const { left } = this.net, lost = left === null || this.was === null ? 0 : this.was - left; this.was = left;
    if (left !== null && this.last.on === false) this.pain = 0.05; // hardly to be seen, once at the beginning: showing the red edges for the first time stops the picture for a moment, and that would be in the first fight
    if (lost > 0 && left) { this.pain = Math.min(1, this.pain + lost * PAIN); if (lost > HEAVY) this.camera.jolt(0.75); } this.pain *= Math.exp(-CALM * dt);
    this.put("on", left !== null, (v) => { $("carbar").hidden = !v; }); this.put("left", Math.round((left ?? 1) * 100), (v) => { $("left").style.width = `${v}%`; });
    this.put("low", left !== null && left < LOW, (v) => $("carbar").classList.toggle("low", v)); this.put("safe", !!left && now < this.safeUntil, (v) => $("carbar").classList.toggle("safe", v));
    this.put("sting", Math.round(clamp(this.pain, 0, 1) * 25) / 25, (v) => ($("sting").style.opacity = String(v)));
    const wait = left === 0 ? Math.max(1, Math.ceil((this.back - this.net.now()) / 1000)) : 0; this.put("wait", wait, (v) => { $("wreck").hidden = !v; $("backin").textContent = String(v); });
  }
}
