// The web page: sends it to the browsers, and starts the server on the right port. Works the same on Render and on your own PC.
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { connect } from "node:net";
import { fileURLToPath } from "node:url";

const file = (n: string) => readFileSync(fileURLToPath(new URL(`./public/${n}`, import.meta.url)));
const FILES: Record<string, [Buffer, string]> = {
  "/": [file("index.html"), "text/html; charset=utf-8"],
  "/game.js": [file("game.js"), "text/javascript; charset=utf-8"],
};

export const http = createServer((req, res) => {
  const path = (req.url ?? "/").split("?")[0];
  if (path === "/healthz") return void res.writeHead(200).end("ok"); // Render asks this to see if the game is alive
  const f = FILES[path];
  if (!f) return void res.writeHead(404).end("Not found");
  res.writeHead(200, { "content-type": f[1], "cache-control": "no-cache", "x-content-type-options": "nosniff" }).end(f[0]);
});

/** True if another program already answers on this port, on either of localhost's two addresses. */
const taken = async (port: number) => (await Promise.all(["127.0.0.1", "::1"].map((host) => new Promise<boolean>((done) => {
  const s = connect({ port, host }), end = (v: boolean) => { s.destroy(); done(v); };
  s.once("connect", () => end(true)).once("error", () => end(false)).setTimeout(500, () => end(false));
})))).includes(true);

/** Opens the door. Render chooses the port itself. On your own PC it is the first free one from 5757 up. */
export async function open() {
  let port = Number(process.env.PORT) || 0;
  if (!port) { port = 5757; while (port < 5777 && await taken(port)) port++; }
  http.on("error", (e) => { console.error(`Could not start on port ${port}: ${e.message}`); process.exit(1); });
  http.listen(port, () => console.log(`\n  Zombie Crush is running. Open this in your browser:\n\n  http://localhost:${port}\n`));
}
