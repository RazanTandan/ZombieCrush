// A friend's car on this screen: smooth playback of the positions that the server sends.
import { fastest } from "../shared/car";
import { add, clamp, lerp, mul, nlerp, type Quat, type Vec3 } from "../shared/math";
import { unpack, type GunView, type Wire } from "../shared/protocol";
import { CAR_DELAY } from "../shared/zombies";

const DELAY = CAR_DELAY; // show others a moment in the past, so there is always data to blend between
interface Snap { at: number; s: ReturnType<typeof unpack>; gun?: GunView; left: number | null }
/** Where a friend's gun aims, to the left or right and up, in radians. shots: how many it has fired so far. */
export interface Aim { yaw: number; pitch: number; shots: number; reloading: boolean }

export class Remote {
  snaps: Snap[] = []; roll = 0;
  /** health: 0 to 255, only in modes in which cars have it. */
  push(at: number, w: Wire, gun?: GunView, health?: number) {
    const last = this.snaps.at(-1);
    if (last && at <= last.at) return;
    this.snaps.push({ at, s: unpack(w), gun, left: health === undefined ? null : health / 255 });
    if (this.snaps.length > 20) this.snaps.shift();
  }
  /** left: how much health the car has, 0 for a wreck. Nothing in modes without it. */
  sample(now: number) {
    const s = this.pose(now);
    if (!s) return null;
    const t = now - DELAY, recent = this.snaps.filter((x) => x.at <= t && x.at > t - 220).map((x) => x.s.v);
    return { ...s, hitV: fastest([s.v, ...recent]) };
  }
  /** The gun at the same moment as the car. Nothing in modes without guns, and between rounds. */
  aim(now: number): Aim | null {
    const S = this.snaps, t = now - DELAY; let i = S.length - 1; while (i > 0 && S[i].at > t) i--;
    const a = S[i], b = S[i + 1]; if (!a?.gun) return null;
    const [yaw, pitch, shots, full] = a.gun, [yaw2, pitch2] = b?.gun ?? a.gun, k = b ? clamp((t - a.at) / (b.at - a.at), 0, 1) : 0, turn = (yaw2 - yaw) / 1000;
    return { yaw: yaw / 1000 + Math.atan2(Math.sin(turn), Math.cos(turn)) * k, pitch: lerp(pitch, pitch2, k) / 1000, shots, reloading: !!full };
  }
  private pose(now: number) {
    const S = this.snaps, t = now - DELAY;
    if (!S.length) return null;
    let i = S.length - 1;
    while (i > 0 && S[i - 1].at > t) i--;
    const b = S[i], a = S[i - 1];
    if (t >= b.at || !a) { // no newer data yet: keep going the same way for a moment
      const dt = Math.max(0, Math.min(0.25, (t - b.at) / 1000));
      return { ...b.s, left: b.left, p: add(b.s.p, mul(b.s.v, dt)) };
    }
    const k = (t - a.at) / (b.at - a.at), d = (b.at - a.at) / 1000;
    if (Math.hypot(b.s.p[0] - a.s.p[0], b.s.p[2] - a.s.p[2]) > 15) return { ...b.s, left: b.left }; // respawned: jump, don't slide
    const p = a.s.p.map((_, j) => { // curve through both points using the speeds
      const k2 = k * k, k3 = k2 * k;
      return (2 * k3 - 3 * k2 + 1) * a.s.p[j] + (k3 - 2 * k2 + k) * d * a.s.v[j] + (3 * k2 - 2 * k3) * b.s.p[j] + (k3 - k2) * d * b.s.v[j];
    }) as Vec3;
    return { p, q: nlerp(a.s.q, b.s.q, k) as Quat, v: a.s.v.map((x, j) => lerp(x, b.s.v[j], k)) as Vec3, steer: lerp(a.s.steer, b.s.steer, k), slide: a.s.slide, left: b.left };
  }
}
