// Makes the small sound files of the game (sounds/) from the big originals (sounds-raw/, not on GitHub; CREDITS.md says where they come from).
// Only needed after changing something here: node scripts/sounds.mjs [name]. Needs ffmpeg.
// Every group is one MP3 with all its sounds one after the other, and sounds/list.json says where each one begins (at) and how long it is, in seconds. v changes with the file, so browsers never use an old one.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";

const RATE = 32000, RAW = "sounds-raw/", GAP = 0.12; // GAP: seconds between two sounds. For loops it is filled with the loop itself, so it never clicks, however exactly a browser cuts
let seed = 1; const random = () => { seed = (seed * 48271) % 2147483647; return seed / 2147483647; }; // always the same, so the files only change when the recipe does
const ffmpeg = (args, input) => { const r = spawnSync("ffmpeg", ["-v", "error", "-y", ...args], { input, maxBuffer: 1 << 30 }); if (r.status !== 0) throw new Error("ffmpeg: " + (r.stderr ?? r.error)); return r.stdout; };
const floats = (b) => new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length));
/** A piece of a recording, in mono. */
const read = (file, from, to, rate = RATE, filter = "anull") => floats(ffmpeg(["-ss", String(from), "-t", String(to - from), "-i", RAW + file, "-ac", "1", "-af", filter, "-ar", String(rate), "-f", "f32le", "-"]));

// ---------- measuring ----------
function fft(re, im, back = false) {
  const n = re.length; for (let i = 1, j = 0; i < n; i++) { let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } }
  for (let l = 2; l <= n; l <<= 1) { const a = ((back ? 2 : -2) * Math.PI) / l; for (let k = 0; k < l / 2; k++) { const c = Math.cos(a * k), s = Math.sin(a * k); for (let u = k; u < n; u += l) { const v = u + l / 2, r = re[v] * c - im[v] * s, m = re[v] * s + im[v] * c; re[v] = re[u] - r; im[v] = im[u] - m; re[u] += r; im[u] += m; } } }
}
const FFT = 4096, BANDS = Array.from({ length: 34 }, (_, i) => 25 * 2 ** (i / 4));
/** How strong each quarter octave is, in decibels. */
function bands(x) {
  const p = new Float64Array(FFT / 2); let n = 0; for (let a = 0; a + FFT <= Math.max(x.length, FFT); a += FFT / 2, n++) { const re = new Float64Array(FFT), im = new Float64Array(FFT); for (let i = 0; i < FFT; i++) re[i] = (x[a + i] ?? 0) * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / FFT)); fft(re, im); for (let i = 0; i < FFT / 2; i++) p[i] += re[i] ** 2 + im[i] ** 2; }
  return BANDS.map((f) => { const lo = Math.floor((f / 2 ** 0.25) * FFT / RATE), hi = Math.max(lo + 2, Math.ceil(f * 2 ** 0.25 * FFT / RATE)); let s = 0; for (let i = lo; i < hi && i < FFT / 2; i++) s += p[i]; return 10 * Math.log10(s / (hi - lo) / n + 1e-9); });
}
/** How loud people hear it: bass counts less, about 3 kHz counts most (A-weighting, halfway to flat below 200 Hz because headphones play it). */
const ear = (f) => { const a = 20 * Math.log10((12194 ** 2 * f ** 4) / ((f ** 2 + 20.6 ** 2) * Math.sqrt((f ** 2 + 107.7 ** 2) * (f ** 2 + 737.9 ** 2)) * (f ** 2 + 12194 ** 2))) + 2; return a < -10 ? -10 + (a + 10) / 2 : a; };
export const loudness = (x) => { const b = bands(x); return 10 * Math.log10(b.reduce((s, d, i) => s + 10 ** ((d + ear(BANDS[i])) / 10) * BANDS[i], 0) / (FFT / 2) / (FFT / 2)) - 12; };
const scale = (x, db) => x.map((v) => v * 10 ** (db / 20));
/** Bends the tone of a loop towards the wanted strength of each quarter octave, by at most `most` decibels. The loop stays a loop. */
function bend(x, want, most, amount = 1) {
  let n = 1; while (n < x.length) n <<= 1; const has = bands(x), mid = (a) => a.slice(4, 26).reduce((s, v) => s + v, 0) / 22, off = mid(want) - mid(has), g = BANDS.map((_, i) => Math.max(-most, Math.min(most, (want[i] - has[i] - off) * amount)));
  const at = (f) => { const k = Math.max(0, Math.min(BANDS.length - 1.001, 4 * Math.log2(Math.max(f, 1) / 25))), i = Math.floor(k); return 10 ** ((g[i] + (g[i + 1] - g[i]) * (k - i)) / 20); };
  // as a short filter without delay, laid around the loop
  const N = 2048, re = Float64Array.from({ length: N }, (_, i) => at((Math.min(i, N - i) * RATE) / N)), im = new Float64Array(N); fft(re, im, true); const h = Array.from({ length: 1024 }, (_, i) => (re[(i - 512 + N) % N] / N) * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / 1024)));
  return Float32Array.from(x, (_, i) => { let s = 0; for (let j = 0; j < 1024; j++) s += h[j] * x[(i - j + 512 + 2 * x.length) % x.length]; return s; });
}

// ---------- engines ----------
/** How many explosions a second the engine makes, every 20 ms. A path that changes slowly, along the speeds at which the sound repeats itself best. */
function follow(file, from, to, lo, hi) {
  const R = 4000, pad = 0.3, low = read(file, from - pad, to + pad, R, "highpass=f=18,lowpass=f=260"), hard = read(file, from - pad, to + pad, 16000, "highpass=f=700,lowpass=f=5000"), env = new Float32Array(low.length);
  for (let i = 0, m = 0; i < env.length; i++) { let s = 0; for (let j = 0; j < 4; j++) s += Math.abs(hard[i * 4 + j] ?? 0); m += (s - m) * 0.01; env[i] = s - m; }
  const same = (x, a, n, lag) => { let s = 0, p = 1e-12, q = 1e-12; for (let i = Math.max(0, a); i < a + n && i + lag < x.length; i++) { s += x[i] * x[i + lag]; p += x[i] ** 2; q += x[i + lag] ** 2; } return s / Math.sqrt(p * q); };
  const lags = []; for (let h = lo; h <= hi; h *= 1.015) lags.push(R / h); const T = Math.round((to - from) / 0.02), n = Math.round(R * 0.13), cost = [], back = [];
  for (let k = 0; k < T; k++) {
    const a = Math.round((pad + k * 0.02) * R - n / 2), s = lags.map((l) => { const i = Math.round(l); return 0.6 * same(low, a - i, n + i, i) + 0.4 * same(env, a - i, n + i, i) + 0.35 * same(low, a - i, n + i, 2 * i); }), c = [], b = [];
    for (let i = 0; i < lags.length; i++) { let best = k ? -1e9 : 0, w = i; if (k) for (let d = -5; d <= 5; d++) { const v = cost[k - 1][i + d]; if (v !== undefined && v - 0.012 * d * d > best) { best = v - 0.012 * d * d; w = i + d; } } c.push(best + s[i]); b.push(w); } cost.push(c); back.push(b);
  }
  let i = cost[T - 1].indexOf(Math.max(...cost[T - 1])); const out = []; for (let k = T - 1; k >= 0; k--) { out[k] = R / lags[i]; i = back[k][i]; } return out;
}
/** Every single explosion in a recording: where it is, how fast the engine turns there, and whether it speeds up (1), falls back (-1) or neither (0). */
function beats({ file, from, to, lo, hi }) {
  const hz = follow(file, from, to, lo, hi), x = read(file, from, to), at = (t) => hz[Math.max(0, Math.min(hz.length - 1, Math.round(t / 0.02)))], list = [];
  for (let t = 0.05; t < to - from - 0.1; t += 1 / at(t)) { const rise = Math.log(at(t + 0.08) / at(t - 0.08)) / 0.16; list.push({ i: Math.round(t * RATE), hz: at(t), way: rise > 0.35 ? 1 : rise < -0.35 ? -1 : 0 }); }
  return { x, list };
}
/** Finds the same moment in every explosion: moves each one to where it looks most like the average of all. Without this they fall out of step, and a fast engine only rumbles instead of getting higher. */
function line(x, list, starts) {
  const use = [...new Set(starts.flatMap((i) => [i, i + 1, i + 2, i + 3]))].map((i) => list[i]), N = Math.round(RATE / Math.max(...use.map((b) => b.hz)) / 2); let mean; for (const b of use) b.move = 0;
  for (let round = 0; round < 6; round++) {
    mean = new Float64Array(2 * N); for (const b of use) { let p = 1e-9; for (let i = -N; i < N; i += 4) p += x[b.i + b.move + i] ** 2; p = Math.sqrt(p); for (let i = -N; i < N; i++) mean[i + N] += (x[b.i + b.move + i] ?? 0) / p; }
    for (const b of use) { const far = Math.round((RATE / b.hz) * 0.5); let best = -1e9, move = 0; for (let m = -far; m <= far; m += 2) { let s = 0, p = 1e-9; for (let i = -N; i < N; i += 4) { const v = x[b.i + m + i] ?? 0; s += v * mean[i + N]; p += v * v; } s /= Math.sqrt(p); if (s > best) { best = s; move = m; } } b.move = move; }
  }
}
/**
 * A loop of an engine at one steady speed, put together from single explosions of the recording. It keeps the engine's own voice at every speed, unlike playing a recording faster.
 * four in a row stay together, because every cylinder sounds a little different. good: which explosions fit.
 */
function pieces({ x, list }, hz, seconds, good, sharp = 1) {
  const turns = Math.round((seconds * hz) / 4) * 4, L = Math.round((turns / hz) * RATE), out = new Float32Array(L), sum = new Float32Array(L), starts = list.map((b, i) => i).filter((i) => list[i + 3] && [0, 1, 2, 3].every((k) => good(list[i + k]))); if (starts.length < 3) throw new Error(`only ${starts.length} good places for ${hz} explosions a second`);
  line(x, list, starts); let run = 0, last = []; const wrap = (i) => ((i % L) + L) % L;
  for (let n = 0; n < turns; n++) {
    if (n % 4 === 0) { do run = starts[Math.floor(random() * starts.length)]; while (last.includes(run) && starts.length > last.length); last = [run, ...last].slice(0, Math.min(6, starts.length >> 1)); }
    const b = list[run + (n % 4)], own = RATE / b.hz, gap = RATE / hz, half = Math.min(own, gap * 1.5), to = Math.round((n + (random() - 0.5) * 0.02) * gap), get = (i) => { const p = b.i + b.move + i * sharp, j = Math.floor(p), k = p - j; return (x[j] ?? 0) * (1 - k) + (x[j + 1] ?? 0) * k; };
    const loud = 1 + (random() - 0.5) * 0.08; for (let i = -Math.round(half); i <= half; i++) { const w = 0.5 + 0.5 * Math.cos((Math.PI * i) / half), j = wrap(to + i); out[j] += get(i) * w * loud; sum[j] += w; }
  }
  return out.map((v, i) => v / Math.max(0.3, sum[i]));
}
/** Turns a loop so that it begins exactly on a beat. All loops of an engine then beat together, and blending two of them never sounds like two engines. */
function onBeat(x, hz) { let c = 0, s = 0; for (let i = 0; i < x.length; i++) { const a = (2 * Math.PI * hz * i) / RATE; c += x[i] * Math.cos(a); s += x[i] * Math.sin(a); } const move = Math.round((((Math.atan2(s, c) / (2 * Math.PI) + 1) % 1) / hz) * RATE); return x.map((_, i) => x[(i + move) % x.length]); }

// ---------- the recipes ----------
const LOUD = -23; // every loop gets this loudness; how loud it is played is decided in client/sound/ears.ts
/** Gives back the sounds of a group: { name, x, loop, hz }. hz: explosions a second, for engines. */
const RECIPES = {
  hilux() {
    // 23.7 to 33.6 s: idling, and four times up and down again. Before and after that people talk and doors close.
    const src = beats({ file: "hilux.wav", from: 23.7, to: 33.6, lo: 18, hi: 75 }), out = [], add = (name, hz, x) => out.push({ name, hz, x: onBeat(scale(x, LOUD - loudness(x)), hz), loop: true });
    add("idle", 24.3, pieces(src, 24.3, 6, (b) => !b.way && b.hz > 22.5 && b.hz < 26));
    // The real engine only went up to 59 explosions a second (1,770 rpm). For more, its fastest ones are set closer together and made a little higher.
    for (const [hz, lo, hi, sharp] of [[38, 28, 46, 1], [56, 44, 60, 1], [82, 48, 60, 1], [116, 48, 60, 1.16]]) for (const gas of [true, false]) {
      const x = pieces(src, hz, gas ? 4.5 : 3.5, (b) => b.hz > lo && b.hz < hi && (hz > 70 ? gas ? b.way >= 0 : true : gas ? b.way > 0 || b.hz > 50 && !b.way : b.way < 0), sharp), tone = bands(x), k = scale(x, -14 - loudness(x));
      // Working hard it growls: pressed together, with less of the very low hum. Rolling along it is duller.
      add(gas ? "on" : "off", hz, gas ? bend(k.map((v) => Math.tanh(2.2 * v) / 2.2), tone.map((d, i) => d + (BANDS[i] > 90 ? 3 : 0)), 8) : bend(k, tone.map((d, i) => d - 7 * Math.max(0, Math.min(1, Math.log2(BANDS[i] / 500) / 2))), 8));
    }
    return out;
  },
};

// ---------- writing ----------
if (process.argv[1]?.endsWith("sounds.mjs")) {
  mkdirSync("sounds", { recursive: true }); const LIST = "sounds/list.json", all = existsSync(LIST) ? JSON.parse(readFileSync(LIST, "utf8")) : {};
  for (const [name, recipe] of Object.entries(RECIPES)) {
    if (process.argv[2] && process.argv[2] !== name) continue; seed = 1; const gap = Math.round(GAP * RATE), parts = [], list = []; let at = 0;
    for (const { x, loop, ...s } of recipe()) {
      const peak = x.reduce((m, v) => Math.max(m, Math.abs(v)), 0); if (peak > 0.98) console.log(`  ${s.name} ${s.hz ?? ""}: highest value ${peak.toFixed(2)}, pressed`); const y = peak > 0.98 ? x.map((v) => Math.sign(v) * (Math.abs(v) < 0.7 ? Math.abs(v) : 0.7 + 0.28 * Math.tanh((Math.abs(v) - 0.7) / 0.28))) : x;
      parts.push(Float32Array.from({ length: y.length + 2 * gap }, (_, i) => (loop ? y[(((i - gap) % y.length) + y.length) % y.length] : y[i - gap] ?? 0))); list.push({ ...s, at: +((at + gap) / RATE).toFixed(6), long: +(y.length / RATE).toFixed(6) }); at += y.length + 2 * gap;
    }
    const pcm = new Float32Array(at); let o = 0; for (const p of parts) { pcm.set(p, o); o += p.length; }
    ffmpeg(["-f", "f32le", "-ar", String(RATE), "-ac", "1", "-i", "-", "-c:a", "libmp3lame", "-b:a", "64k", "-map_metadata", "-1", `sounds/${name}.mp3`], Buffer.from(pcm.buffer)); all[name] = { v: createHash("sha1").update(readFileSync(`sounds/${name}.mp3`)).digest("hex").slice(0, 8), sounds: list };
    console.log(`${name}: ${list.length} sounds, ${(at / RATE).toFixed(1)} s, ${(readFileSync(`sounds/${name}.mp3`).length / 1024).toFixed(0)} KB`);
  }
  writeFileSync(LIST, "{\n" + Object.entries(all).map(([n, { v, sounds }]) => `  "${n}": { "v": "${v}", "sounds": [\n${sounds.map((s) => "    " + JSON.stringify(s)).join(",\n")}\n  ] }`).join(",\n") + "\n}\n");
}
