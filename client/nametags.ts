// The names above friends' cars.
import type { Vec3 } from "../shared/math";
import { COLORS, type Player } from "../shared/protocol";
import type { Renderer } from "./graphics/gl";
import { $ } from "./page";

export class NameTags {
  /** Players with the most kills: they get a crown. */
  leaders = new Set<number>();
  private tags = new Map<number, HTMLElement>();

  constructor(private R: Renderer) {}

  /** Puts the tag of one player above the car at p. */
  draw({ id, name, color }: Player, p: Vec3) {
    let el = this.tags.get(id);
    if (!el) { el = document.createElement("div"); el.className = "tag"; el.textContent = name; el.style.setProperty("--c", COLORS[color]); $("tags").append(el); this.tags.set(id, el); }
    el.classList.toggle("lead", this.leaders.has(id));
    const s = this.R.project([p[0], p[1] + 2, p[2]]);
    el.style.display = s && s[2] < 220 ? "" : "none";
    if (s) el.style.transform = `translate(-50%,-100%) translate(${s[0].toFixed(1)}px,${s[1].toFixed(1)}px)`;
  }

  /** Takes away the tags of everyone who has left. */
  keep(players: Player[]) {
    for (const [id, el] of this.tags) if (!players.some((p) => p.id === id)) { el.remove(); this.tags.delete(id); }
  }
}
