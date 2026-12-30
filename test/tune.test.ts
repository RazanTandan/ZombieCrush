// The automatic graphics choice, with made-up times instead of a real graphics chip.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Level } from "../client/graphics/gl";
import { Tuner, type Pick } from "../client/graphics/tune";

/** A computer that needs these milliseconds per picture in the menu. Returns the tuner and what it did. */
function computer(menu: Record<Level, number>, start: Pick = { level: "low", top: "high" }, ready = () => true) {
  let now = performance.now(), level = start.level; const seen: Level[] = [], kept: Pick[] = [];
  const tuner = new Tuner(true, start, ready, (l) => { level = l; seen.push(l); }, (p) => kept.push({ ...p }));
  /** Runs for some seconds at 60 pictures a second. busy: how much longer a picture takes than in the menu. */
  const run = (seconds: number, round = false, busy = 1) => { for (let i = 0; i < seconds * 60; i++) tuner.step((now += 1000 / 60), round && i % 4 ? 0 : menu[level] * busy, 1000 / 60, round); }; // in a round, one picture in four is timed
  return { tuner, run, seen, kept, level: () => level };
}

test("a fast graphics card climbs to High", () => {
  const c = computer({ low: 0.4, medium: 1.5, high: 2.4 }); c.run(8);
  assert.deepEqual(c.seen, ["low", "medium", "high"]); assert.equal(c.tuner.busy, false); assert.deepEqual(c.kept.at(-1), { level: "high", top: "high" });
});
test("the built-in chip of the owner's laptop gets Medium, without trying High first", () => {
  const c = computer({ low: 1.3, medium: 4.7, high: 8.6 }); c.run(8); assert.deepEqual(c.seen, ["low", "medium"]); assert.equal(c.tuner.busy, false);
});
test("a chip that is too slow for Medium goes back to Low", () => {
  const c = computer({ low: 3, medium: 12, high: 20 }); c.run(8); assert.deepEqual(c.seen, ["low", "medium", "low"]); assert.equal(c.kept.at(-1)!.level, "low");
});
test("a weak laptop never leaves Low", () => { const c = computer({ low: 7, medium: 40, high: 70 }); c.run(8); assert.deepEqual(c.seen, ["low"]); });
test("it waits until the next level is ready", () => {
  let ready = false; const c = computer({ low: 0.4, medium: 1.5, high: 2.4 }, undefined, () => ready); c.run(6); assert.equal(c.level(), "low"); ready = true; c.run(6); assert.equal(c.level(), "high");
});
test("no climbing during a round, but it goes on afterwards", () => {
  const c = computer({ low: 0.4, medium: 1.5, high: 2.4 }); c.run(0.3); c.run(20, true); assert.equal(c.level(), "low"); c.run(8); assert.equal(c.level(), "high");
});
test("a round that is too slow takes one level down, and the next visit remembers it", () => {
  const c = computer({ low: 1, medium: 6, high: 12 }, { level: "high", top: "high" }); c.run(8, true, 1.2); assert.equal(c.level(), "high", "14 ms is fine");
  c.run(20, true, 2); assert.equal(c.level(), "medium"); assert.deepEqual(c.kept.at(-1), { level: "medium", top: "medium" });
  const next = computer({ low: 0.4, medium: 1.5, high: 2.4 }, c.kept.at(-1)); next.run(8); assert.deepEqual(next.seen, ["medium"]);
});
test("a short hiccup changes nothing", () => { const c = computer({ low: 1, medium: 6, high: 9 }, { level: "high", top: "high" }); c.run(6, true); c.run(2, true, 4); c.run(10, true); assert.equal(c.level(), "high"); });
