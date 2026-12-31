// The keyboard: which keys are held down, and what they do.
// To add a key: put its name into GAME_KEYS, then ask for it with held(), or react to it in the listener below.
import type { Input } from "../shared/car";

const GAME_KEYS = new Set(["KeyW", "KeyA", "KeyS", "KeyD", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space", "KeyR", "KeyC"]);

/** Only in modes with a gun: there R reloads, and T does what R does otherwise. */
const GUN_KEYS = new Set([...GAME_KEYS, "KeyT"]);

export class Controls {
  private keys = new Set<string>();

  /** playing: is the player in the game, and not in the menu? gun: is there a gun in this mode? The others say what a key does. pressed: any key of the game. */
  constructor(on: { playing(): boolean; pressed(): void; mute(): void; respawn(): void; gun?(): boolean; reload?(): void }) {
    addEventListener("keydown", (e) => {
      if (e.code === "KeyM" && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey && !(e.target instanceof HTMLInputElement && e.target.type !== "range")) on.mute();
      const gun = !!on.gun?.(); if (!on.playing() || e.ctrlKey || e.metaKey || !(gun ? GUN_KEYS : GAME_KEYS).has(e.code)) return;
      e.preventDefault(); this.keys.add(e.code); if (!e.repeat) on.pressed();
      if (e.code === (gun ? "KeyT" : "KeyR") && !e.repeat) on.respawn();
      if (gun && e.code === "KeyR" && !e.repeat) on.reload?.();
    });
    addEventListener("keyup", (e) => this.keys.delete(e.code));
    addEventListener("blur", () => this.keys.clear());
  }

  /** 1 while one of these keys is held down, otherwise 0. */
  held(...codes: string[]) { return codes.some((x) => this.keys.has(x)) ? 1 : 0; }

  /** What the driver wants right now. */
  input(): Input {
    return {
      throttle: this.held("KeyW", "ArrowUp") - this.held("KeyS", "ArrowDown"), steer: this.held("KeyA", "ArrowLeft") - this.held("KeyD", "ArrowRight"), handbrake: !!this.held("Space"),
    };
  }
}
