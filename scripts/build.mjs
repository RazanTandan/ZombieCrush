import { build } from "esbuild";
import { copyFileSync, mkdirSync } from "node:fs";
mkdirSync("dist/public", { recursive: true });
// The sounds are made by a second program that runs next to the game. It travels inside game.js as text. DEV: the hidden sound test page, not on the public site (Render sets RENDER by itself).
const maker = await build({ entryPoints: ["client/sound/maker.ts"], bundle: true, minify: true, target: "es2022", write: false });
await build({ entryPoints: ["client/main.ts"], bundle: true, minify: true, target: "es2022", define: { MAKER: JSON.stringify(maker.outputFiles[0].text), DEV: String(!process.env.RENDER) }, outfile: "dist/public/game.js" });
await build({ entryPoints: ["server/index.ts"], bundle: true, platform: "node", format: "esm", target: "node22", external: ["ws"], outfile: "dist/server.mjs" });
copyFileSync("client/index.html", "dist/public/index.html");
console.log("Built into dist/");
