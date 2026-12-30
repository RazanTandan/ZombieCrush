import { build } from "esbuild";
import { copyFileSync, mkdirSync } from "node:fs";
mkdirSync("dist/public", { recursive: true });
await build({ entryPoints: ["client/main.ts"], bundle: true, minify: true, target: "es2022", outfile: "dist/public/game.js" });
await build({ entryPoints: ["server/index.ts"], bundle: true, platform: "node", format: "esm", target: "node22", external: ["ws"], outfile: "dist/server.mjs" });
copyFileSync("client/index.html", "dist/public/index.html");
console.log("Built into dist/");
