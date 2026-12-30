// The lighting of the Medium and High graphics levels. Low does not use this file.
// Order of work: two shadow maps, ambient occlusion, the scene in HDR, bloom, then filmic tone mapping.
import { cross, dot, norm, type Vec3 } from "../shared/math";
import { LIGHT, LOW_SUN, SHADE } from "./shade";
import { AO_N, HILL_N, ROAD_N, type GroundLight } from "./bake";
import { N, type World } from "../shared/world";
import { GROUND_FS } from "./ground";
import { Nature } from "./nature";
import { Garage, type CarPart } from "./paint";
import { makeSurfaces } from "./surfaces";
import type { Mat4 } from "./gl";

export const LIT_FS = SHADE + `
in vec3 vW; flat in vec3 vC; out vec4 o;
uniform int uKind; uniform sampler2D uLand; // 0 object, 1 sea
void main(){
  vec3 d = vW - uEye, col; float dist = length(d); d /= dist;
  if (uKind == 1) {
    vec2 p = vW.xz; float t = uTime, deep = -texture(uLand, (p * .5 + 128.5) / 257.).z, shore = max(abs(p.x), abs(p.y)) < 255. ? 1. - smoothstep(0., 1.7, deep) : 0.;
    vec3 n = normalize(vec3(sin(p.x*.35+t)*.05 + sin(p.y*.8-t*1.4)*.035, 1., cos(p.y*.3+t*.8)*.05 + sin(p.x*.9+t*1.2)*.035));
    float fr = pow(1. - max(dot(-d, n), 0.), 4.);
    vec3 r = reflect(d, n); r.y = abs(r.y);
    col = mix(mix(vec3(.03,.11,.14), vec3(.20,.24,.19), shore * shore), sky(r), .10 + .7*fr) + vec3(1.,.55,.24) * pow(max(dot(r, SUN), 0.), 260.) * 7.;
    float edge = deep - .10 - .07 * sin(t * .9 + p.x * .35 + sin(p.y * .5)); col = mix(col, vec3(.85,.75,.66), smoothstep(.10, 0., abs(edge)) * .5 * step(.01, shore)); // a thin line of foam that comes and goes
  } else {
    vec3 n = normalize(cross(dFdx(vW), dFdy(vW)));
    col = lit(pow(vC, vec3(2.2)), n, -d, .9, vec3(.02), max(dot(n, SUN), 0.) * sunlight(vW, n, n, dist), occlusion(), uBoost) + pow(vC, vec3(2.2)) * lamps(vW, n);
  }
  o = vec4(squeeze(haze(col, d, dist)), 1.);
}`;
export const LIT_SKY_FS = LIGHT + `in vec2 p; out vec4 o; uniform vec3 uR, uU, uF;
void main(){ vec3 d = normalize(uF + uR*p.x + uU*p.y); o = vec4(squeeze(sky(d) + vec3(1.,.66,.28) * smoothstep(.9997,.9998,dot(d,SUN)) * 30.), 1.); }`;
export const LIT_DUST_FS = LIGHT + `in vec4 a; out vec4 o;
void main(){ float r = length(gl_PointCoord - .5) * 2.; o = vec4(squeeze(pow(a.rgb, vec3(2.2)) * (ambient(vec3(0.,1.,0.)) + SUN_COL * .17)), a.a * smoothstep(1., .25, r)); }`;

const FULL = `out vec2 p; void main(){ p = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.; gl_Position = vec4(p * 2. - 1., 0., 1.); }`; // p: 0..1 across the screen
const FULL_VS = LIGHT + FULL;
/** How much of the sky around each point is blocked by things close to it. */
const AO_FS = LIGHT + `out vec4 o; uniform highp sampler2D uDepth; uniform vec2 uProj; uniform float uPixels; uniform int uN;
const float NEAR = .3, FAR = 1400., R = 1.1;
float zAt(ivec2 q){ float d = texelFetch(uDepth, clamp(q, ivec2(0), textureSize(uDepth, 0) - 1), 0).r; return NEAR * FAR / (FAR - d * (FAR - NEAR)); }
vec3 at(ivec2 q){ float z = zAt(q); return vec3(((vec2(q) + .5) / vec2(textureSize(uDepth, 0)) * 2. - 1.) * uProj * z, -z); }
vec3 least(vec3 a, vec3 b){ return abs(a.z) < abs(b.z) ? a : b; }
void main(){
  ivec2 q = ivec2(gl_FragCoord.xy); vec3 P = at(q); float z = -P.z, size = min(R * uPixels / z, 110.);
  if (size < 1.5) { o = vec4(1., z, 0., 1.); return; }
  vec3 n = normalize(cross(least(at(q + ivec2(1,0)) - P, P - at(q - ivec2(1,0))), least(at(q + ivec2(0,1)) - P, P - at(q - ivec2(0,1)))));
  int k = (q.x & 3) + ((q.y & 3) << 2); float turn = float((k * 7) & 15) / 16., sum = 0.;
  for (int i = 0; i < uN; i++){
    float t = (float(i) + fract(turn * 3.7 + .25)) / float(uN), a = (turn + t * 5.) * 6.2832;
    vec3 v = at(q + ivec2(vec2(cos(a), sin(a)) * t * size)) - P; float vv = dot(v, v), f = max(R * R - vv, 0.);
    sum += f * f * f * max((dot(v, n) - .015 - z * .0015) / (vv + .06), 0.);
  }
  o = vec4(max(0., 1. - sum * 5. / (pow(R, 6.) * float(uN))), z, 0., 1.);
}`;
/** Averages the 4 x 4 pattern of the pass above, without mixing near and far things. */
const AO_BLUR_FS = LIGHT + `out vec4 o; uniform sampler2D uTex;
void main(){
  ivec2 q = ivec2(gl_FragCoord.xy), top = textureSize(uTex, 0) - 1; float z = texelFetch(uTex, q, 0).g, w = 1. / z, sum = 0., all = 0.;
  vec4 e = 1. / vec4(texelFetch(uTex, min(q + ivec2(1,0), top), 0).g, texelFetch(uTex, max(q - ivec2(1,0), ivec2(0)), 0).g, texelFetch(uTex, min(q + ivec2(0,1), top), 0).g, texelFetch(uTex, max(q - ivec2(0,1), ivec2(0)), 0).g) - w;
  vec2 tilt = vec2(abs(e.x) < abs(e.y) ? e.x : -e.y, abs(e.z) < abs(e.w) ? e.z : -e.w); // 1 / depth is a straight line on every flat surface
  for (int y = -2; y < 2; y++) for (int x = -2; x < 2; x++){ vec2 t = texelFetch(uTex, clamp(q + ivec2(x, y), ivec2(0), top), 0).rg; float g = max(0., 1. - abs(1. / t.g - w - dot(tilt, vec2(x, y))) * z * 25.) + 1e-3; sum += t.r * g; all += g; }
  o = vec4(sum / all, z, 0., 1.);
}`;
/** Keeps only the sun and other very bright spots. */
const BRIGHT_FS = LIGHT + `in vec2 p; out vec4 o; uniform sampler2D uTex;
void main(){
  vec2 t = 1. / vec2(textureSize(uTex, 0)); vec3 c = vec3(0.);
  for (int i = 0; i < 4; i++) { vec3 s = unsqueeze(texture(uTex, p + t * (vec2(i & 1, i >> 1) * 2. - 1.)).rgb); float m = max(s.r, max(s.g, s.b)); c += min(s, vec3(40.)) * smoothstep(3.6, 7., m) * .25; }
  o = vec4(c, 1.);
}`;
const DOWN_FS = LIGHT + `in vec2 p; out vec4 o; uniform sampler2D uTex;
void main(){ vec2 t = 1. / vec2(textureSize(uTex, 0)); vec3 c = texture(uTex, p).rgb * .5; for (int i = 0; i < 4; i++) c += texture(uTex, p + t * (vec2(i & 1, i >> 1) * 2. - 1.)).rgb * .125; o = vec4(c, 1.); }`;
const UP_FS = LIGHT + `in vec2 p; out vec4 o; uniform sampler2D uTex;
void main(){ vec2 t = 1. / vec2(textureSize(uTex, 0)); vec3 c = vec3(0.); for (int y = -1; y < 2; y++) for (int x = -1; x < 2; x++) c += texture(uTex, p + t * vec2(x, y)).rgb * float((2 - abs(x)) * (2 - abs(y))) / 16.; o = vec4(c, 1.); }`;
/** Exposure and a film-like curve (the common ACES fit), then a touch of noise so the sky has no stripes. */
const FINAL_FS = LIGHT + `in vec2 p; out vec4 o; uniform sampler2D uTex, uBloom;
vec3 film(vec3 c){
  c = mat3(.59719,.07600,.02840, .35458,.90834,.13383, .04823,.01566,.83777) * c;
  c = (c * (c + .0245786) - .000090537) / (c * (.983729 * c + .4329510) + .238081);
  return clamp(mat3(1.60475,-.10208,-.00327, -.53108,1.10813,-.07276, -.07367,-.00605,1.07602) * c, 0., 1.);
}
void main(){
  vec3 c = unsqueeze(texelFetch(uTex, ivec2(gl_FragCoord.xy), 0).rgb) + texture(uBloom, p).rgb * .085;
  c = pow(film(c * 1.02), vec3(1. / 2.2));
  float g = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))));
  o = vec4(c + (g - .5) / 255., 1.);
}`;

export interface LightLevel { shadow: number; taps: number; search: number; ao: number; grass: number }
export interface Prog { p: WebGLProgram; u: Record<string, WebGLUniformLocation | null> }
interface Target { tex: WebGLTexture; fb: WebGLFramebuffer; w: number; h: number }
/** What the renderer lends to this file: its programs and how to draw the scene with them. */
export interface Scene {
  program(vs: string, fs: string): Prog;
  vs: { model: string; crowd: string; sky: string; dust: string; depthFs: string };
  world: World;
  /** Draws the plain cars, trees and houses of Low: good enough for shadows far away. */
  solids(u: Prog["u"]): void;
  ground(u: Prog["u"]): void; crowd(): void; sea(u: Prog["u"]): void; dust(u: Prog["u"]): void;
}
export interface Frame {
  w: number; h: number; eye: Vec3; look: Vec3; focus: Vec3; vp: Mat4; tan: number; aspect: number; time: number; hasCrowd: boolean; hasDust: boolean;
  right: Vec3; up: Vec3; forward: Vec3; cars: CarPart[];
}

export class Light {
  /** False on the rare computer that can't draw HDR. The renderer then stays on Low. */
  static works(gl: WebGL2RenderingContext) { return !!gl.getExtension("EXT_color_buffer_float") && gl.getParameter(gl.MAX_ARRAY_TEXTURE_LAYERS) >= 2; }
  private lit; private litCrowd; private ground; private surf: WebGLTexture; private land: WebGLTexture; private roads: WebGLTexture; private depth; private crowdDepth; private sky; private dust; private ao; private aoBlur; private bright; private down; private up; private final;
  private empty: WebGLVertexArrayObject; private raw: WebGLSampler; private hill: WebGLTexture; private open: WebGLTexture;
  private shadowTex: WebGLTexture | null = null; private shadowFb: WebGLFramebuffer[] = []; private shadowSize = 0;
  private w = 0; private h = 0; private free: (() => void)[] = []; private samples: number;
  private ms!: WebGLFramebuffer; private hdr!: Target; private depthHalf!: Target; private aoA!: Target; private aoB!: Target; private bloom: Target[] = [];
  private axes: [Vec3, Vec3, Vec3]; private nature: Nature; private garage: Garage;

  constructor(private gl: WebGL2RenderingContext, private scene: Scene, baked: GroundLight) {
    const P = scene.program, V = scene.vs;
    this.lit = P(V.model, LIT_FS); this.litCrowd = P(V.crowd, LIT_FS); this.ground = P(V.model, GROUND_FS); this.depth = P(V.model, V.depthFs); this.crowdDepth = P(V.crowd, V.depthFs);
    this.sky = P(V.sky, LIT_SKY_FS); this.dust = P(V.dust, LIT_DUST_FS);
    this.ao = P(FULL_VS, AO_FS); this.aoBlur = P(FULL_VS, AO_BLUR_FS); this.bright = P(FULL_VS, BRIGHT_FS); this.down = P(FULL_VS, DOWN_FS); this.up = P(FULL_VS, UP_FS); this.final = P(FULL_VS, FINAL_FS);
    this.empty = gl.createVertexArray()!;
    this.raw = gl.createSampler()!; // reads plain depths from the shadow maps, next to the normal compare lookup
    for (const [k, v] of [[gl.TEXTURE_COMPARE_MODE, gl.NONE], [gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.samplerParameteri(this.raw, k, v);
    this.hill = this.texture(gl.RG16F, HILL_N, HILL_N, gl.LINEAR); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, HILL_N, HILL_N, gl.RG, gl.FLOAT, baked.hill);
    this.open = this.texture(gl.R8, AO_N, AO_N, gl.LINEAR); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, AO_N, AO_N, gl.RED, gl.UNSIGNED_BYTE, baked.open);
    this.land = this.texture(gl.RGBA16F, N + 1, N + 1, gl.LINEAR); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, N + 1, N + 1, gl.RGBA, gl.FLOAT, baked.land);
    this.roads = this.texture(gl.RGBA8, ROAD_N, ROAD_N, gl.LINEAR); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, ROAD_N, ROAD_N, gl.RGBA, gl.UNSIGNED_BYTE, baked.roads);
    this.surf = makeSurfaces(gl, P, 6); this.nature = new Nature(gl, P, scene.world, this.surf); this.garage = new Garage(gl, P);
    this.samples = Math.min(4, (gl.getInternalformatParameter(gl.RENDERBUFFER, gl.RGBA16F, gl.SAMPLES) as Int32Array)[0] ?? 0);
    const z = LOW_SUN, x = norm(cross([0, 1, 0], z)); this.axes = [x, cross(z, x), z];
  }

  private texture(format: number, w: number, h: number, filter: number) {
    const gl = this.gl, t = gl.createTexture()!;
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, format, w, h);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, filter], [gl.TEXTURE_MAG_FILTER, filter], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    return t;
  }
  private target(format: number, w: number, h: number, filter: number, depth = false): Target {
    const gl = this.gl, tex = this.texture(format, w, h, filter), fb = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, depth ? gl.DEPTH_ATTACHMENT : gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    if (depth) gl.drawBuffers([gl.NONE]);
    this.free.push(() => { gl.deleteTexture(tex); gl.deleteFramebuffer(fb); });
    return { tex, fb, w, h };
  }
  /** Gives the memory back when the player goes to Low. */
  release() {
    this.free.forEach((f) => f()); this.free = []; this.w = this.h = 0;
    this.gl.deleteTexture(this.shadowTex); this.shadowFb.forEach((f) => this.gl.deleteFramebuffer(f)); this.shadowTex = null; this.shadowFb = []; this.shadowSize = 0;
  }
  private resize(w: number, h: number) {
    if (w === this.w && h === this.h) return;
    const gl = this.gl; this.free.forEach((f) => f()); this.free = []; this.w = w; this.h = h;
    const color = gl.createRenderbuffer()!, depth = gl.createRenderbuffer()!, ms = this.ms = gl.createFramebuffer()!;
    gl.bindRenderbuffer(gl.RENDERBUFFER, color); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, this.samples, gl.RGBA16F, w, h);
    gl.bindRenderbuffer(gl.RENDERBUFFER, depth); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, this.samples, gl.DEPTH_COMPONENT24, w, h);
    gl.bindFramebuffer(gl.FRAMEBUFFER, ms);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, color); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);
    this.free.push(() => { gl.deleteRenderbuffer(color); gl.deleteRenderbuffer(depth); gl.deleteFramebuffer(ms); });
    this.hdr = this.target(gl.RGBA16F, w, h, gl.LINEAR);
    const hw = (w + 1) >> 1, hh = (h + 1) >> 1;
    this.depthHalf = this.target(gl.DEPTH_COMPONENT24, hw, hh, gl.NEAREST, true);
    this.aoA = this.target(gl.RG16F, hw, hh, gl.NEAREST); this.aoB = this.target(gl.RG16F, hw, hh, gl.NEAREST);
    this.bloom = Array.from({ length: 5 }, (_, i) => this.target(gl.R11F_G11F_B10F, Math.max(1, w >> (i + 2)), Math.max(1, h >> (i + 2)), gl.LINEAR));
  }
  private shadows(size: number) {
    if (size === this.shadowSize) return;
    const gl = this.gl; gl.deleteTexture(this.shadowTex); this.shadowFb.forEach((f) => gl.deleteFramebuffer(f));
    this.shadowSize = size; this.shadowTex = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.shadowTex); gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1, gl.DEPTH_COMPONENT24, size, size, 2);
    for (const [k, v] of [[gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE], [gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D_ARRAY, k, v);
    this.shadowFb = [0, 1].map((layer) => {
      const fb = gl.createFramebuffer()!; gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, this.shadowTex, 0, layer); gl.drawBuffers([gl.NONE]);
      return fb;
    });
  }
  /** View from the sun on a box around a point. Moves in whole shadow pixels, so edges don't crawl while driving. */
  private sunView(at: Vec3, rx: number, ry: number, range: number, size: number) {
    const [X, Y, Z] = this.axes, snap = (v: number, px: number) => Math.round(v / px) * px, x = snap(dot(X, at), (2 * rx) / size), y = snap(dot(Y, at), (2 * ry) / size), z = dot(Z, at), d = range / 2;
    const m = (a: number, b: number, c: number, e: number) => new Float32Array([X[0] * a, Y[0] * b, Z[0] * c, 0, X[1] * a, Y[1] * b, Z[1] * c, 0, X[2] * a, Y[2] * b, Z[2] * c, 0, -x * a + e, -y * b + e, -z * c + e, 1]);
    return { draw: m(1 / rx, 1 / ry, -1 / d, 0), read: m(0.5 / rx, 0.5 / ry, -0.5 / d, 0.5), size: [2 * rx, 2 * ry, range] };
  }
  private bind(unit: number, tex: WebGLTexture | null, kind: number = this.gl.TEXTURE_2D) { this.gl.activeTexture(this.gl.TEXTURE0 + unit); this.gl.bindTexture(kind, tex); }
  private full(prog: Prog, to: Target | null, inputs: Record<string, WebGLTexture>, set?: (u: Prog["u"]) => void) {
    const gl = this.gl; gl.bindFramebuffer(gl.FRAMEBUFFER, to?.fb ?? null); gl.viewport(0, 0, to?.w ?? this.w, to?.h ?? this.h); gl.useProgram(prog.p);
    Object.entries(inputs).forEach(([name, tex], i) => { this.bind(i, tex); gl.uniform1i(prog.u[name], i); });
    set?.(prog.u); gl.bindVertexArray(this.empty); gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  /** far: how far the detailed trees and houses are drawn, 0 = plain ones instead, and plain cars. */
  private depths(vp: Mat4, f: Frame, ground: boolean, far: number) {
    const gl = this.gl;
    gl.useProgram(this.depth.p); gl.uniformMatrix4fv(this.depth.u.uVP, false, vp); if (far) this.garage.depth(this.depth.u, f.cars); else this.scene.solids(this.depth.u); if (ground) this.scene.ground(this.depth.u);
    if (f.hasCrowd) { gl.useProgram(this.crowdDepth.p); gl.uniformMatrix4fv(this.crowdDepth.u.uVP, false, vp); this.scene.crowd(); }
    if (far) this.nature.depth(vp, f.eye, far, f.time);
  }

  render(f: Frame, q: LightLevel) {
    const gl = this.gl;
    this.resize(f.w, f.h); this.shadows(Math.min(q.shadow, gl.getParameter(gl.MAX_TEXTURE_SIZE)));

    // 1. Shadow maps: a sharp one around the car, a wide one for the rest.
    const dir = norm([f.look[0] - f.eye[0], 0, f.look[2] - f.eye[2]]), S = this.shadowSize;
    const near = this.sunView([f.focus[0] + dir[0] * 10, f.focus[1], f.focus[2] + dir[2] * 10], 26, 17, 170, S), wide = this.sunView([f.focus[0] + dir[0] * 60, f.focus[1], f.focus[2] + dir[2] * 60], 150, 75, 560, S);
    [near, wide].forEach((v, i) => { gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFb[i]); gl.viewport(0, 0, S, S); gl.clear(gl.DEPTH_BUFFER_BIT); this.depths(v.draw, f, false, i ? 0 : 1e9); });

    // 2. Ambient occlusion at half size, from a quick depth picture.
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.depthHalf.fb); gl.viewport(0, 0, this.depthHalf.w, this.depthHalf.h); gl.clear(gl.DEPTH_BUFFER_BIT);
    this.depths(f.vp, f, true, 60);
    gl.disable(gl.DEPTH_TEST);
    this.full(this.ao, this.aoA, { uDepth: this.depthHalf.tex }, (u) => { gl.uniform2f(u.uProj, f.tan * f.aspect, f.tan); gl.uniform1f(u.uPixels, this.depthHalf.h / (2 * f.tan)); gl.uniform1i(u.uN, q.ao); });
    this.full(this.aoBlur, this.aoB, { uTex: this.aoA.tex });
    gl.enable(gl.DEPTH_TEST);

    // 3. The scene, in HDR with smooth edges.
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.ms); gl.viewport(0, 0, f.w, f.h); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    this.bind(0, this.shadowTex, gl.TEXTURE_2D_ARRAY); this.bind(1, this.shadowTex, gl.TEXTURE_2D_ARRAY); gl.bindSampler(1, this.raw);
    this.bind(2, this.aoB.tex); this.bind(3, this.hill); this.bind(4, this.open); this.bind(5, this.land); this.bind(6, this.roads); this.bind(7, this.surf, gl.TEXTURE_2D_ARRAY);
    const carA = new Float32Array(24), carB = new Float32Array(24), cars = f.cars.filter((c) => !c.wheel).slice(0, 6);
    cars.forEach(({ m, brake }, i) => { // where the car is, and its two flat axes
      const s = Math.hypot(m[0], m[2]) || 1, l = Math.hypot(m[8], m[10]) || 1;
      carA.set([m[12], m[13], m[14], brake], i * 4); carB.set([m[0] / s, m[2] / s, m[8] / l, m[10] / l], i * 4);
    });
    const use = ({ p, u }: Prog) => {
      gl.useProgram(p); gl.uniformMatrix4fv(u.uVP, false, f.vp); gl.uniform3fv(u.uEye, f.eye); gl.uniform1f(u.uTime, f.time); gl.uniform1f(u.uBoost, 1);
      gl.uniformMatrix4fv(u.uSunM, false, [...near.read, ...wide.read]); gl.uniform3fv(u.uSize, [...near.size, ...wide.size]);
      const [X, Y, Z] = this.axes; gl.uniformMatrix3fv(u.uSunAxes, false, [...X, ...Y, ...Z]);
      ["uShadow", "uDepths", "uAO", "uHill", "uOpen", "uLand", "uRoads", "uSurf"].forEach((n, i) => { if (u[n]) gl.uniform1i(u[n], i); });
      gl.uniform1i(u.uTaps, q.taps); gl.uniform1i(u.uSearch, q.search); gl.uniform1i(u.uKind, 0);
      gl.uniform4fv(u.uCarA, carA); gl.uniform4fv(u.uCarB, carB); gl.uniform1i(u.uCars, cars.length);
      return u;
    };
    if (f.hasCrowd) { gl.uniform1f(use(this.litCrowd).uBoost, 1.35); this.scene.crowd(); } // a little brighter, so zombies stand out in the shade
    this.garage.draw(use, f.cars); this.nature.props(use, f.vp, f.eye);
    this.scene.ground(use(this.ground)); this.nature.plants(use, f.vp, f.eye, q.grass);
    const u = use(this.lit); gl.uniform1i(u.uKind, 1); this.scene.sea(u);
    gl.bindSampler(1, null);

    gl.useProgram(this.sky.p); gl.depthFunc(gl.LEQUAL);
    const a = f.tan * f.aspect; gl.uniform3f(this.sky.u.uR, f.right[0] * a, f.right[1] * a, f.right[2] * a); gl.uniform3f(this.sky.u.uU, f.up[0] * f.tan, f.up[1] * f.tan, f.up[2] * f.tan); gl.uniform3fv(this.sky.u.uF, f.forward);
    gl.bindVertexArray(this.empty); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.depthFunc(gl.LESS);
    if (f.hasDust) { gl.useProgram(this.dust.p); gl.uniformMatrix4fv(this.dust.u.uVP, false, f.vp); gl.uniform1f(this.dust.u.uH, f.h / (2 * f.tan)); this.scene.dust(this.dust.u); }
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.ms); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, this.hdr.fb);
    gl.blitFramebuffer(0, 0, f.w, f.h, 0, 0, f.w, f.h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER, [gl.COLOR_ATTACHMENT0, gl.DEPTH_ATTACHMENT]);

    // 4. Bloom from the brightest spots, then exposure and tone mapping.
    gl.disable(gl.DEPTH_TEST);
    const B = this.bloom; this.full(this.bright, B[0], { uTex: this.hdr.tex });
    for (let i = 1; i < B.length; i++) this.full(this.down, B[i], { uTex: B[i - 1].tex });
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
    for (let i = B.length - 1; i > 0; i--) this.full(this.up, B[i - 1], { uTex: B[i].tex });
    gl.disable(gl.BLEND);
    this.full(this.final, null, { uTex: this.hdr.tex, uBloom: B[0].tex });
    gl.enable(gl.DEPTH_TEST);
  }
}
