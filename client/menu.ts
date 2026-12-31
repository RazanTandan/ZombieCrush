// The menu: name, car, colour and the buttons for rooms. Graphics, effects and sound are behind the gear in the corner. What the player chooses here is remembered for the next visit.
// The buttons are made here. Where they stand and how they look is in index.html.
import { carInfo, CARS } from "../cars/list";
import { clamp } from "../shared/math";
import { COLOR_NAMES, COLORS } from "../shared/protocol";
import { LEVEL_NAMES, type Quality } from "./graphics/tune";
import type { Net } from "./net";
import { $, store } from "./page";
import type { RoundUi } from "./round";
import { BUSES, START, type Sound } from "./sound/mixer";

export class Menu {
  /** The player is in a room, and the menu is gone. */
  playing = false;
  /** The chosen colour: its place in COLORS. */
  color = clamp(Math.floor(Number(store.get("zc-color")) || 0), 0, COLORS.length - 1);
  /** The id of the chosen car. */
  car: string;
  /** Two effects that not everyone likes. Off at first for people who asked their computer for less movement. */
  wants = { blur: true, shake: true };
  private painted = false; private busy = false; // painted: the player has picked a colour. busy: waiting for the server

  constructor(private net: Net, private sound: Sound, private quality: Quality, private ui: RoundUi) {
    $<HTMLInputElement>("name").value = store.get("zc-name") ?? "";
    const kept = store.get("zc-car") ?? "", old: Record<string, string> = { 0: "buggy", 1: "sanku", 2: "dusti" }; this.car = carInfo(old[kept] ?? kept).id; // until the end of 2026 a number was kept
    this.cars(); this.settings(); this.graphics(); this.effects(); this.mixer();
    quality.onChange = () => this.paint(); quality.begin(); this.paint();
    this.rooms();
  }

  // ---------- the choices ----------
  private cars() {
    // One car at a time, with an arrow on each side: the car itself stands right next to it, and any number of cars fits.
    const name = document.createElement("span"); name.id = "carname"; name.setAttribute("aria-live", "polite");
    const arrow = (way: 1 | -1) => {
      const b = document.createElement("button");
      b.type = "button"; b.setAttribute("aria-label", way < 0 ? "Previous car" : "Next car");
      b.innerHTML = `<svg width="12" height="18" viewBox="0 0 12 18" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true"><path d="${way < 0 ? "M10 2 3 9l7 7" : "M2 2l7 7-7 7"}"/></svg>`;
      b.onclick = () => { const c = CARS[(CARS.findIndex((x) => x.id === this.car) + way + CARS.length) % CARS.length]; this.car = c.id; if (!this.painted) this.color = COLOR_NAMES.indexOf(c.color); this.paint(); };
      return b;
    };
    $("cars").append(arrow(-1), name, arrow(1));
    COLORS.forEach((c, i) => {
      const b = document.createElement("button");
      b.type = "button"; b.style.background = c; b.setAttribute("aria-label", COLOR_NAMES[i]);
      b.onclick = () => { this.color = i; this.painted = true; this.paint(); };
      $("colors").append(b);
    });
  }
  /** The gear opens and closes the settings. A click next to them or Escape closes them, too. */
  private settings() {
    const gear = $("gear"), box = $("settings"), show = (open: boolean) => { box.hidden = !open; gear.setAttribute("aria-expanded", String(open)); };
    gear.onclick = () => show(!!box.hidden);
    addEventListener("pointerdown", (e) => { if (!box.contains(e.target as Node) && !gear.contains(e.target as Node)) show(false); });
    addEventListener("keydown", (e) => { if (e.code === "Escape" && !box.hidden) { show(false); gear.focus(); } });
  }
  private graphics() {
    for (const l of LEVEL_NAMES) {
      const b = document.createElement("button");
      b.type = "button"; b.className = "btn"; b.textContent = l[0].toUpperCase() + l.slice(1);
      b.onclick = () => this.quality.choose(l);
      $("graphics").append(b);
    }
  }
  private effects() {
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches, { wants } = this; wants.blur = wants.shake = !still;
    for (const [key, name] of [["blur", "Motion blur"], ["shake", "Camera shake"]] as const) {
      const kept = store.get("zc-" + key), b = document.createElement("button"); if (kept) wants[key] = kept === "on";
      b.type = "button"; b.className = "btn"; b.textContent = name; b.dataset.key = key;
      b.onclick = () => { wants[key] = !wants[key]; store.set("zc-" + key, wants[key] ? "on" : "off"); this.paint(); };
      $("effects").append(b);
    }
  }
  /** Shows what is chosen. */
  private paint() {
    for (const b of $("effects").children as Iterable<HTMLButtonElement>) { const key = b.dataset.key as "blur" | "shake"; b.setAttribute("aria-pressed", String(this.wants[key])); b.title = key === "blur" ? "Only on Medium and High" : ""; }
    $("gfxlab").textContent = this.quality.auto ? "Graphics (auto)" : "Graphics";
    [...$("graphics").children].forEach((b, i) => b.setAttribute("aria-pressed", String(LEVEL_NAMES[i] === this.quality.level)));
    $("carname").textContent = carInfo(this.car).name;
    [...$("colors").children].forEach((b, i) => b.setAttribute("aria-pressed", String(i === this.color)));
  }

  // ---------- sound: a slider for each group and a mute button. They move from the menu to the game and back ----------
  private gunSlider!: HTMLElement;
  /** In a room, the Gun slider only shows in modes with guns. */
  guns(on: boolean) { this.gunSlider.hidden = !on; }
  // Only what the player has changed is kept, so a new start value reaches everybody else.
  // Kept as: car, zombie, nothing, on or off, gun. The nothing was a slider for the island, and people still have it in their browser.
  private mixer() {
    const { sound } = this, kept = (store.get("zc-volume") ?? "").split("|"); sound.muted = kept[3] === "off";
    BUSES.forEach((bus, i) => {
      const l = document.createElement("label"), s = document.createElement("input"), v = Number(kept[[0, 1, 4][i]] || NaN); if (v >= 0 && v <= 1) sound.volume[bus] = v;
      s.type = "range"; s.min = "0"; s.max = "100"; s.value = String(Math.round(sound.volume[bus] * 100)); s.oninput = () => { sound.setVolume(bus, Number(s.value) / 100); this.keepSound(); }; s.onchange = () => { if (this.playing) s.blur(); }; if (bus === "gun") this.gunSlider = l;
      l.append(["Car", "Zombie", "Gun"][i], s); $("mix").append(l);
    });
    $("mute").onclick = () => this.mute(); $("mixer").onclick = () => { this.showMixer(!!$("mixbox").hidden); $("mixer").blur(); }; this.showSound();
    document.addEventListener("visibilitychange", () => { if (document.hidden) sound.pause(); else if (this.playing) sound.start(); });
  }
  private keepSound() { const { sound } = this; const [car, zombie, gun] = BUSES.map((b) => (sound.volume[b] === START[b].at ? "" : sound.volume[b].toFixed(2))); store.set("zc-volume", [car, zombie, "", sound.muted ? "off" : "on", gun].join("|")); this.showSound(); }
  private showSound() { const { muted } = this.sound; $("mute").textContent = muted ? "Sound off" : "Sound on"; $("mute").setAttribute("aria-pressed", String(muted)); $("mixer").textContent = muted ? "Sound: off" : "Sound"; }
  private showMixer(open: boolean) { $("mixbox").hidden = !open; $("mixer").setAttribute("aria-expanded", String(open)); }
  /** The mute button, and key M. */
  mute() { const { sound } = this; sound.mute(!sound.muted); this.keepSound(); if (this.playing) { $("mute").blur(); this.ui.note(sound.muted ? "Sound off. Press M to turn it on again." : "Sound on", 1800); } }

  // ---------- rooms ----------
  private rooms() {
    const code = $<HTMLInputElement>("code"), invited = new URLSearchParams(location.search).get("room")?.toUpperCase().replace(/[^A-Z]/g, "").slice(0, 4);
    // Only one button is red: Join as soon as there is a whole code, otherwise Create.
    const light = () => { const whole = code.value.length === 4; $("join").classList.toggle("primary", whole); $("create").classList.toggle("primary", !whole); };
    if (invited) code.value = invited; light();
    code.oninput = () => { code.value = code.value.toUpperCase().replace(/[^A-Z]/g, "").slice(0, 4); light(); };
    $("create").onclick = () => this.begin();
    $("form").onsubmit = (e) => { e.preventDefault(); this.begin(code.value ? code.value : undefined); };
    $("join").onclick = (e) => { e.preventDefault(); this.begin(code.value); };
    $("invite").onclick = async () => {
      const link = `${location.origin}/?room=${this.net.code}`;
      try { await navigator.clipboard.writeText(link); $("invite").textContent = "Link copied"; } catch { $("invite").textContent = link; }
      setTimeout(() => { $("invite").textContent = "Copy invite link"; }, 2500);
      $("invite").blur();
    };
  }
  /** Creates a room, or joins the one with this code. */
  private begin(room?: string) {
    if (this.busy) return;
    const name = $<HTMLInputElement>("name").value.trim();
    if (!name) { $("error").textContent = "Enter your name so your friends know who you are."; $("name").focus(); return; }
    if (room !== undefined && room.length !== 4) { $("error").textContent = "Enter the 4-letter room code from your friend."; $("code").focus(); return; }
    store.set("zc-name", name); store.set("zc-color", String(this.color)); store.set("zc-car", this.car);
    this.busy = true; $("error").textContent = "Connecting…"; this.sound.start(); // browsers allow sound only after a click
    this.net.start(name, this.color, this.car, room);
  }
  /** The player is in a room: makes place for the game. */
  hide() {
    this.busy = false; this.playing = true; $("error").textContent = ""; $("mixbox").append($("mix")); this.showMixer(false);
    document.body.classList.add("playing"); (document.activeElement as HTMLElement)?.blur();
  }
  /** Back to the menu, with a message for the player. */
  show(message: string) { this.busy = false; this.playing = false; this.sound.pause(); this.guns(true); $("mixhome").append($("mix")); document.body.classList.remove("playing"); $("error").textContent = message; }
}
