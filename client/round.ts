// Everything about the round on screen: start panel, timer, scores and the winner screen.
import { modeInfo, MODES } from "../modes/list";
import { COLORS, LENGTHS, type Round } from "../shared/protocol";
import type { Net } from "./net";
import { $ } from "./page";

const el = (tag: string, cls = "", text = "") => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
const many = (n: number, what: string) => `${n} ${what}${n === 1 ? "" : "s"}`;

export class RoundUi {
  private shownFrenzy = false; private lastCount = 0; private noteTimer = 0;
  constructor(private net: Net) {
    const button = (box: string, text: string, picked: Partial<Round>) => {
      const b = el("button", "btn", text) as HTMLButtonElement; b.type = "button";
      b.onclick = () => { const { mode, mins } = net.round = { ...net.round, ...picked }; net.send({ t: "choose", mode, mins }); this.panel(); b.blur(); }; // shown at once here, and a moment later to everyone
      $(box).append(b);
    };
    for (const m of MODES) button("modes", m.name, { mode: m.id });
    for (const m of LENGTHS) button("lengths", `${m} minutes`, { mins: m });
    $("go").onclick = () => { const { mode, mins } = net.round; net.send({ t: "start", mode, mins }); $("go").blur(); };
  }

  /** What the host has chosen, such as "Normal, 5 minutes". */
  private plan() { const { mode, mins } = this.net.round; return `${modeInfo(mode).name}, ${mins} minutes`; }

  /** Players with the most kills. Nobody leads at zero. */
  leaders() { const top = Math.max(0, ...this.net.players.map((p) => p.kills)); return new Set(top ? this.net.players.filter((p) => p.kills === top).map((p) => p.id) : []); }

  players() {
    const { net } = this, lead = this.leaders(), showKills = net.round.phase === "play" || net.round.phase === "over";
    $("roomcode").textContent = net.code; $("mode").textContent = this.plan(); $("keys").textContent = modeInfo(net.round.mode).keys; $("tip").textContent = modeInfo(net.round.mode).tip;
    const all = showKills && !!modeInfo(net.round.mode).car, head = el("li", "head"); head.append(el("span"), el("small", "", "Kills"), el("small", "", "Assists"), el("small", "", "Deaths")); $("players").classList.toggle("all", all); // where cars can be destroyed: one column for each number
    $("players").replaceChildren(...(all ? [head] : []), ...[...net.players].sort((a, b) => b.kills - a.kills).map((p) => {
      const li = el("li"), dot = el("i"); dot.style.background = COLORS[p.color];
      const name = el("span", "", p.name + (p.id === net.id ? " (you)" : ""));
      if (all) { if (lead.has(p.id)) name.append(el("span", "crown", "♛")); name.prepend(dot); li.append(name, el("b", "", String(p.kills)), el("small", "", String(p.assists)), el("small", "", String(p.deaths))); return li; }
      li.append(dot, name);
      if (showKills) li.append(el("b", "", String(p.kills)));
      if (lead.has(p.id)) li.append(el("span", "crown", "♛"));
      return li;
    }));
    const me = net.players.find((p) => p.id === net.id), { words, assists } = modeInfo(net.round.mode); $("mykills").textContent = String(me?.kills ?? 0); $("scoreword").textContent = words.score;
    $("myassists").hidden = !assists; $("myassists").textContent = many(me?.assists ?? 0, "assist");
    this.panel();
  }

  /** The start panel and the winner screen. */
  panel() {
    const { net } = this, r = net.round, host = r.host === net.id, over = r.phase === "over", res = r.results ?? [];
    $("panel").hidden = !(r.phase === "lobby" || over); $("panel").classList.toggle("over", over);
    $("clock").hidden = r.phase !== "play"; $("score").hidden = r.phase !== "play";
    if ($("panel").hidden) return;
    const { words, assists, car } = modeInfo(r.mode), best = res[0]?.kills ?? 0, won = res.filter((p) => p.kills === best);
    const names = won.map((p) => (p.id === net.id ? "you" : p.name)).join(won.length > 2 ? ", " : " and ");
    $("ptitle").textContent = !over ? "Warm up" : !best ? "Nobody wins" : won.length > 1 ? "It's a tie" : won[0].id === net.id ? "You win" : `${won[0].name} wins`;
    $("ptext").textContent = !over ? "Drive around while your friends join. The zombies come when the round starts."
      : !best ? words.none : won.length > 1 ? `Shared by ${names}, with ${best} kills each.` : `${many(best, "kill")}${assists && won[0].assists ? ` and ${many(won[0].assists, "assist")}` : ""}.`;
    $("ranking").hidden = !over;
    $("ranking").replaceChildren(...res.map((p) => {
      const li = el("li"), dot = el("i"); dot.style.background = COLORS[p.color];
      li.append(el("em", "", String(1 + res.filter((q) => q.kills > p.kills).length)), dot, el("span", "", p.name + (p.id === net.id ? " (you)" : "")), ...(assists ? [el("small", "", many(p.assists, "assist") + (car ? `, ${many(p.deaths, "death")}` : ""))] : []), el("b", "", String(p.kills)));
      return li;
    }));
    [...$("modes").children].forEach((b, i) => b.setAttribute("aria-pressed", String(MODES[i].id === modeInfo(r.mode).id)));
    [...$("lengths").children].forEach((b, i) => b.setAttribute("aria-pressed", String(LENGTHS[i] === r.mins)));
    $("modetext").textContent = `${host ? "" : `${this.plan()}. `}${modeInfo(r.mode).text}`; // the host sees the choice on the buttons
    $("modes").hidden = $("hostrow").hidden = !host; $("go").textContent = over ? "Rematch" : "Start round";
    $("wait").hidden = host;
    $("wait").textContent = `Waiting for ${net.players.find((p) => p.id === r.host)?.name ?? "the host"} to start${over ? " a rematch" : ""}.`;
  }

  note(text: string, ms = 2600) {
    $("note").textContent = text; $("note").hidden = false;
    clearTimeout(this.noteTimer); this.noteTimer = window.setTimeout(() => { $("note").hidden = true; }, ms);
  }
  /** small: for something that is worth less than a kill. */
  pop(text: string, small = false) {
    const p = el("span", small ? "small" : "", text); p.style.top = `${$("pops").childElementCount * 46}px`; $("pops").append(p); setTimeout(() => p.remove(), 900);
  }
  changed() {
    this.shownFrenzy = false; this.lastCount = 0;
    $("count").hidden = this.net.round.phase !== "countdown";
    if (this.net.round.phase === "play") { this.pulse(modeInfo(this.net.round.mode).words.go); setTimeout(() => { $("count").hidden = true; }, 900); }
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
