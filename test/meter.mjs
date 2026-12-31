// Measures the server from outside, so that the game itself has no measuring code. test/load.ts starts the server with it: node --import ./test/meter.mjs dist/server.mjs
// Once a second it prints how long the 20 ticks took, how late they came, and how much of one processor the whole server needed.
const every = globalThis.setInterval, TICK = 50; let took = [], late = [], last = 0, cpu = process.cpuUsage(), since = performance.now();
globalThis.setInterval = (work, ms, ...rest) => every(ms !== TICK ? work : (...a) => {
  const t = performance.now(); if (last) late.push(Math.max(0, t - last - TICK)); last = t; work(...a); took.push(performance.now() - t);
}, ms, ...rest);
every(() => {
  const now = performance.now(), used = process.cpuUsage(cpu), whole = (used.user + used.system) / 1000 / (now - since) * 100; cpu = process.cpuUsage(); since = now;
  console.log("METER " + JSON.stringify({ took, late, cpu: whole, mb: process.memoryUsage().rss / 1048576 })); took = []; late = [];
}, 1000).unref();
