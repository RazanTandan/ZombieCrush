// What the gun shows on the screen: the crosshair that opens with the spread, a mark for a hit, the bullets, and a ring while it reloads.
import type { MyGun } from "./gun";
import type { Mouse } from "./mouse";
import { $ } from "./page";

const ROUND = 2 * Math.PI * 21; // the length of the ring, see index.html

export class GunHud {
  private last: Record<string, unknown> = {};
  constructor(private gun: MyGun, private mouse: Mouse) {}
  /** Changes something on the page only when it is different from before: otherwise the browser has to lay out the page again for every picture. */
  private put<T>(what: string, value: T, write: (v: T) => void) { if (this.last[what] !== value) { this.last[what] = value; write(value); } }
  /** fov: how much of the world the screen shows from top to bottom. t: the time of the gun. */
  draw(now: number, t: number, fov: number) {
    const { gun } = this, on = gun.armed && !gun.dead; this.put("on", on, (v) => { $("gun").hidden = !v; }); if (!on) return;
    const busy = gun.reloading(t), gap = Math.max(4, (Math.tan(gun.off * Math.PI / 180) / Math.tan(fov / 2)) * innerHeight / 2);
    this.put("gap", Math.round(gap * 2) / 2, (v) => $("cross").style.setProperty("--gap", `${v}px`)); this.put("blocked", gun.blocked, (v) => $("cross").classList.toggle("blocked", v)); this.put("off", busy >= 0 || !gun.loaded, (v) => $("cross").classList.toggle("off", v));
    const kill = now - gun.killAt < 260; this.put("mark", kill || now - gun.hitAt <= 130, (v) => { $("mark").hidden = !v; }); this.put("kill", kill, (v) => $("mark").classList.toggle("kill", v));
    this.put("ring", busy >= 0, (v) => $("ring").toggleAttribute("hidden", !v)); this.put("done", Math.round(Math.max(0, busy) * 200), (v) => { $("done").style.strokeDashoffset = String(ROUND * (1 - v / 200)); });
    this.put("loaded", gun.loaded, (v) => { $("loaded").textContent = String(v); }); this.put("spare", gun.spare, (v) => { $("spare").textContent = String(v); }); this.put("low", gun.loaded <= (gun.weapon?.magazine ?? 0) / 5 && busy < 0, (v) => $("ammo").classList.toggle("low", v));
    this.put("empty", !gun.loaded && !gun.spare, (v) => { $("empty").hidden = !v; }); this.put("lock", !this.mouse.locked, (v) => { $("lock").hidden = !v; });
  }
}
