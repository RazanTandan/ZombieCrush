// The sounds themselves (no broken numbers, no clicks, equally loud) and the rules for playing them. What they sound like can only be judged by ear: http://localhost:5757/?sounds
import assert from "node:assert/strict";
import { test } from "node:test";
import { blend, Drive, MOTORS } from "../client/gears";
import { FIRE } from "../client/rates";
import { make, NAMES, RECIPES, type Recipe } from "../client/recipes";
import { arrive, Shuffle } from "../client/sound";
import { LEVEL, loudness } from "../client/tone";

test("every sound has clean numbers, soft ends and the same loudness", () => {
  for (const name of NAMES) for (let v = 0; v < (RECIPES[name] as Recipe).many; v++) {
    const w = make(name, v), loop = !!(RECIPES[name] as Recipe).loop; let top = 0, jump = 0; const at = `${name} ${v + 1}`;
    for (let i = 0; i < w.length; i++) { assert.ok(Number.isFinite(w[i]), at); top = Math.max(top, Math.abs(w[i])); if (i) jump = Math.max(jump, Math.abs(w[i] - w[i - 1])); }
    if (loop) assert.ok(Math.abs(w[0] - w[w.length - 1]) <= jump * 1.2, `${at}: a click where it starts again`);
    else assert.ok(Math.abs(w[0]) < top * 0.02 && Math.abs(w[w.length - 1]) < top * 0.02, `${at}: a click at an end`);
    assert.ok(Math.abs((loudness(w, loop) + loudness(w, loop, true)) / 2 - LEVEL) < 0.1, at); assert.ok(top < 2, `${at}: too spiky, ${top}`);
  }
});
test("the versions of a sound differ, and each is the same on every computer", () => {
  for (const name of NAMES) { const a = make(name, 0); assert.deepEqual(a, make(name, 0)); if ((RECIPES[name] as Recipe).many > 1) assert.notDeepEqual(a.slice(200, 400), make(name, 1).slice(200, 400), name); }
});
test("never the same version twice in a row, and all of them are used", () => {
  const s = new Shuffle(), used = new Set<number>(); let last = -1;
  for (let i = 0; i < 400; i++) { const v = s.pick("x", 5); assert.notEqual(v, last); assert.ok(v >= 0 && v < 5); used.add(v); last = v; } assert.equal(used.size, 5); assert.equal(s.pick("one", 1), 0); assert.equal(s.pick("one", 1), 0);
});
test("the engine goes through all gears and does not jump back and forth at a steady speed", () => {
  for (const m of MOTORS) if (m) {
    const d = new Drive(); let ups = 0; for (let v = 0; v < 33; v += 0.08) if (d.step(m, v, 1, false, 1 / 60) > 0) ups++;
    assert.equal(ups, m.gears.length - 1); assert.ok(d.fire <= m.max * 1.05);
    for (let v = 1; v < 33; v += 0.7) for (const gas of [0.2, 1]) { let n = 0; for (let i = 0; i < 300; i++) if (d.step(m, v, gas, false, 1 / 60) && i > 120) n++; assert.equal(n, 0, `at ${v.toFixed(1)} m/s`); }
    for (let i = 0; i < 300; i++) d.step(m, 0, 0, false, 1 / 60); assert.equal(d.gear, 0); assert.ok(Math.abs(d.fire - m.idle) < 1);
  }
  for (const f of [20, 27, 40, 70, 100, 180]) { const b = blend(FIRE.buggy, f); assert.ok(Math.abs(b.reduce((s, x) => s + x[1] ** 2, 0) - 1) < 1e-6); for (const [i, , rate] of b) assert.ok(Math.abs(rate * FIRE.buggy[i] - f) < 1e-6); }
});
test("sounds come from the right side, get quieter and duller far away, and end", () => {
  const ear = { p: [0, 0, 0] as [number, number, number], ahead: [0, 1] as [number, number], right: [-1, 0] as [number, number] }, at = (x: number, z: number) => arrive(ear, [x, 0, z], 8, 150);
  assert.ok(at(-20, 0).side > 0.7 && at(20, 0).side < -0.7 && Math.abs(at(0, 20).side) < 1e-6); // looking to +z, the right hand is at -x
  assert.equal(at(0, 5).loud, 1); assert.ok(at(0, 30).loud < 0.3 && at(0, 30).loud > at(0, 90).loud); assert.equal(at(0, 151).loud, 0); assert.ok(at(0, 90).cut < at(0, 20).cut && at(0, -20).cut < at(0, 20).cut);
});
