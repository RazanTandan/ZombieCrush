// Everything about the round on screen: start panel, timer, scores and the winner screen.
import { COLORS, LENGTHS } from "../shared/protocol";
import type { Net } from "./net";

const $ = (id: string) => document.getElementById(id)!;
const el = (tag: string, cls = "", text = "") => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };

export class RoundUi {
  private mins = LENGTHS[0]; private shownFrenzy = false; private lastCount = 0; private noteTimer = 0;
  constructor(private net: Net) {
    for (const m of LENGTHS) {
      const b = el("button", "btn", `${m} minutes`) as HTMLButtonElement; b.type = "button";
      b.onclick = () => { this.mins = m; this.paintLengths(); b.blur(); };
      $("lengths").append(b);
    }
    $("go").onclick = () => { net.send({ t: "start", mins: this.mins }); $("go").blur(); };
    this.paintLengths();
  }
  private paintLengths() { [...$("lengths").children].forEach((b, i) => b.setAttribute("aria-pressed", String(LENGTHS[i] === this.mins))); }

  /** Players with the most kills. Nobody leads at zero. */
  leaders() { const top = Math.max(0, ...this.net.players.map((p) => p.kills)); return new Set(top ? this.net.players.filter((p) => p.kills === top).map((p) => p.id) : []); }

  players() {
    const { net } = this, lead = this.leaders(), showKills = net.round.phase === "play" || net.round.phase === "over";
    $("roomcode").textContent = net.code;
    $("players").replaceChildren(...[...net.players].sort((a, b) => b.kills - a.kills).map((p) => {
      const li = el("li"), dot = el("i"); dot.style.background = COLORS[p.color];
      li.append(dot, el("span", "", p.name + (p.id === net.id ? " (you)" : "")));
      if (showKills) li.append(el("b", "", String(p.kills)));
      if (lead.has(p.id)) li.append(el("span", "crown", "♛"));
      return li;
    }));
    $("mykills").textContent = String(net.players.find((p) => p.id === net.id)?.kills ?? 0);
    this.panel();
  }

  /** The start panel and the winner screen. */
  panel() {
    const { net } = this, r = net.round, host = r.host === net.id, over = r.phase === "over", res = r.results ?? [];
    $("panel").hidden = !(r.phase === "lobby" || over); $("panel").classList.toggle("over", over);
    $("clock").hidden = r.phase !== "play"; $("score").hidden = r.phase !== "play";
    if ($("panel").hidden) return;
    const best = res[0]?.kills ?? 0, won = res.filter((p) => p.kills === best);
    const names = won.map((p) => (p.id === net.id ? "you" : p.name)).join(won.length > 2 ? ", " : " and ");
    $("ptitle").textContent = !over ? "Warm up" : !best ? "Nobody wins" : won.length > 1 ? "It's a tie" : won[0].id === net.id ? "You win" : `${won[0].name} wins`;
    $("ptext").textContent = !over ? "Drive around while your friends join. The zombies come when the round starts."
      : !best ? "Not a single zombie was crushed." : won.length > 1 ? `Shared by ${names}, with ${best} kills each.` : `${best} kill${best === 1 ? "" : "s"}.`;
    $("ranking").hidden = !over;
    $("ranking").replaceChildren(...res.map((p) => {
      const li = el("li"), dot = el("i"); dot.style.background = COLORS[p.color];
      li.append(el("em", "", String(1 + res.filter((q) => q.kills > p.kills).length)), dot, el("span", "", p.name + (p.id === net.id ? " (you)" : "")), el("b", "", String(p.kills)));
      return li;
    }));
    $("hostrow").hidden = !host; $("go").textContent = over ? "Rematch" : "Start round";
    $("wait").hidden = host;
    $("wait").textContent = `Waiting for ${net.players.find((p) => p.id === r.host)?.name ?? "the host"} to start${over ? " a rematch" : ""}.`;
  }

  note(text: string, ms = 2600) {
    $("note").textContent = text; $("note").hidden = false;
    clearTimeout(this.noteTimer); this.noteTimer = window.setTimeout(() => { $("note").hidden = true; }, ms);
  }
  pop(text: string) {
    const p = el("span", "", text); p.style.top = `${$("pops").childElementCount * 46}px`; $("pops").append(p); setTimeout(() => p.remove(), 900);
  }
  changed() {
    this.shownFrenzy = false; this.lastCount = 0;
    $("count").hidden = this.net.round.phase !== "countdown";
    if (this.net.round.phase === "play") { this.pulse("CRUSH THEM!"); setTimeout(() => { $("count").hidden = true; }, 900); }
    this.players();
  }
  private pulse(text: string) { const c = $("count"); c.textContent = text; c.hidden = false; c.style.animation = "none"; void c.offsetWidth; c.style.animation = ""; }

  /** Called several times a second. */
  tick(now: number) {
    const r = this.net.round, left = Math.max(0, r.until - now);
    if (r.phase === "countdown") {
      const n = Math.max(1, Math.min(3, Math.ceil(left / 1000)));
      if (n !== this.lastCount) { this.lastCount = n; this.pulse(String(n)); }
    } else if (r.phase === "play") {
      const s = Math.ceil(left / 1000), hot = left < r.frenzy;
      $("clock").textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
      $("clock").classList.toggle("hot", hot);
      if (hot && !this.shownFrenzy) { this.shownFrenzy = true; if (left > 5000) this.note(`Final ${r.frenzy >= 60000 ? "minute" : "seconds"}! More zombies, and they are faster.`, 4000); }
    }
  }
}
