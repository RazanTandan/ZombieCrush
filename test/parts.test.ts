// Is every car, every type of zombie, every object and every mode complete, is it in its list, and does no other one use its id? npm test runs this first, so a mistake gets a clear message here instead of a strange error later.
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
    model.plain(plain, rng(1), one); model.detailed(fine, rng(1), one); for (const [n, s] of [["plain", state(plain)], ["detailed", fine.state]]) if (s) wrong.push(`${at}/model.ts: ${n} ${s}`);
    if (!world.props.some((p) => p.type === f)) wrong.push(`${at} stands nowhere on the island. Say where at the end of scatter() in shared/world.ts.`);
    return wrong;
  }));
});

test("every mode is complete and in the list", async () => {
  const { MODES } = await import("../modes/list"), files = readdirSync("modes").filter((f) => f.endsWith(".ts") && f !== "list.ts").map((f) => f.slice(0, -3)), listed = [...readFileSync("modes/list.ts", "utf8").matchAll(/^import \w+ from "\.\/([^"/]+)"; MODES\.push/gm)].map((m) => m[1]);
  report([
    ...files.filter((f) => !listed.includes(f)).map((f) => `modes/${f}.ts is not in modes/list.ts. Add this line at the end of the list:  import ${f} from "./${f}"; MODES.push(${f});`),
    ...listed.flatMap((f, i) => (MODES[i]?.id === f ? [] : [`modes/${f}.ts says  id: "${MODES[i]?.id}"  but the file is called ${f}. They have to be the same.`])),
    ...MODES.flatMap((m) => (["name", "text", "tip"] as const).filter((n) => !m[n]).map((n) => `modes/${m.id}.ts has no ${n}`)),
    ...MODES.filter((m) => Array.from({ length: MAX_PLAYERS }, (_, i) => [m.zombies(i + 1, false), m.zombies(i + 1, true)]).flat().some((n) => !(n > 0))).map((m) => `modes/${m.id}.ts: zombies has to give a number above 0 for 1 to ${MAX_PLAYERS} players`),
  ]);
  if (MODES[0].id !== "normal") report(["modes/list.ts: Normal has to be the first mode, because a new room starts with it"]);
});

test("the server never loads drawing code", async () => {
  const { metafile } = await build({ entryPoints: ["server/index.ts"], bundle: true, write: false, metafile: true, platform: "node", format: "esm", external: ["ws"], logLevel: "silent" }), files = Object.entries(metafile.inputs);
  report(files.filter(([f]) => /^client\/|\/(model|parts)\.ts$/.test(f)).map(([f]) => `The server would load ${f}, because ${files.filter(([, v]) => v.imports.some((i) => i.path === f)).map(([by]) => by).join(" and ")} imports it. That works only in a browser.`));
});
