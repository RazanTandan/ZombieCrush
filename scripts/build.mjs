import { build } from "esbuild";
import { copyFileSync, mkdirSync, readdirSync, rmSync } from "node:fs";
rmSync("dist/public/sounds", { recursive: true, force: true }); mkdirSync("dist/public/sounds", { recursive: true });
// The sounds that are not files yet are made by a second program that runs next to the game. It travels inside game.js as text. DEV: the hidden sound test page, not on the public site (Render sets RENDER by itself).
const maker = await build({ entryPoints: ["client/sound/maker.ts"], bundle: true, minify: true, target: "es2022", write: false });
await build({ entryPoints: ["client/main.ts"], bundle: true, minify: true, target: "es2022", define: { MAKER: JSON.stringify(maker.outputFiles[0].text), DEV: String(!process.env.RENDER) }, outfile: "dist/public/game.js" });
await build({ entryPoints: ["server/index.ts"], bundle: true, platform: "node", format: "esm", target: "node22", external: ["ws"], outfile: "dist/server.mjs" });
copyFileSync("client/index.html", "dist/public/index.html");
for (const f of readdirSync("sounds")) if (f.endsWith(".mp3")) copyFileSync(`sounds/${f}`, `dist/public/sounds/${f}`);
console.log("Built into dist/");
