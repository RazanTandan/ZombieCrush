// Small health bars above zombies. Only in modes with health, and only above the tough ones and the one that the player aims at, so that the screen stays clean.
import type { Vec3 } from "../shared/math";
import type { World } from "../shared/world";
import { DOWN, mood } from "../shared/zombies";
import type { Seen } from "./crowd";
import type { Renderer } from "./graphics/gl";
import { $ } from "./page";

const FAR = 100; // metres: how far away you can still see a bar

export class HealthBars {
  private bars = new Map<number, HTMLElement>();
  constructor(private R: Renderer, private world: World) {}

  /** Shows a bar above each of these zombies, and takes away all others. Not through a hill: that would tell where they hide. */
  draw(zombies: Seen[], eye: Vec3) {
    const here = new Set<number>();
    for (const { id, kind, st, x, z, health } of zombies) {
      const top: Vec3 = [x, this.world.ground(x, z).h + (st === DOWN ? 0.7 : 1.95) * kind.scale + 0.35, z], d = Math.hypot(x - eye[0], z - eye[2]), at = d < FAR && this.world.open(eye, top) ? this.R.project(top) : null;
      if (!at) continue; here.add(id);
      let el = this.bars.get(id); if (!el) { el = document.createElement("div"); el.className = "bar"; el.append(document.createElement("i")); $("tags").append(el); this.bars.set(id, el); }
      el.classList.toggle("angry", mood(kind, health) === "angry"); (el.firstChild as HTMLElement).style.width = `${(health * 100).toFixed(1)}%`;
      el.style.width = `${Math.max(34, Math.min(110, 1700 / d)).toFixed(0)}px`; el.style.transform = `translate(-50%,-100%) translate(${at[0].toFixed(1)}px,${at[1].toFixed(1)}px)`;
    }
    for (const [id, el] of this.bars) if (!here.has(id)) { el.remove(); this.bars.delete(id); }
  }
}
