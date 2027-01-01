// Is every car, every type of zombie, every object, every weapon and every mode complete, is it in its list, and does no other one use its id? npm test runs this first, so a mistake gets a clear message here instead of a strange error later.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { build } from "esbuild";
import { PAINT, type CarModel } from "../cars/parts";
import { Mesh } from "../client/graphics/mesh";
import { Shape } from "../client/graphics/shape";
import { VOICES } from "../client/sound/files";
import type { ObjectInfo } from "../objects/list";
import type { ObjectModel } from "../objects/parts";
import { rng } from "../shared/math";
import { COLOR_NAMES, MAX_PLAYERS } from "../shared/protocol";
import { World } from "../shared/world";
import type { WeaponInfo } from "../weapons/list";
import type { WeaponModel } from "../weapons/parts";
import type { ZombieInfo } from "../zombies/list";

/** Shows all mistakes at once, one on each line, and nothing else. */
const report = (wrong: string[]) => { if (wrong.length) { const e = new Error(`\n\n  ${wrong.join("\n  ")}\n`); e.stack = e.message; throw e; } };
const missing = (o: any, names: string[]) => names.filter((n) => typeof o[n] !== "function");
/** Measures a detailed model instead of drawing it. r: how far it reaches from the axis of a wheel. */
class Probe extends Shape {
  r = 0; used = new Set<number>(); broken = false;
  get state() { return !this.verts ? "draws nothing" : this.broken ? "has a corner whose place is not a number" : ""; }
  vert(...a: Parameters<Shape["vert"]>) { const q = this.xf(a[0]); this.r = Math.max(this.r, Math.hypot(q[1], q[2])); this.used.add(this.mat); this.broken ||= !q.every(Number.isFinite); return super.vert(...a); }
}

/** How high a simple model is at one place, seen from above. */
function above({ pos }: Mesh, x: number, z: number) {
  let top = -9; for (let i = 0; i < pos.length; i += 9) {
    const [ax, ay, az, bx, by, bz, cx, cy, cz] = pos.slice(i, i + 9), all = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz), u = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / all, v = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / all;
    if (all && u >= 0 && v >= 0 && u + v <= 1) top = Math.max(top, u * ay + v * by + (1 - u - v) * cy);
  }
  return top;
}
const state = (m: Mesh) => !m.pos.length ? "draws nothing" : m.pos.every(Number.isFinite) ? "" : "has a corner whose place is not a number";

/** Looks at all folders in dir and returns the info.ts and model.ts of each. */
async function parts(dir: string, list: string) {
  const folders = readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name), listed = [...readFileSync(`${dir}/list.ts`, "utf8").matchAll(/^import \w+ from "\.\/([^"/]+)\/info";/gm)].map((m) => m[1]);
  report([
    ...folders.filter((f) => !/^[a-z][a-z0-9]*$/.test(f)).map((f) => `${dir}/${f}: the name of a folder may only have small letters and digits`),
    ...folders.flatMap((f) => ["info.ts", "model.ts"].filter((file) => !existsSync(`${dir}/${f}/${file}`)).map((file) => `${dir}/${f} has no ${file}`)),
    ...folders.filter((f) => !listed.includes(f)).map((f) => `${dir}/${f} is not in ${dir}/list.ts. Add this line at the end of the list:  import ${f} from "./${f}/info"; ${list}.push(${f});`),
    ...listed.filter((f) => !folders.includes(f)).map((f) => `${dir}/list.ts has a line for ${f}, but there is no folder ${dir}/${f}`),
  ]);
  const all = await Promise.all(folders.map(async (f) => ({ f, at: `${dir}/${f}`, info: (await import(`../${dir}/${f}/info.ts`)).default, model: (await import(`../${dir}/${f}/model.ts`)).default })));
  report(all.flatMap(({ at, info, model }) => [...(info ? [] : [`${at}/info.ts has no "export default { ... }"`]), ...(model ? [] : [`${at}/model.ts has no "export default { ... }"`])]));
  const ids = ((await import(`../${dir}/list.ts`))[list] as { id: string }[]).map((x) => x.id);
  report(all.flatMap(({ f, at, info }) => [
    ...(info.id === f ? [] : folders.includes(info.id) ? [`${at} and ${dir}/${info.id} have the same id, "${info.id}". Write  id: "${f}"  in ${at}/info.ts`] : [`${at}/info.ts says  id: "${info.id}"  but the folder is called ${f}. They have to be the same.`]),
  ]));
  report(folders.filter((f) => !ids.includes(f)).map((f) => `The line of ${f} in ${dir}/list.ts has to end with  ${list}.push(${f});`));
  return all;
}

test("every car is complete, and no two share an id", async () => {
  const all = await parts("cars", "CARS");
  report(all.flatMap(({ at, info, model }) => {
    const wrong = missing(model, ["plainBody", "plainWheel", "body", "wheel"]).map((n) => `${at}/model.ts has no ${n}`), twin = all.find((o) => o.info.name === info.name)!; if (wrong.length) return wrong;
    if (twin.info !== info) wrong.push(`${at} and ${twin.at} have the same name in the menu, "${info.name}"`);
    if (!COLOR_NAMES.includes(info.color)) wrong.push(`${at}/info.ts: there is no colour "${info.color}". Choose one of ${COLOR_NAMES.join(", ")}.`);
    const { plainBody, plainWheel, wheelRadius } = model as CarModel, body = new Probe(), wheel = new Probe(), plain = plainBody(), round = plainWheel(); (model as CarModel).body(body); (model as CarModel).wheel(wheel);
    for (const [n, s] of [["plainBody", state(plain)], ["plainWheel", state(round)], ["body", body.state], ["wheel", wheel.state]]) if (s) wrong.push(`${at}/model.ts: ${n} ${s}`);
    if (!body.used.has(PAINT) || !plain.col.some((v, i) => i % 4 === 3 && v > 0)) wrong.push(`${at}/model.ts: nobody can see the player's colour. Use PAINT in body, and paint 1 in plainBody.`);
    for (const [n, r] of [["plainWheel", Math.max(...round.pos.map((y, i) => (i % 3 === 1 ? Math.hypot(y, round.pos[i + 1]) : 0)))], ["wheel", wheel.r]] as const) if (Math.abs(r - wheelRadius) > 0.03) wrong.push(`${at}/model.ts: the radius of ${n} is ${r.toFixed(2)}, but wheelRadius is ${wheelRadius}. The car would float or sink into the ground.`);
    const { roof } = info; if (!Array.isArray(roof) || roof.length !== 3 || !roof.every(Number.isFinite)) wrong.push(`${at}/info.ts has no roof. It is the place where a gun stands: roof: [to the left, up, to the front], in metres from the middle of the car.`);
    else { const top = above(((model as CarModel).bare ?? (model as CarModel)).plainBody(), roof[0], roof[2]); if (!(Math.abs(top - roof[1]) < 0.12)) wrong.push(`${at}/info.ts: the gun would ${top > roof[1] ? "stand inside" : "float above"} the car. At that place the car is ${top.toFixed(2)} high, but roof says ${roof[1]}.`); }
    const { bare } = model as CarModel; if (bare) { const fine = new Probe(); bare.body(fine); for (const [n, s] of [["plainBody", state(bare.plainBody())], ["body", fine.state]]) if (s) wrong.push(`${at}/model.ts: ${n} in bare ${s}`); }
    const { rear } = model as CarModel; if (rear) {
      const fine = new Probe(), low = rear.plainWheel(); rear.wheel(fine);
      for (const [n, r] of [["plainWheel", Math.max(...low.pos.map((y, i) => (i % 3 === 1 ? Math.hypot(y, low.pos[i + 1]) : 0)))], ["wheel", fine.r]] as const) if (!(Math.abs(r - rear.wheelRadius) <= 0.03)) wrong.push(`${at}/model.ts: the radius of ${n} in rear is ${r.toFixed(2)}, but its wheelRadius is ${rear.wheelRadius}. The rear wheels would float or sink into the ground.`);
    }
    return wrong;
  }));
});

test("every type of zombie is complete, and no two share an id", async () => {
  const all = await parts("zombies", "ZOMBIES"), first = (await import("../zombies/list")).ZOMBIES[0].id, sum = all.reduce((s, { info }) => s + (info.share ?? 0), 0);
  report(all.flatMap(({ f, at, info, model }: { f: string; at: string; info: ZombieInfo; model: any }) => {
    const wrong = (["r", "scale", "speed", "crush", "knock", "health", "worth", "weight", "grip"] as const).filter((n) => !(info[n] > 0)).map((n) => `${at}/info.ts has no ${n}. It has to be a number above 0.`);
    for (const n of ["shirts", "plainShirts", "tall", "broad"]) if (!model[n]?.length) wrong.push(`${at}/model.ts has no ${n}`);
    for (const n of ["call", "death"] as const) if (!VOICES.includes(info.voice?.[n]?.[0])) wrong.push(`${at}/info.ts: voice has no ${n} with a name from VOICES in client/sound/files.ts`);
    if (f !== first && !info.share && !info.rare) wrong.push(`${at}/info.ts: this type never appears. Give it a share or rare.`);
    if (f === first && (info.share || info.rare)) wrong.push(`${at}/info.ts: the first type in zombies/list.ts is all the rest, so it can't have share or rare`);
    if (info.tough && !(["ram", "slow", "angry"] as const).every((n) => info.tough![n] > 0)) wrong.push(`${at}/info.ts: tough needs ram, slow and angry. All of them have to be above 0.`);
    if (!info.punch && !(info.hurts! > 0)) wrong.push(`${at}/info.ts has no hurts. It is how much health it takes from a car each second. A walker has 10.`);
    if (info.punch && info.hurts) wrong.push(`${at}/info.ts has hurts and punch. A type has only one of them.`);
    if (info.punch && !(["damage", "lift", "every", "charge", "shove", "rammed"] as const).every((n) => info.punch![n] > 0)) wrong.push(`${at}/info.ts: punch needs damage, lift, every, charge, shove and rammed. All of them have to be above 0.`);
    if (info.punch && !(info.punch.lift < info.punch.every)) wrong.push(`${at}/info.ts: in punch, lift has to be shorter than every`);
    if (info.knock > info.crush) wrong.push(`${at}/info.ts: knock has to be lower than crush`);
    return wrong;
  }));
  report(sum < 1 ? [] : [`zombies/: all shares together are ${sum.toFixed(2)}. They have to stay below 1, because the first type is all the rest.`]);
});

test("every object is complete, stands somewhere, and no two share an id", async () => {
  const all = await parts("objects", "OBJECTS"); let world: World; try { world = new World(); } catch (e) { return report([`shared/world.ts: ${(e as Error).message}`]); }
  report(all.flatMap(({ f, at, info, model }: { f: string; at: string; info: ObjectInfo; model: ObjectModel }) => {
    const wrong = [...missing(info, ["solid"]).map((n) => `${at}/info.ts has no ${n}`), ...missing(model, ["plain", "detailed", "dark"]).map((n) => `${at}/model.ts has no ${n}`)]; if (wrong.length) return wrong;
    const solid = info.solid(1), size = "r" in solid ? [solid.r] : solid.box ?? [], plain = new Mesh(), fine = new Probe(), one = { type: f, x: 0, y: 0, z: 0, yaw: 0, s: 1, seed: 1 };
    if (!size.length || ![...size, solid.top].every((n) => n > 0)) wrong.push(`${at}/info.ts: solid needs r or box, and top. All of them have to be above 0.`);
    if (!["wood", "stone", "metal"].includes(info.made)) wrong.push(`${at}/info.ts has no made. Say what it is made of: "wood", "stone" or "metal". Bullets throw up splinters, chips or sparks there.`);
    model.plain(plain, rng(1), one); model.detailed(fine, rng(1), one); for (const [n, s] of [["plain", state(plain)], ["detailed", fine.state]]) if (s) wrong.push(`${at}/model.ts: ${n} ${s}`);
    if (!world.props.some((p) => p.type === f)) wrong.push(`${at} stands nowhere on the island. Say where at the end of scatter() in shared/world.ts.`);
    return wrong;
  }));
});

test("every weapon is complete, and no two share an id", async () => {
  const all = await parts("weapons", "WEAPONS");
  report(all.flatMap(({ at, info, model }: { at: string; info: WeaponInfo; model: WeaponModel }) => {
    const wrong = (["rate", "damage", "range", "near", "far", "magazine", "reload", "height", "barrel"] as const).filter((n) => !(info[n] > 0)).map((n) => `${at}/info.ts has no ${n}. It has to be a number above 0.`), has = (o: any, names: string[]) => names.every((n) => o?.[n] >= 0);
    if (!info.name) wrong.push(`${at}/info.ts has no name`); if (!(info.spare >= 0)) wrong.push(`${at}/info.ts has no spare. It is how many more bullets the car carries.`);
    for (const [n, names, why] of [["spread", ["0", "1"], "two numbers: the least and the most"], ["burst", ["calm", "wild", "rest"], "calm, wild and rest"], ["shake", ["bump", "drift", "most"], "bump, drift and most"]] as const) if (!has(info[n], [...names])) wrong.push(`${at}/info.ts: ${n} needs ${why}`);
    if (!(info.tilt?.[0] < info.tilt?.[1])) wrong.push(`${at}/info.ts: tilt needs two numbers: how far the gun looks down, for example -38, and how far up`);
    if (info.burst && !(info.burst.calm < info.burst.wild)) wrong.push(`${at}/info.ts: in burst, calm has to be lower than wild`);
    if (!(info.near < info.range)) wrong.push(`${at}/info.ts: near has to be lower than range`); if (info.far > 1) wrong.push(`${at}/info.ts: far has to be 1 or less, because it is a part of the damage`);
    if (!info.sound) wrong.push(`${at}/info.ts has no sound. Choose "heavy".`);
    if (info.rate > 20) wrong.push(`${at}/info.ts: rate can't be more than 20, because a car sends its position only 20 times a second`);
    const none = missing(model, ["plainMount", "mount", "plainGun", "gun", "plainBox", "box"]).map((n) => `${at}/model.ts has no ${n}`); if (none.length) return [...wrong, ...none];
    const mount = new Probe(), gun = new Probe(), box = new Probe(), plain = model.plainGun(), { belt, shells } = model; model.mount(mount); model.gun(gun); model.box(box);
    for (const [n, s] of [["plainMount", state(model.plainMount())], ["plainGun", state(plain)], ["mount", mount.state], ["gun", gun.state], ["plainBox", state(model.plainBox())], ["box", box.state]]) if (s) wrong.push(`${at}/model.ts: ${n} ${s}`);
    if (!plain.col.some((v, i) => i % 4 === 3 && v > 0)) wrong.push(`${at}/model.ts: the barrel can't get red-hot on Low. Give its end paint 1 in plainGun.`);
    if (belt && !(belt.at?.length === 2 && belt.step > 0 && missing(belt, ["plain", "fine"]).length === 0)) wrong.push(`${at}/model.ts: belt needs at (two numbers), step (above 0), plain and fine`);
    else if (belt) { const fine = new Probe(); belt.fine(fine); for (const [n, s] of [["plain", state(belt.plain())], ["fine", fine.state]]) if (s) wrong.push(`${at}/model.ts: ${n} in belt ${s}`); }
    if (shells && !(shells.length === 3 && shells.every(Number.isFinite))) wrong.push(`${at}/model.ts: shells needs three numbers: to the left, up, to the front`);
    const end = Math.max(...plain.pos.filter((_, i) => i % 3 === 2)); if (Math.abs(end - info.barrel) > 0.15) wrong.push(`${at}: the barrel of plainGun ends ${end.toFixed(2)} in front of the joint, but barrel in info.ts is ${info.barrel}. The flash would be in the wrong place.`);
    return wrong;
  }));
});

test("every mode is complete and in the list", async () => {
  const { MODES } = await import("../modes/list"), { WEAPONS } = await import("../weapons/list"), files = readdirSync("modes").filter((f) => f.endsWith(".ts") && f !== "list.ts").map((f) => f.slice(0, -3)), listed = [...readFileSync("modes/list.ts", "utf8").matchAll(/^import \w+ from "\.\/([^"/]+)"; MODES\.push/gm)].map((m) => m[1]);
  report([
    ...files.filter((f) => !listed.includes(f)).map((f) => `modes/${f}.ts is not in modes/list.ts. Add this line at the end of the list:  import ${f} from "./${f}"; MODES.push(${f});`),
    ...listed.flatMap((f, i) => (MODES[i]?.id === f ? [] : [`modes/${f}.ts says  id: "${MODES[i]?.id}"  but the file is called ${f}. They have to be the same.`])),
    ...MODES.flatMap((m) => (["name", "text", "keys", "tip"] as const).filter((n) => !m[n]).map((n) => `modes/${m.id}.ts has no ${n}`)),
    ...MODES.filter((m) => !(["score", "go", "none"] as const).every((n) => m.words?.[n])).map((m) => `modes/${m.id}.ts: words needs score, go and none`),
    ...MODES.filter((m) => m.assists && !m.health).map((m) => `modes/${m.id}.ts has assists but no health. Without health nobody can help.`),
    ...MODES.flatMap(({ id, car, health }) => (!car ? [] : [
      ...(health ? [] : [`modes/${id}.ts has car but no health. Cars can only be destroyed in modes in which zombies have health, too.`]),
      ...(car.health > 0 && car.most > 0 && car.crate >= 0 ? [] : [`modes/${id}.ts: car needs health, most and crate`]), ...(car.repair?.wait >= 0 && car.repair.speed >= 0 && car.repair.to >= 0 && car.repair.to <= 1 ? [] : [`modes/${id}.ts: in car, repair needs wait, speed, and to between 0 and 1`]),
      ...(Array.isArray(car.weak) && car.weak.every((w, i) => w.below > 0 && w.below < (car.weak[i - 1]?.below ?? 1.001) && w.power >= 0.5 && w.power <= 1 && w.pull >= 0 && w.pull <= 0.1) ? [] : [`modes/${id}.ts: in car, every step of weak needs below (smaller than the step before), power from 0.5 to 1 (with less nobody gets away from the zombies) and pull from 0 to 0.1`]),
      ...(car.back?.wait > 0 && car.back.safe >= 0 ? [] : [`modes/${id}.ts: in car, back needs wait and safe`]),
    ])),
    ...MODES.filter((m) => Array.from({ length: MAX_PLAYERS }, (_, i) => [m.zombies(i + 1, false), m.zombies(i + 1, true)]).flat().some((n) => !(n > 0))).map((m) => `modes/${m.id}.ts: zombies has to give a number above 0 for 1 to ${MAX_PLAYERS} players`),
    ...MODES.flatMap((m) => (!m.gun ? [] : [
      ...(WEAPONS.some((w) => w.id === m.gun!.weapon) ? [] : [`modes/${m.id}.ts: there is no weapon "${m.gun.weapon}". Choose one of ${WEAPONS.map((w) => w.id).join(", ")}.`]),
      ...(m.health ? [] : [`modes/${m.id}.ts has a gun but no health. Bullets need health to take away.`]), ...(m.gun.crates >= 0 && m.gun.back > 0 ? [] : [`modes/${m.id}.ts: gun needs crates and back`]),
    ])),
  ]);
  if (MODES[0].id !== "normal") report(["modes/list.ts: Normal has to be the first mode, because a new room starts with it"]);
});

test("the server never loads drawing code", async () => {
  const { metafile } = await build({ entryPoints: ["server/index.ts"], bundle: true, write: false, metafile: true, platform: "node", format: "esm", external: ["ws"], logLevel: "silent" }), files = Object.entries(metafile.inputs);
  report(files.filter(([f]) => /^client\/|\/(model|parts)\.ts$/.test(f)).map(([f]) => `The server would load ${f}, because ${files.filter(([, v]) => v.imports.some((i) => i.path === f)).map(([by]) => by).join(" and ")} imports it. That works only in a browser.`));
});
