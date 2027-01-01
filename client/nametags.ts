// The names above friends' cars.
import type { Vec3 } from "../shared/math";
import { COLORS, type Player } from "../shared/protocol";
import type { Renderer } from "./graphics/gl";
import { LOW } from "./carhealth";
import { $ } from "./page";

export class NameTags {
  /** Players with the most kills: they get a crown. */
  leaders = new Set<number>();
  private tags = new Map<number, HTMLElement>();

  constructor(private R: Renderer) {}

  /** Puts the tag of one player above the car at p. left: how much health the car has, 0 to 1, in modes in which cars have it: then there is a thin bar under the name. */
  draw({ id, name, color }: Player, p: Vec3, left: number | null = null) {
    let el = this.tags.get(id);
    if (!el) { el = document.createElement("div"); el.className = "tag"; el.textContent = name; el.style.setProperty("--c", COLORS[color]); $("tags").append(el); this.tags.set(id, el); }
    el.classList.toggle("lead", this.leaders.has(id)); this.bar(el, left);
    const s = this.R.project([p[0], p[1] + 2, p[2]]);
    el.style.display = s && s[2] < 220 ? "" : "none";
    if (s) el.style.transform = `translate(-50%,-100%) translate(${s[0].toFixed(1)}px,${s[1].toFixed(1)}px)`;
  }

  private bar(el: HTMLElement, left: number | null) {
    const bar = el.querySelector("i"); if (left === null) return bar?.remove();
    const width = `${Math.round(left * 100)}%`, i = bar ?? el.appendChild(document.createElement("i")); if (i.style.width === width) return;
    i.style.width = width; i.classList.toggle("low", left < LOW);
  }

  /** Takes away the tags of everyone who has left. */
  keep(players: Player[]) {
    for (const [id, el] of this.tags) if (!players.some((p) => p.id === id)) { el.remove(); this.tags.delete(id); }
  }
}
