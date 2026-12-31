// What shooting looks like: how zombies jerk and fall, what a bullet throws up, and how a gun is reloaded. Only the picture, without a browser.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Dust } from "../client/graphics/dust";
import { CHIP, CLOD, FIRE, SHELL, SPARK, SPECK, STAR } from "../client/graphics/trail";
import { calm, crushed, dropped, force, push, settle, tumble, type Doll } from "../client/hits";
import { DROPS, handling } from "../client/reload";
import { Shots } from "../client/shots";
import { OBJECTS } from "../objects/list";
import { rotate, type Vec3 } from "../shared/math";
import { World } from "../shared/world";
import { weaponInfo } from "../weapons/list";
import { zombieInfo } from "../zombies/list";

let seed = 7; Math.random = () => (seed = (seed * 16807) % 2147483647) / 2147483647; // the same "random" numbers in every run, so a test never fails by chance

const world = new World(), MG = weaponInfo("machinegun"), [WALKER, RUNNER, GIANT] = ["walker", "runner", "giant"].map(zombieInfo), flat = { ground: () => ({ h: 5, n: [0, 1, 0] }), props: [] } as unknown as World;
const way = (a: number): Vec3 => [Math.sin(a), 0, Math.cos(a)], ALL = Array.from({ length: 12 }, (_, i) => i * 0.5236);

// ---------- zombies ----------
/** Lets a body fall and says where its head lies, seen from where its feet stood: how far along d, and how far to the side. */
function fall(b: Doll, d: Vec3, ground = flat, fps = 60) {
  const at = [...b.p], hits: number[] = []; let t = 0; for (; t < 3; t += 1 / fps) { b.age += 1 / fps; const n = Math.ceil(1 / fps / 0.009); for (let i = 0; i < n; i++) tumble(b, 1 / fps / n, ground, (_, __, hard, first) => { if (hard || first) hits.push(t); }); }
  const head = rotate(b.q, [0, 1, 0]); return { along: head[0] * d[0] + head[2] * d[2], up: head[1], moved: Math.hypot(b.p[0] - at[0], b.p[2] - at[2]), high: b.p[1] - 5, speed: Math.hypot(...b.v), hits };
}
test("a zombie falls the way the bullet flew, from every side and wherever it looked, and hit in the leg it goes over the other way", () => {
  for (const kind of [WALKER, RUNNER, GIANT]) for (const a of ALL) for (const yaw of [0, 2]) for (const part of ["head", "body", "leg"] as const) {
    const r = fall(dropped(1, kind, [0, 5, 0], yaw, way(a), part), way(a)), text = `${kind.id}, ${part}, bullet ${a.toFixed(1)}: ${JSON.stringify(r)}`;
    assert.ok(part === "leg" ? r.along < -0.5 : r.along > 0.5, text); assert.ok(Math.abs(r.up) < 0.5, "it lies on the ground: " + text); assert.ok(r.moved < 2.6 * kind.scale, "a bullet doesn't throw it away: " + text); assert.ok(r.high > 0 && r.high < 0.7 * kind.scale && r.speed < 0.5, "it stays there: " + text);
  }
});
test("bodies also come to rest on hills, at 30 and at 200 pictures a second, and those of a car still fly", () => {
  for (const fps of [30, 200]) for (let i = 0; i < 40; i++) { const x = -200 + i * 10, z = 90 - i * 4, h = world.ground(x, z).h; if (h < 1) continue; const b = dropped(i, WALKER, [x, h, z], i, way(i), "body"), r = fall(b, way(i), world, fps); assert.ok(Math.abs(b.p[1] - world.ground(b.p[0], b.p[2]).h) < 1.2 && r.speed < 2.5, `${fps}: ${JSON.stringify(r)}`); }
  assert.ok(fall(crushed(1, WALKER, [0, 5, 0], 0, [0, 0, 20]), [0, 0, 1]).moved > 5);
});
test("a zombie jerks where it is hit, seen from the way it looks, and finds its balance again", () => {
  for (const yaw of ALL) {
    const hit = (from: number, part: "head" | "body" | "leg", left = 0) => { const j = calm(), c = Math.cos(yaw), s = Math.sin(yaw); push(j, part, yaw, [left * c, 1, -left * s], way(yaw + from), WALKER); return j; }; // from: 3.14 = the bullet comes from the front
    const front = hit(Math.PI, "body"), back = hit(0, "body"), side = hit(Math.PI / 2, "body"); assert.ok(front.back > 0.5 && back.back < -0.5 && Math.abs(side.back) < 0.01 && side.aside > 0.5, JSON.stringify([yaw, front, back, side]));
    assert.ok(hit(Math.PI, "body", 0.15).twist > 0.3 && hit(Math.PI, "body", -0.15).twist < -0.3, "hit on its left it turns to the left"); assert.equal(front.head, 0); assert.ok(hit(Math.PI, "head").head > 0.5);
    const a = hit(Math.PI, "leg", 0.1).legs, b = hit(Math.PI, "leg", -0.1).legs; assert.ok(a[0] > 0.5 && !a[1] && b[1] > 0.5 && !b[0], "only the leg that was hit gives way");
  }
  const j = calm(), g = calm(); push(j, "body", 0, [0, 1, 0], [0, 0, -1], WALKER); push(g, "body", 0, [0, 1, 0], [0, 0, -1], GIANT); assert.ok(g.back < j.back * 0.5, "a giant hardly feels it");
  for (let i = 0; i < 200; i++) push(j, "head", 0, [0.1, 1, 0], [0, 0, -1], WALKER); assert.ok(j.back < 1.2 && j.twist < 1.2 && force(j) <= 1, "many bullets don't bend it further and further"); for (let i = 0; i < 90; i++) settle(j, 1 / 60); assert.ok(force(j) < 0.02);
});

// ---------- what bullets throw up ----------
/** Everything in the air of one kind. */
const parts = (d: Dust, kind: number) => Array.from({ length: d.count }, (_, i) => [...d.data.slice(i * SPECK, (i + 1) * SPECK)]).filter((p) => p[9] === kind), go = (d: Dust, seconds: number, fps = 60) => { for (let i = 0; i < seconds * fps; i++) d.step(1 / fps, [0, 20, 0], [], 0); };
test("splinters fly from wood, sparks from metal and chips from stone, back to where the bullet came from", () => {
  for (const rich of [true, false]) for (const [made, kind] of [["wood", CHIP], ["metal", SPARK], ["stone", CLOD]] as const) {
    const d = new Dust(), h = world.ground(0, 0).h; d.rich = rich; for (let i = 0; i < 8; i++) d.strike(world, [0, h + 2, 0], [0, 0, 1], made); d.step(0.05, [0, h + 5, -9], [], 0);
    const all = parts(d, kind); assert.ok(all.length >= 8, `${made}: ${all.length}`); assert.ok(all.reduce((s, p) => s + p[2], 0) / all.length < 0, `${made}: away from the wall`); for (const other of [CHIP, SPARK]) if (other !== kind && !(made === "stone" && other === SPARK)) assert.equal(parts(d, other).length, 0, made);
    go(d, 3); assert.equal(d.count, 0, "and all of it goes away");
  }
});
test("a bullet that ends in a tree, a rock, a house or a wreck throws up what that thing is made of, and the ground is only ground", () => {
  const out: (string | undefined)[] = [], shots = new Shots(world, { shot() {} }, { bleed() {}, splash: () => out.push("water"), strike: (_w, _p, _d, made) => out.push(made) }, { hidden: () => false, struck() {} });
  for (const o of OBJECTS) { // from above and a little from the side, at things that stand alone
    const p = world.props.find((p) => p.type === o.id && p.y > 1.5 && !world.props.some((q) => q !== p && Math.hypot(q.x - p.x, q.z - p.z) < 10))!, top = o.solid(p.s).top, from: Vec3 = [p.x + 6, world.ground(p.x, p.z).h + Math.min(1.2, top * 0.6) + 0.6, p.z], to: Vec3 = [p.x, world.ground(p.x, p.z).h + Math.min(1.2, top * 0.6), p.z], v = to.map((a, i) => a - from[i]), l = Math.hypot(...v);
    if (world.ground(from[0], from[2]).h > from[1] - 0.3) continue; out.length = 0; shots.show(1, MG, 2, from, v.map((a) => a / l) as Vec3, [0, 0, 0], [], 0); assert.deepEqual(out, [o.made], o.id);
  }
  out.length = 0; const h = world.ground(0, 0).h; shots.show(1, MG, 2, [0, h + 3, 0], [0, -1, 0], [0, 0, 0], [], 0); assert.deepEqual(out, [undefined]);
  let sea: Vec3 | undefined; for (let x = 0; x < 500 && !sea; x += 5) if (world.ground(x, 0).h < -1) sea = [x, 3, 0]; out.length = 0; shots.show(1, MG, 2, sea!, [0, -1, 0], [0, 0, 0], [], 0); assert.deepEqual(out, ["water"]);
});
test("empty shells fall, bounce, lie flat on the ground and go away", () => {
  const d = new Dust(), h = world.ground(0, 0).h; d.rich = true; d.shell(world, [0, h + 2.3, 0], [-1, 0, 0], [0, 0, 0]); go(d, 0.1); const up = parts(d, SHELL)[0]; assert.ok(up[0] < -0.1, "to the side"); go(d, 1.9);
  const lies = parts(d, SHELL)[0]; assert.ok(Math.abs(lies[1] - world.ground(lies[0], lies[2]).h) < 0.35 && Math.abs(lies[5]) < 0.01, JSON.stringify(lies)); go(d, 2.5); assert.equal(d.count, 0);
});
test("six guns that fire all the time never make too much, less on Low, and the last flash is always there", () => {
  for (const rich of [true, false]) {
    const d = new Dust(); d.rich = rich; let most = 0; const h = world.ground(0, 0).h;
    for (let i = 0; i < 600; i++) { if (i % 6 === 0) for (let g = 0; g < 6; g++) { d.flash([g, h + 2, 0], [0, 0, 1], [0, 0, 0]); d.shell(world, [g, h + 2, 0], [-1, 0, 0], [0, 0, 0]); d.strike(world, [g, h + 1, 9], [0, 0, 1], g % 2 ? "metal" : "wood"); } d.step(1 / 60, [0, h + 3, -9], [], 0); most = Math.max(most, [SHELL, SPARK, CHIP].reduce((s, k) => s + parts(d, k).length, 0)); if (i % 6 === 0) assert.equal(parts(d, STAR).length, 6); assert.equal(parts(d, FIRE).length, 0); }
    assert.ok(most <= (rich ? 260 : 90) && most > 40, `${rich}: ${most}`); assert.ok(d.count * SPECK <= d.data.length);
  }
});

// ---------- reloading ----------
test("reloading: the gun looks up, the old box drops off, a new one comes up, and at the end everything is as before", () => {
  const still = handling(-1), end = handling(1); assert.deepEqual(still, { tip: 0, box: "on", at: [0, 0, 0], belt: 1 }); for (const k of ["tip", "box", "belt"] as const) assert.equal(end[k], still[k]); assert.ok(end.at.every((v) => Math.abs(v) < 1e-9));
  const seen: string[] = []; let last = handling(0); assert.ok(last.tip === 0 && last.at.every((v) => v === 0));
  for (let t = 0; t <= 1; t += 0.005) {
    const h = handling(t); if (seen.at(-1) !== h.box) seen.push(h.box); if (h.box === last.box || (h.box === "on" && last.box === "new")) assert.ok(Math.hypot(...h.at.map((v, i) => v - last.at[i])) < 0.08, `the box jumps at ${t}`); assert.ok(Math.abs(h.tip - last.tip) < 0.15 && Math.abs(h.belt - last.belt) < 0.15, `jumps at ${t}`);
    if (h.box !== "on") assert.ok(h.belt === 0 && h.tip === 1, "no belt without a box"); last = h;
  }
  assert.deepEqual(seen, ["on", "gone", "new", "on"]); assert.equal(handling(DROPS - 0.001).box, "on"); assert.equal(handling(DROPS).box, "gone");
});
