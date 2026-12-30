// Runs next to the game in its own thread and makes all sounds, so the picture never waits for them. The build puts it into game.js as text.
import { make, NAMES, RECIPES, type Recipe } from "./recipes";
for (const name of NAMES) { const r: Recipe = RECIPES[name]; for (let version = 0; version < r.many; version++) { const w = make(name, version); postMessage({ name, version, loop: !!r.loop, w }, { transfer: [w.buffer] }); } }
postMessage(null);
