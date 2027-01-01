// Burnt wrecks: where cars were destroyed. A wreck stays for 20 seconds, also when its player has long had a new car. It is only a picture: everybody drives through it.
// Every browser keeps its own list. It comes from the health of the cars, so nothing is sent for it.
import type { Quat, Vec3 } from "../shared/math";

export const STAYS = 20, SINK = 1.3; // seconds until it is gone, the last of them sinking into the ground
/** held: its player is still in it and waits for a new car. freed: when that ended. seen: when it was last held. Times in ms. */
export interface Wreck { id: number; type: string; p: Vec3; q: Quat; steer: number; roll: number; at: number; held: boolean; freed: number; seen: number }
type Body = Pick<Wreck, "id" | "type" | "p" | "q" | "steer" | "roll">;

export class Wrecks {
  list: Wreck[] = [];
  /** A car without health. True if it is a wreck. False if it has already been put somewhere else: then it is the new car, and only the news about its health isn't here yet. fresh is called when it has just been destroyed. */
  hold({ id, type, p, q, steer, roll }: Body, now: number, fresh: () => void): boolean {
    const old = this.list.findLast((w) => w.id === id && (w.held || now - w.freed < 2000));
    if (old && (!old.held || Math.hypot(p[0] - old.p[0], p[2] - old.p[2]) > 6)) { if (old.held) { old.held = false; old.freed = now; } return false; }
    const w = old ?? { id, type, at: now, held: true, freed: 0 } as Wreck; Object.assign(w, { p: [...p], q, steer, roll, seen: now }); if (!old) { this.list.push(w); fresh(); } return true;
  }
  /** This player has a new car. */
  leave(id: number, now: number) { for (const w of this.list) if (w.id === id && w.held) { w.held = false; w.freed = now; } }
  /** The round is over, and everybody has their own car back. */
  drop(id: number) { if (this.list.length) this.list = this.list.filter((w) => w.id !== id); }
  /** How old each wreck is in seconds, and how far it has sunk in metres. Old ones go. */
  *all(now: number): Generator<{ w: Wreck; age: number; sunk: number }> {
    this.list = this.list.filter((w) => now - w.at < STAYS * 1000 || now - w.seen < 200);
    for (const w of this.list) { const age = (now - w.at) / 1000, t = Math.max(0, age - STAYS + SINK) / SINK; yield { w, age, sunk: now - w.seen < 200 ? 0 : 1.9 * t * t }; }
  }
}
