// The mouse, in modes with a gun: it aims, the left button fires and the right one zooms. A click locks it to the game, Esc frees it.
const TURN = 0.0021, JUMP = 400; // radians for each pixel, and more pixels at once than anybody can move: some browsers report such a jump by mistake

export class Mouse {
  /** How far it moved since it was last asked, in radians: to the left, and up. */
  private dx = 0; private dy = 0;
  /** The left button is held down. pressed: it went down since the last shot, however short it was. */
  fire = false; pressed = false; zoom = false;

  /** armed: does the player have a gun right now? */
  constructor(private view: HTMLElement, armed: () => boolean) {
    addEventListener("mousedown", (e) => {
      if (!armed() || (e.target instanceof Element && e.target.closest("button, input, a, #panel, #mixbox"))) return;
      e.preventDefault(); if (!this.locked) return this.lock();
      if (e.button === 0) this.fire = this.pressed = true; if (e.button === 2) this.zoom = true;
    });
    addEventListener("mouseup", (e) => { if (e.button === 0) this.fire = false; if (e.button === 2) this.zoom = false; });
    addEventListener("contextmenu", (e) => { if (armed()) e.preventDefault(); });
    addEventListener("mousemove", (e) => { if (this.locked && Math.abs(e.movementX) < JUMP && Math.abs(e.movementY) < JUMP) { this.dx -= e.movementX * TURN; this.dy -= e.movementY * TURN; } });
    addEventListener("blur", () => this.rest()); document.addEventListener("pointerlockchange", () => { if (!this.locked) this.rest(); });
  }
  get locked() { return document.pointerLockElement === this.view; }
  /** Works only shortly after a click or a key: otherwise the browser says no, and the next click does it. */
  lock() { try { (this.view.requestPointerLock() as unknown as Promise<void> | undefined)?.catch?.(() => {}); } catch { /* not possible here */ } }
  free() { if (this.locked) document.exitPointerLock(); this.rest(); }
  private rest() { this.fire = this.pressed = this.zoom = false; this.dx = this.dy = 0; }
  moved(): [number, number] { const m: [number, number] = [this.dx, this.dy]; this.dx = this.dy = 0; return m; }
}
