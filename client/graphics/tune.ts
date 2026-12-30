// Chooses the graphics quality for this computer by itself, until the player picks one in the menu.
// In the menu it reads how long the graphics chip needs for a picture, and climbs from Low while there is room.
// In a round it only goes down, and only when the chip really can't keep up.
import type { Level } from "./gl";

const STEPS: Level[] = ["low", "medium", "high"];
/** A crowded final minute takes about this many times longer than the picture in the menu (measured, see CLAUDE.md). */
const CROWDED: Record<Level, number> = { low: 1.5, medium: 1.6, high: 1.6 };
/** The next level takes at least this many times longer. If even that does not fit, there is no need to try it. */
const NEXT: Record<Level, number> = { low: 2, medium: 1.75, high: 1 };
/** Milliseconds. 60 pictures a second leave 16.7: ROOM keeps a quarter free for other programs, LATE is really too slow (LATE_DT: when only the time between two pictures is known). */
const ROOM = 12, LATE = 17.5, LATE_DT = 21;

const sorted = (a: number[]) => [...a].sort((x, y) => x - y);

/** Reads how long the graphics chip needs for a picture. */
export class Clock {
  private ext; private open: WebGLQuery[] = []; private px = new Uint8Array(4); private n = 0;
  /** False in browsers that don't tell the time of the graphics chip, such as Safari. */
  exact: boolean;
  constructor(private gl: WebGL2RenderingContext) { this.ext = gl.getExtension("EXT_disjoint_timer_query_webgl2"); this.exact = !!this.ext; }
  /** Which graphics chip the browser uses. Only kept in this browser, to notice a different one. */
  get chip() { const gl = this.gl, x = gl.getExtension("WEBGL_debug_renderer_info"); return String(gl.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : gl.RENDERER)); }
  /**
   * Draws a picture. Returns the milliseconds of one that was finished in the meantime, or 0 if none was.
   * test: the menu is trying levels, so every picture counts. Otherwise one in four is enough, because asking takes time too.
   * A browser without this clock then waits for the picture instead.
   */
  time(draw: () => void, test: boolean) {
    const gl = this.gl, X = this.ext; let ms = 0;
    if (!X) { if (!test) { draw(); return 0; } const t = performance.now(); draw(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, this.px); return performance.now() - t; }
    const q = this.open.length < 5 && (test || this.n++ % 4 === 0) ? gl.createQuery() : null; if (q) gl.beginQuery(X.TIME_ELAPSED_EXT, q); draw(); if (q) { gl.endQuery(X.TIME_ELAPSED_EXT); this.open.push(q); }
    while (this.open.length && gl.getQueryParameter(this.open[0], gl.QUERY_RESULT_AVAILABLE)) { const o = this.open.shift()!; if (!gl.getParameter(X.GPU_DISJOINT_EXT)) ms = gl.getQueryParameter(o, gl.QUERY_RESULT) / 1e6; gl.deleteQuery(o); }
    return ms;
  }
}

/** What to remember for the next visit. top: the best level that did not fail in a round. */
export interface Pick { level: Level; top: Level }

export class Tuner {
  /** Still trying levels in the menu. */
  busy = true; private round = false;
  private times: number[] = []; private from = performance.now() + 500; private late = 0;

  /** exact: see Clock. ready: may a better level start now? set: switches the game to a level. keep: remembers the choice. */
  constructor(private exact: boolean, private pick: Pick, private ready: () => boolean, private set: (l: Level) => void, private keep: (p: Pick) => void) { set(pick.level); if (pick.level === "high") this.busy = false; }

  private go(level: Level) { this.pick = { ...this.pick, level }; this.set(level); this.times = []; this.from = performance.now() + 600; } // a new level needs a moment to get ready
  private done() { this.busy = false; this.keep(this.pick); }

  /** Once per picture. ms: the newest time from Clock, or 0. dt: milliseconds since the last picture. round: a round is running, so no more trying. */
  step(now: number, ms: number, dt: number, round: boolean) {
    if (round !== this.round) { this.round = round; this.times = []; this.from = now + (round ? 4000 : 1000); }
    if (now < this.from || !(round || this.busy)) return;
    const i = STEPS.indexOf(this.pick.level), t = this.times;
    if (!round) {
      if (ms) t.push(ms); const took = now - this.from; if (t.length < 8 || took < 500 || (t.length < 30 && took < 1200)) return;
      const full = sorted(t)[t.length >> 2] * CROWDED[this.pick.level], up = STEPS[i + 1]; // the fastest quarter: a graphics chip that was asleep is slow at first
      if (full > ROOM && i > 0) { this.go(STEPS[i - 1]); return this.done(); }
      if (!up || i >= STEPS.indexOf(this.pick.top) || full * NEXT[this.pick.level] > ROOM) return this.done();
      if (this.ready()) this.go(up); else if (t.length > 200) t.splice(0, 100); return;
    }
    // In a round: one level down after about ten slow seconds.
    if (!this.exact) ms = dt; const many = this.exact ? 40 : 160; if (i === 0 || !ms) return; t.push(ms); if (t.length < many) return;
    this.late = sorted(t)[many >> 1] > (this.exact ? LATE : LATE_DT) ? this.late + 1 : 0; t.length = 0;
    if (this.late > 2) { this.late = 0; this.go(STEPS[i - 1]); this.pick.top = this.pick.level; this.done(); }
  }
}
