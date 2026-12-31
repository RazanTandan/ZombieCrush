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
/** Straight lines through points [x, y]. */
const along = (p, x) => { let i = 1; while (i < p.length - 1 && x > p[i][0]) i++; const [[a, u], [b, v]] = [p[i - 1], p[i]]; return u + (v - u) * Math.max(0, Math.min(1, (x - a) / (b - a))); };
/** How many explosions a second the engine makes, every 20 ms. A path that changes slowly, along the speeds at which the sound repeats itself best. about: roughly how fast it is [seconds, explosions], where the recording is too noisy to find out alone. */
function follow(file, from, to, lo, hi, about) {
  const R = 4000, pad = 0.3, low = read(file, from - pad, to + pad, R, "highpass=f=18,lowpass=f=260"), hard = read(file, from - pad, to + pad, 16000, "highpass=f=700,lowpass=f=5000"), env = new Float32Array(low.length);
  for (let i = 0, m = 0; i < env.length; i++) { let s = 0; for (let j = 0; j < 4; j++) s += Math.abs(hard[i * 4 + j] ?? 0); m += (s - m) * 0.01; env[i] = s - m; }
  const same = (x, a, n, lag) => { let s = 0, p = 1e-12, q = 1e-12; for (let i = Math.max(0, a); i < a + n && i + lag < x.length; i++) { s += x[i] * x[i + lag]; p += x[i] ** 2; q += x[i + lag] ** 2; } return s / Math.sqrt(p * q); };
  const lags = []; for (let h = lo; h <= hi; h *= 1.015) lags.push(R / h); const T = Math.round((to - from) / 0.02), n = Math.round(R * 0.13), cost = [], back = [];
  for (let k = 0; k < T; k++) {
    const a = Math.round((pad + k * 0.02) * R - n / 2), s = lags.map((l) => { const i = Math.round(l); return 0.6 * same(low, a - i, n + i, i) + 0.4 * same(env, a - i, n + i, i) + 0.35 * same(low, a - i, n + i, 2 * i) - (about && Math.abs(Math.log(R / l / along(about, from + k * 0.02))) > 0.07 ? 2 : 0); }), c = [], b = [];
    for (let i = 0; i < lags.length; i++) { let best = k ? -1e9 : 0, w = i; if (k) for (let d = -5; d <= 5; d++) { const v = cost[k - 1][i + d]; if (v !== undefined && v - 0.012 * d * d > best) { best = v - 0.012 * d * d; w = i + d; } } c.push(best + s[i]); b.push(w); } cost.push(c); back.push(b);
  }
  let i = cost[T - 1].indexOf(Math.max(...cost[T - 1])); const out = []; for (let k = T - 1; k >= 0; k--) { out[k] = R / lags[i]; i = back[k][i]; } return out;
}
/** Every single explosion in a recording: where it is, how fast the engine turns there, and whether it speeds up (1), falls back (-1) or neither (0). */
function beats({ file, from, to, lo, hi, about, filter }) {
  const hz = follow(file, from, to, lo, hi, about), x = read(file, from, to, RATE, filter), at = (t) => hz[Math.max(0, Math.min(hz.length - 1, Math.round(t / 0.02)))], list = [];
  for (let t = 0.05; t < to - from - 0.1; t += 1 / at(t)) { const rise = Math.log(at(t + 0.08) / at(t - 0.08)) / 0.16; list.push({ i: Math.round(t * RATE), hz: at(t), way: rise > 0.35 ? 1 : rise < -0.35 ? -1 : 0 }); }
  return { x, list };
}
/** Several parts of a recording as one. Explosions from two parts never follow each other. */
function parts(all) { const x = new Float32Array(all.reduce((s, p) => s + p.x.length, 0)), list = []; let o = 0; for (const p of all) { x.set(p.x, o); for (const b of p.list) list.push({ ...b, i: b.i + o }); list.push({ i: o, hz: 0, way: 0 }); o += p.x.length; } return { x, list }; }
/** Finds the same moment in every explosion: moves each one to where it looks most like the average of all. Without this they fall out of step, and a fast engine only rumbles instead of getting higher. */
function line(x, list, starts, row) {
  const use = [...new Set(starts.flatMap((i) => Array.from({ length: row }, (_, k) => i + k)))].map((i) => list[i]), N = Math.round(RATE / Math.max(...use.map((b) => b.hz)) / 2); let mean; for (const b of use) b.move = 0;
  for (let round = 0; round < 6; round++) {
    mean = new Float64Array(2 * N); for (const b of use) { let p = 1e-9; for (let i = -N; i < N; i += 4) p += x[b.i + b.move + i] ** 2; p = Math.sqrt(p); for (let i = -N; i < N; i++) mean[i + N] += (x[b.i + b.move + i] ?? 0) / p; }
    for (const b of use) { const far = Math.round((RATE / b.hz) * 0.5); let best = -1e9, move = 0; for (let m = -far; m <= far; m += 2) { let s = 0, p = 1e-9; for (let i = -N; i < N; i += 4) { const v = x[b.i + m + i] ?? 0; s += v * mean[i + N]; p += v * v; } s /= Math.sqrt(p); if (s > best) { best = s; move = m; } } b.move = move; }
  }
}
/**
 * A loop of an engine at one steady speed, put together from single explosions of the recording. It keeps the engine's own voice at every speed, unlike playing a recording faster.
 * As many in a row as the engine has cylinders stay together (row), because each sounds a little different. good: which explosions fit. sharp: how much higher they are played.
 */
function pieces({ x, list }, hz, seconds, good, sharp = 1, row = 4) {
  const turns = Math.round((seconds * hz) / row) * row, L = Math.round((turns / hz) * RATE), out = new Float32Array(L), sum = new Float32Array(L), starts = list.map((b, i) => i).filter((i) => list[i + row - 1] && list.slice(i, i + row).every((b) => b.hz && good(b))); if (starts.length < 3) throw new Error(`only ${starts.length} good places for ${hz} explosions a second`);
  line(x, list, starts, row); let run = 0, last = []; const wrap = (i) => ((i % L) + L) % L;
  for (let n = 0; n < turns; n++) {
    if (n % row === 0) { do run = starts[Math.floor(random() * starts.length)]; while (last.includes(run) && starts.length > last.length); last = [run, ...last].slice(0, Math.min(6, starts.length >> 1)); }
    const b = list[run + (n % row)], own = RATE / b.hz, gap = RATE / hz, half = Math.min(own, gap * 1.5), to = Math.round((n + (random() - 0.5) * 0.02) * gap), get = (i) => { const p = b.i + b.move + i * sharp, j = Math.floor(p), k = p - j; return (x[j] ?? 0) * (1 - k) + (x[j + 1] ?? 0) * k; };
    const loud = 1 + (random() - 0.5) * 0.08; for (let i = -Math.round(half); i <= half; i++) { const w = 0.5 + 0.5 * Math.cos((Math.PI * i) / half), j = wrap(to + i); out[j] += get(i) * w * loud; sum[j] += w; }
  }
  return out.map((v, i) => v / Math.max(0.3, sum[i]));
}
/** Working hard an engine growls: pressed together, with less of the very low hum. Rolling along it is duller. */
const pull = (x, drive = 2.2) => bend(scale(x, -14 - loudness(x)).map((v) => Math.tanh(drive * v) / drive), bands(x).map((d, i) => d + (BANDS[i] > 90 ? 3 : 0)), 8);
const roll = (x) => bend(scale(x, -14 - loudness(x)), bands(x).map((d, i) => d - 7 * Math.max(0, Math.min(1, Math.log2(BANDS[i] / 500) / 2))), 8);
/** The whine of an electric motor at one steady pitch. line: how high it is in the recording [seconds, Hz]. The recording is played faster and slower until the whine stands still, then short pieces of it are laid over each other, always in step. */
function whine(file, line, hz, seconds) {
  const from = line[0][0], to = line.at(-1)[0], x = read(file, from, to), flat = [], at = []; for (let p = 0; p < x.length - 2; p += hz / along(line, from + p / RATE)) { const j = Math.floor(p); flat.push(x[j] + (x[j + 1] - x[j]) * (p - j)); at.push(p); }
  // where the whine is in its swing, every 5 ms: the line above is only good to a few Hz
  const step = 160, turn = []; for (let a = 0; a + 1280 <= flat.length; a += step) { let best = 0, w = 0; for (let k = -12; k <= 12; k++) { const h = hz * (1 + k * 0.004); let c = 0, s = 0; for (let i = 0; i < 1280; i++) { const e = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / 1280), u = (2 * Math.PI * h * (i - 640)) / RATE; c += flat[a + i] * e * Math.cos(u); s += flat[a + i] * e * Math.sin(u); } if (c * c + s * s > best) { best = c * c + s * s; w = Math.atan2(s, c); } } turn.push({ mid: a + 640, w, loud: best }); }
  const L = Math.round((Math.round(seconds * hz) / hz) * RATE), out = new Float32Array(L), sum = new Float32Array(L), N = 3200, wrap = (i) => ((i % L) + L) % L, usable = turn.filter((q) => q.mid > N && q.mid < flat.length - N), strong = usable.map((q) => q.loud).sort((a, b) => b - a)[usable.length >> 1], good = usable.filter((q) => q.loud >= strong); let last = [];
  for (let n = 0; n < Math.round(L / 1600); n++) {
    let q; do q = good[Math.floor(random() * good.length)]; while (last.some((l) => Math.abs(l - q.mid) < 800) && good.length > 40); last = [q.mid, ...last].slice(0, 3);
    const to = Math.round((n * L) / Math.round(L / 1600)), want = ((to * hz) / RATE) % 1, move = Math.round((((want * 2 * Math.PI + q.w) / (2 * Math.PI)) % 1) * RATE / hz); // so that its swing fits the one of the loop
    for (let i = -N; i < N; i++) { const e = 0.5 + 0.5 * Math.cos((Math.PI * i) / N), j = wrap(to + i); out[j] += (flat[q.mid + i + move] ?? 0) * e; sum[j] += e; }
  }
  return out.map((v, i) => v / Math.max(0.3, sum[i]));
}
/** Brings the tone of all loops halfway to their average, so the engine doesn't change its voice from one speed to the next. Below its own lowest tone there is only road and wind: that goes. */
const alike = (all) => { const tone = all.map(({ x }) => bands(x)).map((b) => { const m = b.slice(4, 26).reduce((s, v) => s + v, 0) / 22; return b.map((d) => d - m); }), mean = BANDS.map((_, i) => tone.reduce((s, b) => s + b[i], 0) / all.length); return all.map((l) => ({ ...l, x: bend(l.x, tone[all.indexOf(l)].map((d, i) => (BANDS[i] < l.hz * 0.45 ? d - 14 : d + (mean[i] - d) * 0.55)), 14) })); };
/** Turns a loop so that it begins exactly on a beat. All loops of an engine then beat together, and blending two of them never sounds like two engines. */
function onBeat(x, hz) { let c = 0, s = 0; for (let i = 0; i < x.length; i++) { const a = (2 * Math.PI * hz * i) / RATE; c += x[i] * Math.cos(a); s += x[i] * Math.sin(a); } const move = Math.round((((Math.atan2(s, c) / (2 * Math.PI) + 1) % 1) / hz) * RATE); return x.map((_, i) => x[(i + move) % x.length]); }

// ---------- voices ----------
/** The loudness of the loudest 0.4 seconds: that is what people notice of a short sound. */
const loudest = (x) => { const n = 0.4 * RATE; let most = -99; for (let a = 0; a === 0 || a + n <= x.length; a += n / 4) most = Math.max(most, loudness(Float32Array.from({ length: Math.max(n, FFT) }, (_, i) => x[a + i] ?? 0))); return most; };
/** One voice out of a recording. rate: below 1 is lower and slower. seconds: not longer than this. It starts and ends softly. up: seconds until it is at full loudness, short for a click of metal. drive: rougher, and easier to hear on small speakers. */
function voice(file, from, to, { rate = 1, seconds = 9, drive = 0, low = 60, up = 0.025 } = {}) {
  let x = read(file, Math.max(0, from - 0.05), to + 0.15, Math.round(RATE / rate), `highpass=f=${low / rate},lowpass=f=${9000 / rate}`); const n = 320, e = []; for (let i = 0; i + n <= x.length; i += n) e.push(Math.sqrt(x.subarray(i, i + n).reduce((s, v) => s + v * v, 0) / n));
  const lim = Math.max(...e) * 0.05, a = Math.max(0, e.findIndex((v) => v > lim) - 1) * n, b = Math.min(x.length, (e.findLastIndex((v) => v > lim) + 2) * n, a + Math.round(seconds * RATE)); x = x.slice(a, b);
  if (drive) { x = scale(x, -14 - loudest(x)).map((v) => Math.tanh(drive * v) / drive); } const down = Math.min(0.3 * RATE, x.length * 0.35);
  x = x.map((v, i) => v * Math.min(1, i / (up * RATE)) * (0.5 - 0.5 * Math.cos(Math.PI * Math.min(1, (x.length - i) / down)))); return scale(x, LOUD - loudest(x));
}

// ---------- the recipes ----------
const LOUD = -23; // every loop gets this loudness; how loud it is played is decided in client/sound/ears.ts
const adder = (out, asIs) => (name, hz, x) => { x = scale(x, LOUD - loudness(x)); out.push({ name, hz, x: asIs ? x : onBeat(x, hz), loop: true }); };
/** Only the whine and its relatives stand out of an electric motor, above a soft hum. The rest of the recording is wind and road. */
const tame = (x, hz) => { const has = bands(x), low = Math.max(...has.filter((_, i) => BANDS[i] > 90 && BANDS[i] < 300)); const at = has[Math.round(4 * Math.log2(hz / 25))]; return bend(x, BANDS.map((f, i) => (f < 80 ? at - 14 : f < 320 ? at - 4 + (has[i] - low) * 0.5 : Math.abs(Math.log2(f / hz)) < 0.3 ? at : at - 9 - 4 * Math.abs(Math.log2(f / hz)))), 40); };
/** Gives back the sounds of a group: { name, x, loop, hz }. hz: explosions a second, for engines. */
const RECIPES = {
  hilux() {
    // 23.7 to 33.6 s: idling, and four times up and down again. Before and after that people talk and doors close.
    const src = beats({ file: "hilux.wav", from: 23.7, to: 33.6, lo: 18, hi: 75 }), out = [], add = adder(out);
    add("idle", 24.3, pieces(src, 24.3, 6, (b) => !b.way && b.hz > 22.5 && b.hz < 26));
    // The real engine only went up to 59 explosions a second (1,770 rpm). For more, its fastest ones are set closer together and made a little higher.
    for (const [hz, lo, hi, sharp] of [[38, 28, 46, 1], [56, 44, 60, 1], [82, 48, 60, 1], [116, 48, 60, 1.16]]) for (const gas of [true, false]) {
      const x = pieces(src, hz, gas ? 4.5 : 3.5, (b) => b.hz > lo && b.hz < hi && (hz > 70 ? gas ? b.way >= 0 : true : gas ? b.way > 0 || b.hz > 50 && !b.way : b.way < 0), sharp);
      add(gas ? "on" : "off", hz, gas ? pull(x) : roll(x));
    }
    return out;
  },
  buggy() {
    // An old VW Beetle from inside: idling, revving once, driving off, first and second gear, letting go of the gas, and a second start.
    const part = (about, filter = "highpass=f=38") => beats({ file: "buggy.wav", from: about[0][0], to: about.at(-1)[0], lo: 24, hi: 115, about, filter });
    const still = parts([part([[55.2, 27.6], [60.6, 28.2]]), part([[65.2, 28.4], [68.8, 28.2]])]), out = [], add = adder(out);
    const drive = parts([part([[22.2, 43], [23, 50], [24, 66], [25, 79], [26, 93]]), part([[27, 48], [27.8, 55], [28.8, 65], [29.8, 79], [31.2, 103]]), part([[32.8, 63], [34.1, 73], [35.6, 81], [37.1, 87], [38.1, 86], [40.6, 82], [43, 77]]), part([[75.1, 52], [76, 67], [77, 84], [78, 98]])]);
    add("idle", 28, pieces(still, 28, 6, () => true));
    // Its fastest is 104 explosions a second (3,100 rpm). Above that they are set closer together.
    const loops = []; for (const [hz, lo, hi, sharp] of [[46, 40, 58, 1], [73, 60, 86, 1], [112, 82, 106, 1.04], [168, 86, 106, 1.2]]) for (const gas of [true, false]) loops.push({ hz, gas, x: pieces(drive, hz, gas ? 4.5 : 3.5, (b) => b.hz > lo && b.hz < hi && (gas ? b.way >= 0 : hz === 73 ? b.way <= 0 : true), sharp) });
    for (const { hz, gas, x } of alike(loops)) add(gas ? "on" : "off", hz, gas ? pull(x, 3) : roll(x));
    return out;
  },
  truck() {
    // A six-cylinder truck diesel, only idling. For driving, its explosions are set closer together, with the deeper-played ones of the revving Hilux under them: a cold idle alone would only rattle faster.
    const still = beats({ file: "dusti.flac", from: 0.4, to: 8, lo: 29, hi: 33, about: [[0.4, 30.93], [8, 30.93]] }), other = beats({ file: "hilux.wav", from: 23.7, to: 33.6, lo: 18, hi: 75 }), out = [], add = adder(out);
    const both = (a, b, hz, db) => { a = onBeat(a, hz); b = onBeat(b, hz); const k = 10 ** ((loudness(a) - loudness(b) + db) / 20); return a.map((v, i) => v + b[i % b.length] * k); };
    add("idle", 30.9, both(pieces(still, 30.9, 6, () => true, 0.92, 6), pieces(other, 30.9, 6, (b) => !b.way && b.hz > 22.5 && b.hz < 26, 0.8, 6), 30.9, -1));
    const loops = []; for (const [hz, lo, hi, high] of [[46, 34, 52, 0.94], [70, 48, 60, 1], [106, 48, 60, 1.08]]) for (const gas of [true, false]) {
      const s = gas ? 4.5 : 3.5; loops.push({ hz, gas, x: both(pieces(still, hz, s, () => true, high, 6), pieces(other, hz, s, (b) => b.hz > lo && b.hz < hi && (gas ? b.way >= 0 : hz > 60 || b.way <= 0), 0.76 * high, 6), hz, 1) });
    }
    for (const { hz, gas, x } of alike(loops)) add(gas ? "on" : "off", hz, gas ? pull(x, 2.6) : roll(x));
    return out;
  },
  v8() {
    // Not a recording: Ghost's own engine out of Engine Sound Synth. scripts/v8.ts plays it into sounds-raw/v8/, one second before the loop and half a second after it.
    const out = [], add = adder(out, true), loops = []; // asIs: every loop already begins with the first cylinder, so the uneven beat of all of them fits together
    for (const [name, hz, seconds] of [["idle", 48, 6], ...[78, 128, 210, 340].flatMap((h) => [["on", h, 4.5], ["off", h, 3.5]])]) {
      const x = floats(readFileSync(`${RAW}v8/${name}-${hz}.f32`)), cycle = (8 / hz) * RATE, from = Math.round(Math.ceil(RATE / cycle) * cycle), L = Math.round(Math.round((seconds * RATE) / cycle) * cycle), soft = 0.15 * RATE;
      loops.push({ name, hz, x: x.slice(from, from + L).map((v, i) => { if (i >= soft) return v; const k = (i / soft) * 1.5708; return v * Math.sin(k) + x[from + L + i] * Math.cos(k); }) });
    }
    for (const { name, hz, x } of loops) add(name, hz, name === "on" ? pull(x, 3) : name === "off" ? roll(x) : pull(x, 1.8)); // idling too: more of what small laptop speakers can play
    return out;
  },
  electric() {
    // A Tesla at full power for five seconds: the whine of the motor climbs from 400 to 2,700 Hz above a low hum.
    const out = [], add = adder(out, true), low = [[0.1, 402], [0.4, 617], [0.7, 844], [1, 1080], [1.3, 1260]], high = [[2, 1560], [2.5, 1840], [3.1, 2185], [3.4, 2316], [4, 2520], [4.6, 2700]];
    for (const [hz, line] of [[430, low], [860, low], [1500, high]]) { const x = whine("saku ko gadi.wav", line, hz, 5); add("whine", hz, tame(x, hz)); }
    return out;
  },
  zombies() {
    const GROWLS = "769200__xfrtrex__zombie-growls.mp3", SCREAMS = "235797__indieground__mix-of-zombie-groans-screams.mp3", MOANS = "732390__toxicfilmzsrsounds__zombie-vocals-2.wav", MONSTER = "620563__jsilversound__monster-roars-snarls-grunts-breaths.wav", out = [];
    const all = (name, o, list) => list.forEach(([file, from, to]) => out.push({ name, x: voice(file, from, to, o) }));
    // Walkers: slow, low groans. Runners: sharp screeches. The giant: very deep roars.
    all("groan", { rate: 0.86 }, [[GROWLS, 5, 6.4], [GROWLS, 8.8, 10.14], [GROWLS, 11.86, 13.16], [GROWLS, 18.9, 19.84], [GROWLS, 21.4, 22.86], [GROWLS, 28.62, 29.98], [MOANS, 7.36, 9.56], [MOANS, 13.06, 15.48], [MOANS, 15.74, 17.8]]);
    all("screech", { rate: 1.12, low: 180 }, [[SCREAMS, 5.92, 6.62], [SCREAMS, 10.48, 11.52], [SCREAMS, 12.74, 13.92], [SCREAMS, 14.22, 15.86], [SCREAMS, 19.7, 21.3], [SCREAMS, 21.3, 22.84], [SCREAMS, 23.2, 25], [SCREAMS, 7, 9.24]]);
    all("roar", { rate: 0.8, drive: 3, low: 35 }, [[MONSTER, 0.02, 3.18], [MONSTER, 3.62, 6.86], [MONSTER, 7.28, 11.2], [MONSTER, 11.72, 14.06], [MONSTER, 14.36, 17.26], [MONSTER, 43.44, 45.62], [MONSTER, 46.04, 49.42]]);
    // The moment a zombie is crushed: always shorter than a second.
    all("walker", { rate: 0.92, seconds: 0.85 }, [[GROWLS, 0.62, 1.14], [GROWLS, 14.52, 15.52], [GROWLS, 24.06, 25], [GROWLS, 26.22, 27.44], [MOANS, 1.88, 2.68], [MOANS, 6.68, 7.2], [SCREAMS, 9.5, 10.26]]);
    all("runner", { rate: 1.12, seconds: 0.7, low: 180 }, [[SCREAMS, 11.76, 12.42], [SCREAMS, 27.88, 28.24], [SCREAMS, 29.08, 30.58], [SCREAMS, 32.22, 32.82], [MOANS, 12.4, 12.9], [MOANS, 18.02, 18.82]]);
    all("giant", { rate: 0.85, seconds: 0.95, drive: 2.2, low: 35 }, [[MONSTER, 38.7, 39.74], [MONSTER, 42.44, 43.02], [MONSTER, 67.22, 67.64], [MONSTER, 93.18, 94.18], [MONSTER, 94.66, 95.6], [MONSTER, 96.04, 96.94]]);
    return out;
  },
  heavy() {
    // A real .50 machine gun, two long bursts. It fires about every 0.11 s, so each shot in there is only alone for that long. After that comes the real echo from the end of the first burst. In the game a new shot begins every 0.1 s, so the echoes lie over each other as in the recording.
    const BURSTS = "249146__klangfabrik__50-cal-machine-gun.wav", ONE = "668071__ajhartman42295__50-cal-shot.wav", LOADING = "881369__serutonin-deprivd__an-m60-machine-gun-being-fully-reloaded-with-the-chain-being-replaced-and-top-clamped-shut-one-take.wav";
    const LAST = 8.358, before = 0.004, own = 0.086, soft = 0.026, long = 0.62, n = (s) => Math.round(s * RATE), out = [], tone = "highpass=f=45,highshelf=f=2800:g=-5,lowpass=f=10000", get = (t) => read(BURSTS, t - before, t - before + long, RATE, tone), echo = get(LAST);
    // The bursts were recorded from some distance, without much weight. The deep part of a single shot from close by gives it back.
    const deep = read(ONE, 0.058, 0.13, RATE, "highpass=f=45,lowpass=f=260,lowpass=f=260");
    for (const t of [0.588, 1.67, 2.448, 3.568, 4.58, 4.796, 5.704, 6.264]) {
      const shot = get(t); let x = Float32Array.from(echo, (e, i) => { const k = Math.max(0, Math.min(1, (i - n(own)) / n(soft))) * Math.PI / 2, end = Math.max(0, (i - n(0.2)) / (echo.length - n(0.2))); return (shot[i] * Math.cos(k) * (1 - 0.5 * Math.min(1, i / n(own))) + e * Math.sin(k) * 0.4) * Math.min(1, i / n(0.002)) * (0.5 + 0.5 * Math.cos(Math.PI * end)); });
      deep.forEach((v, i) => { x[i + n(before)] += v * 2.5 * (0.5 + 0.5 * Math.cos((Math.PI * i) / deep.length)); }); x = scale(x, -14 - loudest(x)).map((v) => Math.tanh(v)); out.push({ name: "heavy shot", x: scale(x, LOUD - loudest(x)) });
    }
    // Reloading: not a real M60 but tools, a chain and real shells. The bolt is the one of a real Browning M2: back, and half a second later forward.
    const all = (name, list) => list.forEach(([file, from, to, o]) => out.push({ name: "heavy " + name, x: voice(file, from, to, { up: 0.003, ...o }) }));
    all("off", [[LOADING, 0.79, 1.05, { rate: 0.94 }]]); all("on", [[LOADING, 5.31, 5.47, { rate: 0.84 }]]); all("belt", [[LOADING, 2.14, 2.65]]);
    all("bolt", [["737219__areniporgen__browning-m2-chamber.flac", 0.02, 0.75, { rate: 0.95 }]]); all("empty", [["725402__serutonin-deprivd__a-rifle-being-dry-fired-once.wav", 0.03, 0.2, { rate: 0.82 }]]);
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
