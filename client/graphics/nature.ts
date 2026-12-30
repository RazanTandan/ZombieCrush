// Trees, rocks, houses, wrecks, grass and bushes: puts them in their places and draws them. What each object looks like is in its folder in objects/.
// The simple objects of Low and the detailed ones of Medium and High have the same solid size, because collisions depend on it.
import { blocksIn, inView, type Block } from "./cull";
import { add, clamp, cross, mul, norm, rng, type Vec3 } from "../../shared/math";
import { HALF, type Prop, type World } from "../../shared/world";
import type { Area } from "../../objects/list";
import { BARK, GONE, LEAVES, PLANK, RUSTED, SHEET, STONE, turnAround, WALL } from "../../objects/parts";
import type { Mat4 } from "./gl";
import { LEAF, LEAF_GLSL, paintLeaves } from "./leaves";
import type { Prog } from "./light";
import { at, Mesh } from "./mesh";
import { OBJECT_MODELS } from "./models";
import { LAND } from "./ground";
import { LIGHT, SCENE, SHADE } from "./shade";
import { Shape, type Fine } from "./shape";
import { SURF_GLSL, SURF_N, SURFACES } from "./surfaces";

// ---------- Low ----------
/** Every object in its simple form, in blocks of 32 metres. */
export function propsMesh(w: World) {
  const m = new Mesh(), blocks: Block[] = [], squares = new Map<string, Prop[]>();
  for (const p of w.props) { const k = Math.floor(p.x / 32) + "," + Math.floor(p.z / 32); if (!squares.has(k)) squares.set(k, []); squares.get(k)!.push(p); }
  for (const list of squares.values()) {
    const from = m.pos.length / 3; for (const p of list) { m.xf = at(p.x, p.y, p.z, p.yaw, p.s); OBJECT_MODELS[p.type].plain(m, rng(p.seed), p); }
    const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (let i = from * 3; i < m.pos.length; i++) { lo[i % 3] = Math.min(lo[i % 3], m.pos[i]); hi[i % 3] = Math.max(hi[i % 3], m.pos[i]); }
    blocks.push({ x: (lo[0] + hi[0]) / 2, y: (lo[1] + hi[1]) / 2, z: (lo[2] + hi[2]) / 2, r: Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 2, from, count: m.pos.length / 3 - from });
  }
  return Object.assign(m, { blocks });
}

// ---------- Medium and High ----------
/** Position, tilt and texture place of the detailed models. Leaves move in the wind. */
const PROP_VS = `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos; layout(location=1) in vec4 aCol; layout(location=2) in vec4 aNor; layout(location=3) in vec2 aUv;
uniform mat4 uVP; uniform float uTime; out vec3 vW, vN; out vec2 vUv; out float vK; flat out vec4 vC;
void main(){ vK = aNor.w;
  vW = aPos; vN = aNor.xyz; vUv = aUv; vC = vec4(aCol.rgb, floor(aCol.a * 255. + .5));
  if (vC.a == ${LEAVES}.) { float a = uTime * 1.3 + aPos.x * .22 + aPos.z * .17, k = aNor.w; vW += vec3(sin(a) + .35 * sin(a * 3.7 + aPos.y), .4 * sin(a * 2.3 + aPos.x * 2.), cos(a * .8)) * k * .055; }
  gl_Position = uVP * vec4(vW, 1.);
}`;
const NOTHING_FS = `#version 300 es
precision mediump float; void main(){}`;
const LEAF_DEPTH_FS = `#version 300 es
precision highp float; in vec2 vUv;` + LEAF_GLSL + `void main(){ if (leaf(vUv).a < .5) discard; }`;
const PROP_IN = `
in vec3 vW, vN; in vec2 vUv; in float vK; flat in vec4 vC; out vec4 o;
vec3 tint(vec3 c){ return pow(c, vec3(2.2)); }`;
/** Branches with leaves. Apart from the solid things: cutting out leaves stops the graphics chip from skipping hidden pixels early. */
const LEAF_FS = SHADE + LEAF_GLSL + PROP_IN + `
void main(){
  vec3 d = vW - uEye, n = normalize(vN), flatN = normalize(cross(dFdx(vW), dFdy(vW))), base = tint(vC.rgb); float dist = length(d); d /= dist;
  vec4 t = leaf(vUv); float alpha = t.a * smoothstep(.004, .03, abs(dot(flatN, d))); if (alpha < .08) discard; // a branch seen exactly from its side would be a thin broken line
  float sun = sunQuick(vW, dist), face = max(dot(n, SUN), 0.) * .75 + .12, back = pow(max(dot(d, SUN), 0.), 4.) * .5; // light also shines through leaves
  float in_ = mix(.35, 1.1, clamp(vK, 0., 1.)); base *= t.rgb * 1.75 * mix(.75, 1.1, vK);
  vec3 col = base * (ambient(n) * max(occlusion(), .2) * in_ + SUN_COL * sun * (face + back));
  o = vec4(squeeze(haze(col, d, dist)), alpha);
}`;
/** Trunks, rocks, houses and wrecks. */
const PROP_FS = SHADE + SURF_GLSL + PROP_IN + `
void main(){
  vec3 d = vW - uEye, dx = dFdx(vW), dy = dFdy(vW), n = normalize(vN), flatN = normalize(cross(dx, dy)); float dist = length(d), rough = .9, hollow = 1.; d /= dist;
  vec2 ux = dFdx(vUv), uy = dFdy(vUv); int m = int(vC.a); vec3 base = tint(vC.rgb);
  if (dot(n, flatN) < 0.) n = -n;
  vec3 T, B; vec4 s;
  if (m == ${STONE}) { // seen from the two sides it faces most
    vec3 w = pow(abs(n), vec3(4.)); w /= w.x + w.y + w.z; vec4 k = texture(uSurf, vec3(vW.xz / 9., float(CLOUDS)));
    vec4 a = surf(ROCK, ROCK_SIZE * 1.4, vW.zy, dx.zy, dy.zy), b = surf(ROCK, ROCK_SIZE * 1.4, vW.xz, dx.xz, dy.xz), c = surf(ROCK, ROCK_SIZE * 1.4, vW.xy, dx.xy, dy.xy); s = a * w.x + b * w.y + c * w.z;
    vec3 g = vec3(0., a.z, a.y) * w.x + vec3(b.y, 0., b.z) * w.y + vec3(c.y, c.z, 0.) * w.z; vec3 up = n; n = normalize(n - (g - n * dot(g, n)) * 1.1 * (1. - smoothstep(30., 110., dist)));
    base *= mix(tint(vec3(.40,.37,.35)), tint(vec3(.67,.62,.56)), s.x) * mix(.62, 1.1, smoothstep(.1, .5, s.w)); hollow = mix(.7, 1.05, smoothstep(.05, .5, s.w));
    float dust = smoothstep(.45, .85, up.y + (k.r - .5) * .7 + (s.w - .5) * .3); base = mix(base, tint(vec3(.66,.55,.41)) * mix(.75, 1.1, s.x), dust * .75);
    base = mix(base, tint(vec3(.50,.50,.32)), smoothstep(.62, .72, k.g + (s.x - .5) * .3) * smoothstep(.2, .6, up.y) * .5); rough = .82; // a little moss
  } else {
    // Directions in which the texture runs over the surface.
    vec3 px = cross(dy, n), py = cross(n, dx); float det = dot(dx, px); T = (px * ux.x + py * uy.x) / det; B = (px * ux.y + py * uy.y) / det;
    vec4 k = texture(uSurf, vec3((vW.xz + vW.y * .7) / 7., float(CLOUDS))); float bump = 1.;
    if (m == ${BARK} || m == ${GONE}) { s = surf(BARK, BARK_SIZE, vUv, ux, uy); base *= (m == ${BARK} ? mix(tint(vec3(.22,.17,.14)), tint(vec3(.50,.40,.32)), s.x) : mix(tint(vec3(.34,.29,.25)), tint(vec3(.70,.63,.55)), s.x)); hollow = mix(.5, 1.05, s.w); }
    else if (m == ${WALL}) {
      s = surf(PLASTER, PLASTER_SIZE, vUv, ux, uy); vec4 b = surf(BRICK, BRICK_SIZE, vUv, ux, uy); float high = vUv.y, damp = smoothstep(1.1, -.2, high + (k.b - .5) * 1.2), streak = texture(uSurf, vec3(vUv.x / 2.3, vUv.y / 26., float(CLOUDS))).b;
      float gone = smoothstep(.0, .05, .37 + damp * .13 + (k.r - .5) * .55 - s.w), edge = smoothstep(-.05, .0, .37 + damp * .13 + (k.r - .5) * .55 - s.w) - gone; // where the plaster has come off
      vec3 paint = base * mix(.72, 1.12, s.x); paint = mix(paint, tint(vec3(.62,.56,.49)), smoothstep(.52, .66, k.g * .5 + s.x * .5) * .7); // paint peeled down to the bare plaster
      paint *= mix(1., .5, smoothstep(.45, .7, streak) * smoothstep(.6, 2.9, high)); paint = mix(paint, tint(vec3(.36,.30,.22)), damp * .65);
      base = mix(paint, mix(tint(vec3(.42,.25,.18)), tint(vec3(.62,.38,.27)), b.x) * mix(.5, 1., b.w), gone); s.yz = mix(s.yz, b.yz, gone); hollow = mix(1., .8, gone) * (1. - edge * .45);
    } else if (m == ${SHEET}) {
      s = surf(SHEET, SHEET_SIZE, vUv, ux, uy); float rust = smoothstep(.40, .60, s.x + (k.r - .5) * .7); vec3 zinc = base * tint(vec3(.60,.58,.55)) * 1.5;
      base = mix(zinc, mix(tint(vec3(.27,.14,.09)), tint(vec3(.60,.33,.17)), k.b), rust); rough = mix(.45, .92, rust); hollow = mix(.62, 1.05, s.w);
    } else if (m == ${PLANK}) { s = surf(PLANKS, PLANKS_SIZE, vUv, ux, uy); base *= mix(tint(vec3(.25,.20,.16)), tint(vec3(.62,.52,.42)), s.x) * mix(.6, 1.1, s.w); hollow = mix(.6, 1., s.w); }
    else if (m == ${RUSTED}) { s = surf(RUST, RUST_SIZE, vUv, ux, uy); float r = smoothstep(.36, .5, s.x + (k.r - .5) * .4); base *= mix(tint(vec3(.48,.46,.42)), mix(tint(vec3(.25,.12,.08)), tint(vec3(.62,.33,.17)), s.w), r); rough = mix(.5, .93, r); }
    else { s = surf(PLASTER, PLASTER_SIZE, vUv, ux, uy); base *= mix(.6, 1.1, s.x); hollow = .55; }
    if (det != 0.) n = normalize(n - (T * s.y + B * s.z) * bump * (1. - smoothstep(20., 70., dist)));
  }
  float sun = max(dot(n, SUN), 0.) * sunlight(vW, flatN, n, dist);
  vec3 col = lit(base, n, -d, rough, vec3(rough < .6 ? .12 : .03), sun, occlusion() * hollow, 1.) + base * lamps(vW, n);
  o = vec4(squeeze(haze(col, d, dist)), 1.);
}`;

const GRASS_VS = SCENE + SURF_GLSL + LAND + `
layout(location=0) in vec4 aPos; layout(location=1) in vec4 aUv; // aPos.w: how far it bends, aUv.zw: normal x and z
layout(location=4) in vec4 iPos; layout(location=5) in vec4 iLook; // place and turn; size, tone, slope of the ground
uniform mat4 uVP; uniform float uFar; uniform int uBush; out vec2 vUv; out vec3 vL, vHaze; out float vF;
void main(){
  float dist = distance(iPos.xz, uEye.xz), size = iLook.x * (1. - smoothstep(uFar * .72, uFar, dist)); vec3 p = aPos.xyz * size; float c = cos(iPos.w), s = sin(iPos.w); p = vec3(p.x * c + p.z * s, p.y, p.z * c - p.x * s); p.y += dot(p.xz, iLook.zw);
  float a = uTime * 1.7 + iPos.x * .35 + iPos.z * .23, k = aPos.w * size; p.xz += vec2(.75, .5) * (sin(a) * .5 + sin(a * 2.7 + iPos.x) * .22 + .25) * k * .42;
  for (int i = 0; i < uCars; i++) { vec2 d = iPos.xz - uCarA[i].xz; if (dot(d, d) > 9.) continue; vec2 l = vec2(dot(d, uCarB[i].xy), dot(d, uCarB[i].zw)); float f = (1. - smoothstep(.9, 1.5, abs(l.x))) * (1. - smoothstep(1.9, 2.7, abs(l.y))); p.y *= 1. - f * .8; p.xz += normalize(d + .01) * f * k * .5; } // pressed down by cars
  vec3 w = iPos.xyz + p; gl_Position = uVP * vec4(w, 1.); vUv = aUv.xy; vec3 d = normalize(w - uEye);
  vec2 hill = textureLod(uHill, iPos.xz / 512. + .5, 0.).rg; vec3 at = iPos.xyz + vec3(0., .2, 0.), q = (uSunM[0] * vec4(at, 1.)).xyz; bool near = max(abs(q.x - .5), abs(q.y - .5)) < .48; if (!near) q = (uSunM[1] * vec4(at, 1.)).xyz;
  float sun = smoothstep(-.4, .4, at.y - hill.x) * (max(abs(q.x - .5), abs(q.y - .5)) < .5 ? texture(uShadow, vec4(q.xy, near ? 0. : 1., q.z - .002)) : 1.);
  float root = mix(.5, 1.08, smoothstep(0., .6, aPos.y)), back = pow(max(dot(d, SUN), 0.), 3.); vec3 n = normalize(vec3(aUv.z * c + aUv.w * s, 1.1, aUv.w * c - aUv.z * s));
  vec3 tone = uBush == 1 ? vec3(1.45,1.4,1.05) : grassColor(patches(iPos.xz)) * vec3(2.1,2.25,2.5); vL = tone * iLook.y * root * (ambient(n) + SUN_COL * sun * (max(dot(n, SUN), 0.) * .8 + .1 + back * .35));
  float far = distance(w, uEye); vF = airAmount(uEye.y, w.y, far); vHaze = sky(normalize(vec3(d.x, max(d.y, .02), d.z))) + airGlow(d, far, OPEN) / max(vF, .001);
}`;
const GRASS_FS = LIGHT + LEAF_GLSL + `
in vec2 vUv; in vec3 vL, vHaze; in float vF; out vec4 o;
void main(){ vec4 t = leaf(vUv); if (t.a < .08) discard; o = vec4(squeeze(mix(t.rgb * vL, vHaze, vF)), t.a); }`;

const TILE = 8, SLOTS = 220, PER = 260, BUSHES = 6, KEEP = PER + BUSHES;
interface Tile { slot: number; grass: number; bushes: number; used: number; y: number }

export const NATURE_PROGRAMS = [[PROP_VS, PROP_FS], [PROP_VS, LEAF_FS], [PROP_VS, NOTHING_FS], [PROP_VS, LEAF_DEPTH_FS], [GRASS_VS, GRASS_FS]];
/** solid: how much of it is not leaves. */
interface Chunk extends Block { solid: number }

export class Nature {
  private prop; private solidDepth; private leaf; private leafDepth; private grass; private mesh: Fine; private chunks: Chunk[] = []; private leaves: WebGLTexture;
  private tiles = new Map<number, Tile>(); private slots: number[] = []; private buf: WebGLBuffer; private vaos: [WebGLVertexArrayObject, WebGLVertexArrayObject][] = []; private counts = [0, 0]; private clouds: Uint8Array; private tick = 0; private solid: (Prop & { bare: Area })[];

  constructor(private gl: WebGL2RenderingContext, program: (vs: string, fs: string) => Prog, private world: World, surf: WebGLTexture) {
    this.prop = program(PROP_VS, PROP_FS); this.leaf = program(PROP_VS, LEAF_FS); this.solidDepth = program(PROP_VS, NOTHING_FS); this.leafDepth = program(PROP_VS, LEAF_DEPTH_FS); this.grass = program(GRASS_VS, GRASS_FS); this.leaves = paintLeaves(gl); this.clouds = this.readClouds(surf); this.solid = world.props.flatMap((p) => { const bare = OBJECT_MODELS[p.type].bare?.(p.s); return bare ? [{ ...p, bare }] : []; });
    const m = new Shape(), key = (p: Prop) => Math.floor((p.x + HALF) / 32) * 100 + Math.floor((p.z + HALF) / 32), groups = new Map<number, Prop[]>();
    for (const p of world.props) { const k = key(p); if (!groups.has(k)) groups.set(k, []); groups.get(k)!.push(p); }
    for (const g of groups.values()) {
      const from = m.count, mid = mul(g.reduce((a, p) => add(a, [p.x, p.y + 3, p.z]), [0, 0, 0] as Vec3), 1 / g.length);
      for (const p of g) { m.xf = at(p.x, p.y, p.z, p.yaw, p.s); m.unit = p.s; OBJECT_MODELS[p.type].detailed(m, rng(p.seed), p); }
      this.chunks.push({ x: mid[0], y: mid[1], z: mid[2], r: Math.max(...g.map((p) => Math.hypot(p.x - mid[0], p.y + 3 - mid[1], p.z - mid[2]) + 7.5 * p.s)), from, solid: m.last(LEAVES, from), count: m.count - from });
    }
    this.mesh = m.upload(gl); this.buf = gl.createBuffer()!; gl.bindBuffer(gl.ARRAY_BUFFER, this.buf); gl.bufferData(gl.ARRAY_BUFFER, SLOTS * KEEP * 32, gl.DYNAMIC_DRAW);
    const parts = [this.tuft(3, 2.2, 1, "grass"), this.bush()];
    for (let s = 0; s < SLOTS; s++) {
      this.slots.push(s);
      this.vaos.push(parts.map((part, k) => {
        const v = gl.createVertexArray()!; gl.bindVertexArray(v); gl.bindBuffer(gl.ARRAY_BUFFER, part);
        gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 32, 0); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 32, 16);
        gl.bindBuffer(gl.ARRAY_BUFFER, this.buf); const o = (s * KEEP + k * PER) * 32;
        gl.enableVertexAttribArray(4); gl.vertexAttribPointer(4, 4, gl.FLOAT, false, 32, o); gl.vertexAttribDivisor(4, 1); gl.enableVertexAttribArray(5); gl.vertexAttribPointer(5, 4, gl.FLOAT, false, 32, o + 16); gl.vertexAttribDivisor(5, 1);
        return v;
      }) as [WebGLVertexArrayObject, WebGLVertexArrayObject]);
    }
    gl.bindVertexArray(null);
  }
  private readClouds(surf: WebGLTexture) {
    const gl = this.gl, fb = gl.createFramebuffer(), out = new Uint8Array(SURF_N * SURF_N * 4); gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, surf, 0, Object.keys(SURFACES).indexOf("clouds")); gl.readPixels(0, 0, SURF_N, SURF_N, gl.RGBA, gl.UNSIGNED_BYTE, out); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.deleteFramebuffer(fb); return out;
  }
  private cloud(u: number, v: number, c: number) { const i = Math.floor((u - Math.floor(u)) * SURF_N), j = Math.floor((v - Math.floor(v)) * SURF_N); return this.clouds[(j * SURF_N + i) * 4 + c] / 255; }
  /** Crossed pictures of a tuft, 1 wide and 1 high. */
  private tuft(n: number, wide: number, high: number, leaf: "grass") {
    const v: number[] = [], [lu, lv] = LEAF[leaf];
    for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI + 0.2, c = Math.cos(a), s = Math.sin(a), pt = (x: number, y: number) => v.push(c * x * wide + s * 0.12 * y, y * high, s * x * wide - c * 0.12 * y, y * y, lu + 0.25 + x * 0.48, lv + 0.496 - y * 0.49, -s * 0.5, c * 0.5); for (const [x, y] of [[-0.5, 0], [0.5, 0], [0.5, 1], [-0.5, 0], [0.5, 1], [-0.5, 1]]) pt(x, y); }
    return this.points(v, 0);
  }
  private bush() {
    const v: number[] = [], [lu, lv] = LEAF.twig, r = rng(9);
    for (let i = 0; i < 11; i++) {
      const a = (i / 11) * 6.28 + r() * 0.5, up = 0.35 + r() * 0.9, d = norm([Math.cos(a), up, Math.sin(a)]), side = turnAround(d, norm(cross(d, [0, 1, 0])), (r() - 0.5) * 1.2), l = 0.75 + r() * 0.35;
      const pt = (t: number, s: number) => { const p = add(mul(d, t * l), mul(side, s * l * 0.42)); v.push(p[0], p[1] - t * t * 0.1, p[2], t * 0.6, lu + 0.004 + t * 0.49, lv + 0.25 + s * 0.244, d[0] * 0.8, d[2] * 0.8); }; for (const [t, s] of [[0, -1], [1, -1], [1, 1], [0, -1], [1, 1], [0, 1]]) pt(t, s);
    }
    return this.points(v, 1);
  }
  private points(v: number[], k: number) { const gl = this.gl, b = gl.createBuffer()!; gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.STATIC_DRAW); this.counts[k] = v.length / 8; return b; }

  /** Places the grass and bushes of one 8 m square. The same square always gets the same plants. */
  private plant(i: number, j: number): Tile {
    const w = this.world, r = rng(i * 7919 + j * 104729), slot = this.slots.pop() ?? this.reuse(), data = new Float32Array(KEEP * 8), t: Tile = { slot, grass: 0, bushes: 0, used: this.tick, y: 0 };
    const roads = w.roads.filter((p) => Math.abs(p.x - (i + 0.5) * TILE) < 14 && Math.abs(p.z - (j + 0.5) * TILE) < 14), solid = this.solid.filter((p) => Math.abs(p.x - (i + 0.5) * TILE) < 12 && Math.abs(p.z - (j + 0.5) * TILE) < 12);
    for (let k = 0; k < PER * 1.6 && t.grass < PER; k++) {
      const x = (i + r()) * TILE, z = (j + r()) * TILE, q = r(), a = r(), b = r(), kx = this.cloud(x / 71, z / 71, 0), kz = this.cloud(z / 17 + 0.37, x / 17 + 0.37, 0), kw = this.cloud(z / 17 + 0.37, x / 17 + 0.37, 1);
      const g = w.ground(x, z), here = clamp((kx * 0.45 + kz * 0.55 - 0.36) / 0.2, 0, 1), sand = clamp((2.5 - g.h - (kw - 0.5) * 1.6) / 0.8, 0, 1), rock = clamp((0.87 - g.n[1] - (kw - 0.5) * 0.12) / 0.1, 0, 1), bush = t.bushes < BUSHES && q < 0.022;
      const want = bush ? 0.7 : (0.03 + here * 0.97) * (1 - sand * 0.96) * (1 - rock); if (g.h < 1 || a > want) continue;
      if (roads.some((p) => (p.x - x) ** 2 + (p.z - z) ** 2 < (bush ? 45 : 19 + kz * 9))) continue; // roads stay clear
      if (solid.some((p) => "r" in p.bare ? Math.hypot(p.x - x, p.z - z) < p.bare.r : this.inBox(p, p.bare.box, x, z))) continue;
      const at = (bush ? PER + t.bushes++ : t.grass++) * 8; data.set([x, g.h - 0.02, z, b * 6.28, bush ? 0.34 + a * 0.2 : 0.17 + b * 0.11 + here * 0.04, 0.78 + r() * 0.4, -g.n[0] / g.n[1], -g.n[2] / g.n[1]], at); t.y = Math.max(t.y, g.h);
    }
    this.gl.bindBuffer(this.gl.ARRAY_BUFFER, this.buf); this.gl.bufferSubData(this.gl.ARRAY_BUFFER, slot * KEEP * 32, data); return t;
  }
  private inBox(p: Prop, [hx, hz]: [number, number], x: number, z: number) { const c = Math.cos(p.yaw), s = Math.sin(p.yaw), dx = x - p.x, dz = z - p.z; return Math.abs(dx * c - dz * s) < hx && Math.abs(dx * s + dz * c) < hz; }
  private reuse() { let old = -1, t = Infinity; for (const [k, v] of this.tiles) if (v.used < t) { t = v.used; old = k; } const s = this.tiles.get(old)!.slot; this.tiles.delete(old); return s; }

  /** All blocks in view, the nearest first: their solid parts, then their leaves. solid, leaves: turn the right program on. */
  private blocks(vp: Mat4, eye: Vec3, far: number, solid: () => void, leaves: () => void) {
    const gl = this.gl, list = blocksIn(this.chunks, vp, eye, far); gl.activeTexture(gl.TEXTURE8); gl.bindTexture(gl.TEXTURE_2D, this.leaves); gl.bindVertexArray(this.mesh.vao);
    solid(); for (const c of list) if (c.solid) gl.drawElements(gl.TRIANGLES, c.solid, gl.UNSIGNED_INT, c.from * 4);
    leaves(); for (const c of list) if (c.count > c.solid) gl.drawElements(gl.TRIANGLES, c.count - c.solid, gl.UNSIGNED_INT, (c.from + c.solid) * 4);
  }
  depth(vp: Mat4, eye: Vec3, far: number, time: number) {
    const gl = this.gl, on = ({ p, u }: Prog) => { gl.useProgram(p); gl.uniformMatrix4fv(u.uVP, false, vp); gl.uniform1f(u.uTime, time); return u; };
    this.blocks(vp, eye, far, () => on(this.solidDepth), () => gl.uniform1i(on(this.leafDepth).uLeaves, 8));
  }
  /** Trees, rocks and houses. use: turns a program on and hands it the light. */
  props(use: (p: Prog) => Prog["u"], vp: Mat4, eye: Vec3) {
    const gl = this.gl; this.blocks(vp, eye, 1e9, () => use(this.prop), () => { gl.uniform1i(use(this.leaf).uLeaves, 8); gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE); }); gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE);
  }
  /** Grass and bushes. far: how far they are drawn. */
  plants(use: (p: Prog) => Prog["u"], vp: Mat4, eye: Vec3, far: number) {
    const gl = this.gl; gl.activeTexture(gl.TEXTURE8); gl.bindTexture(gl.TEXTURE_2D, this.leaves); gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE);
    const u = use(this.grass); gl.uniform1i(u.uLeaves, 8); gl.uniform1f(u.uFar, far); this.tick++;
    const seen: Tile[] = [], R = Math.ceil(far / TILE), ci = Math.floor(eye[0] / TILE), cj = Math.floor(eye[2] / TILE); let fresh = 0;
    for (let i = ci - R; i <= ci + R; i++) for (let j = cj - R; j <= cj + R; j++) {
      const x = (i + 0.5) * TILE, z = (j + 0.5) * TILE; if (Math.hypot(x - eye[0], z - eye[2]) > far + 5.7) continue;
      const k = (i + 500) * 1000 + j + 500; let t = this.tiles.get(k); if (!inView(vp, x, t?.y ?? this.world.ground(x, z).h, z, 7)) continue;
      if (!t) { if (fresh++ > 7 && this.tick > 2) continue; this.tiles.set(k, t = this.plant(i, j)); } t.used = this.tick; seen.push(t); // a few new squares per picture, so driving stays smooth
    }
    for (const k of [0, 1]) { gl.uniform1i(u.uBush, k); for (const t of seen) { const n = k ? t.bushes : t.grass; if (n) { gl.bindVertexArray(this.vaos[t.slot][k]); gl.drawArraysInstanced(gl.TRIANGLES, 0, this.counts[k], n); } } }
    gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE);
  }
}
