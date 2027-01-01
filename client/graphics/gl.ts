// Small WebGL2 renderer. This file holds the models, and the whole Low graphics level: flat colours, sun shadows,
// sunset sky, sea and dust. The lighting of Medium and High is in light.ts.
import { cross, dot, norm, sub, type Quat, type Vec3 } from "../../shared/math";
import type { World } from "../../shared/world";
import { bakeGround } from "./bake";
import { Light, lightPrograms, type Rush, type LightLevel } from "./light";
import { SPECK } from "./trail";
import { blocksIn, type Block } from "./cull";
import type { Horde } from "./undead";
import type { CarPart } from "./paint";
import { HAZE, LOW_SUN } from "./air";
import type { Mesh } from "./mesh";

/**
 * The graphics levels in the menu. Low must keep looking like stage 2. New effects go into Medium and High.
 * sharp: most screen pixels per page pixel. light: settings for light.ts: size of each shadow map,
 * samples for soft shadows (taps) and for finding what blocks the sun (search), samples for ambient occlusion,
 * for sun rays, and how far away grass is drawn, in metres.
 */
export const LEVELS: Record<"low" | "medium" | "high", { sharp: number; light?: LightLevel }> = {
  low: { sharp: 1.5 },
  medium: { sharp: 1.5, light: { shadow: 2048, taps: 12, search: 8, ao: 10, rays: 10, grass: 30 } },
  high: { sharp: 2, light: { shadow: 3072, taps: 24, search: 14, ao: 18, rays: 18, grass: 48 } },
};
export type Level = keyof typeof LEVELS;

export type Mat4 = Float32Array;
export function multiply(a: Mat4, b: Mat4): Mat4 {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
  return o;
}
export function model(p: Vec3, q: Quat): Mat4 {
  const [x, y, z, w] = q;
  return new Float32Array([1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w), 0, 2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w), 0,
    2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y), 0, p[0], p[1], p[2], 1]);
}
function view(eye: Vec3, to: Vec3): Mat4 {
  const z = norm(sub(eye, to)), x = norm(cross([0, 1, 0], z)), y = cross(z, x);
  return new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, eye), -dot(y, eye), -dot(z, eye), 1]);
}
const persp = (fov: number, asp: number, n: number, f: number): Mat4 => {
  const t = 1 / Math.tan(fov / 2); return new Float32Array([t / asp, 0, 0, 0, 0, t, 0, 0, 0, 0, (f + n) / (n - f), -1, 0, 0, (2 * f * n) / (n - f), 0]);
};
const ortho = (s: number, n: number, f: number): Mat4 => new Float32Array([1 / s, 0, 0, 0, 0, 1 / s, 0, 0, 0, 0, 2 / (n - f), 0, 0, 0, (f + n) / (n - f), 1]);

const SUN = norm([-0.62, 0.42, -0.5]);
const COMMON = `#version 300 es
precision highp float;
const vec3 SUN = vec3(${SUN.map((v) => v.toFixed(5)).join(",")});
${HAZE}
const float SAME = .83; // makes the haze as bright here as on Medium and High, which turn light into colours in another way
vec3 hazy(vec3 d){ float s = max(dot(normalize(vec3(d.x, max(d.y, .02), d.z)), EVENING), 0.); return (airColor(d) + vec3(1.,.50,.18) * (pow(s, 7.) * .32 + pow(s, 90.) * .8)) * SAME; }
vec3 sky(vec3 d){
  float h = max(d.y, 0.0), s = max(dot(d, SUN), 0.0);
  vec3 c = mix(vec3(.98,.47,.20), vec3(.74,.42,.34), smoothstep(0., .16, h));
  c = mix(c, vec3(.17,.23,.36), smoothstep(.06, .6, h));
  c += vec3(1.,.55,.2) * (pow(s, 6.) * .28 + pow(s, 60.) * .4);
  return mix(hazy(d) + airGlow(d, 400., OPEN) * SAME, c, smoothstep(.01, .2, h));
}
vec3 tone(vec3 c){ c *= .74; c = c * (2.51*c + .03) / (c * (2.43*c + .59) + .14); return pow(clamp(c,0.,1.), vec3(1./2.2)); }
`;
const VS = COMMON + `
layout(location=0) in vec3 aPos; layout(location=1) in vec4 aCol;
uniform mat4 uModel, uVP; uniform vec3 uPaint;
out vec3 vW; flat out vec3 vC;
void main(){ vec4 w = uModel * vec4(aPos,1.); vW = w.xyz; vC = mix(aCol.rgb, aCol.rgb*uPaint, aCol.a); gl_Position = uVP * w; }`;
// Zombies: one model drawn many times. Each copy has its own place, pose and clothes.
const CROWD_VS = COMMON + `
layout(location=0) in vec3 aPos; layout(location=1) in vec4 aCol; layout(location=2) in float aLimb; // 0 body, 1-2 legs, 3-4 arms
layout(location=3) in vec4 iPos; // x, y, z, yaw
layout(location=4) in vec4 iPose; // step phase, step size, fallen (1 = on its back), arms raised (radians)
layout(location=5) in vec4 iLook; // clothes colour, size
layout(location=6) in float iHurt; // how much of its health is gone, in modes with health
uniform mat4 uVP; out vec3 vW; flat out vec3 vC;
vec3 tilt(vec3 p, float y, float a){ float c = cos(a), s = sin(a); p.y -= y; return vec3(p.x, p.y*c - p.z*s + y, p.y*s + p.z*c); }
void main(){
  vec3 p = aPos; float w = sin(iPose.x) * iPose.y;
  if (aLimb == 1.) p = tilt(p, .88, w); else if (aLimb == 2.) p = tilt(p, .88, -w);
  else if (aLimb == 3.) p = tilt(p, 1.42, -iPose.w + w*.5); else if (aLimb == 4.) p = tilt(p, 1.42, -iPose.w*.85 - w*.5);
  if (aLimb == 0. || aLimb > 2.) { p = tilt(p, .88, .14); p.x += sin(iPose.x) * .06 * (p.y - .88); }
  p = tilt(p, 0., -iPose.z * 1.5); // below 0: on its face
  p.y += min(abs(iPose.z), 1.) * .2;
  p *= iLook.w; float c = cos(iPos.w), s = sin(iPos.w);
  vW = vec3(p.x*c + p.z*s, p.y, p.z*c - p.x*s) + iPos.xyz; vC = mix(aCol.rgb, aCol.rgb*iLook.rgb, aCol.a); gl_Position = uVP * vec4(vW, 1.);
  if (fract(sin(dot(floor(aPos * 23.), vec3(12.99, 78.23, 37.72)) + iLook.w * 91.) * 437.58) < iHurt * .5) vC = mix(vC, vec3(.17,.08,.07), aCol.a > .5 ? .5 : .75); // dark stains, lighter on the shirt: red means runner
}`;
const FS = COMMON + `
in vec3 vW; flat in vec3 vC; out vec4 o;
uniform vec3 uEye; uniform mat4 uSVP; uniform highp sampler2DShadow uShadow; uniform float uTime; uniform int uSea, uFlashes; uniform vec4 uFlash[6]; // the light of guns: where, and how strong
float shadow(vec3 n){
  vec4 s = uSVP * vec4(vW + n * .07, 1.); vec3 c = s.xyz * .5 + .5;
  vec2 e = abs(s.xy); float edge = smoothstep(.82, 1., max(e.x, e.y));
  if (edge >= 1.) return 1.;
  float v = 0.; vec2 px = vec2(1.) / vec2(textureSize(uShadow, 0));
  for (int i = 0; i < 4; i++) v += texture(uShadow, vec3(c.xy + px * (vec2(i & 1, i >> 1) * 1.4 - .7), c.z - .0012));
  return mix(v * .25, 1., edge);
}
void main(){
  vec3 d = vW - uEye; float dist = length(d); d /= dist;
  vec3 col;
  if (uSea == 1) {
    vec2 p = vW.xz; float t = uTime;
    vec3 n = normalize(vec3(sin(p.x*.35+t)*.05 + sin(p.y*.8-t*1.4)*.035, 1., cos(p.y*.3+t*.8)*.05 + sin(p.x*.9+t*1.2)*.035));
    float fr = pow(1. - max(dot(-d, n), 0.), 4.);
    vec3 r = reflect(d, n); r.y = abs(r.y);
    col = mix(vec3(.035,.13,.15), sky(r), .12 + .7*fr) + vec3(1.,.6,.3) * pow(max(dot(r, SUN), 0.), 180.) * 1.4;
  } else {
    vec3 n = normalize(cross(dFdx(vW), dFdy(vW)));
    float sun = max(dot(n, SUN), 0.);
    if (sun > 0.) sun *= shadow(n);
    vec3 base = pow(vC, vec3(2.2));
    vec3 amb = mix(vec3(.30,.22,.19), vec3(.42,.47,.60), n.y*.5+.5);
    col = base * (amb + vec3(2.7,1.55,.82) * sun);
    for (int i = 0; i < uFlashes; i++) { vec3 f = uFlash[i].xyz - vW; float q = dot(f, f); if (q < 120.) col += base * vec3(1.,.60,.26) * uFlash[i].w * .7 * (.25 + .75 * max(dot(n, f) / sqrt(q), 0.)) / (1.7 + q) * smoothstep(120., 30., q); }
  }
  o = vec4(tone(mix(col, hazy(d), airAmount(uEye.y, vW.y, dist)) + airGlow(d, dist, OPEN) * SAME), 1.);
}`;
const CROWD_FS = FS.replace("  o = vec4(tone(", "  dist = hunted(dist); o = vec4(tone(");
const SKY_VS = COMMON + `out vec2 p; void main(){ p = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 4. - 1.; gl_Position = vec4(p, 1., 1.); }`;
const SKY_FS = COMMON + `in vec2 p; out vec4 o; uniform vec3 uR, uU, uF;
void main(){ vec3 d = normalize(uF + uR*p.x + uU*p.y); vec3 c = sky(d); c += vec3(1.,.8,.5) * smoothstep(.9988,.9993,dot(d,SUN)) * 2.; o = vec4(tone(c), 1.); }`;
const DUST_VS = COMMON + `layout(location=0) in vec4 aP; layout(location=1) in vec4 aC; layout(location=2) in vec3 aS; uniform mat4 uVP; uniform float uH; out vec4 a; flat out float glow;
void main(){ gl_Position = uVP * vec4(aP.xyz, 1.); gl_PointSize = min(aP.w * uH / gl_Position.w, 220.); a = aC; glow = aS.y < 1.5 ? 1. : 0.;
  if (aS.y > 3.5) { // the small things around a gun, see trail.ts: here they are only dots
    a.rgb = aS.y < 4.5 ? vec3(.86,.64,.28) : aS.y < 5.1 ? vec3(1.,.82,.45) : aS.y < 5.5 ? vec3(.35,.66,1.) : aS.y < 6.5 ? vec3(.55,.42,.28) : aS.y < 8.1 ? vec3(1.,.55,.16) : vec3(.35,.66,1.); glow = aS.y > 6.5 && aS.y < 8.1 ? 2. : 0.; gl_PointSize = clamp(aP.w * (aS.y > 6.5 ? 2.2 : 4.) * uH / gl_Position.w, 1.5, 120.);
  } }`;
// glow: the first dust let the orange page behind the picture shine through. That is how Low looks, so dust keeps that colour. Smoke must not have it: black smoke would turn orange.
const DUST_FS = COMMON + `in vec4 a; flat in float glow; out vec4 o; void main(){ float r = length(gl_PointCoord - .5) * 2., k = a.a * smoothstep(1., .25, r); if (glow > 1.5) { o = vec4(mix(a.rgb, vec3(1.,.95,.72), smoothstep(.75, .2, r)) * k, k); return; } o = vec4((a.rgb + glow * (1. - k) * vec3(.69,.463,.302)) * k, k); }`;
const DEPTH_FS = `#version 300 es
precision mediump float; void main(){}`;
const LIGHT_VS = { model: VS, sky: SKY_VS, depthFs: DEPTH_FS };

export interface Geo { vao: WebGLVertexArrayObject; count: number; indexed: boolean; blocks?: Block[] }
/** car: how Medium and High draw this car body or wheel. They have their own trees, houses and cars; these models are for Low and for shadows far away. */
export interface Draw { geo: Geo; m: Mat4; paint?: Vec3; car?: Omit<CarPart, "m" | "paint"> }
const SH = 2048, IDENT = model([0, 0, 0], [0, 0, 0, 1]);

export class Renderer {
  gl: WebGL2RenderingContext;
  /** For test/timings.ts: called with a name before each part of the picture, and with nothing after the last. */
  probe?: (part?: string) => void = undefined;
  scale = 1; private level = LEVELS.low; private light?: Light; private shadowTex: WebGLTexture | null = null;
  /** The light of guns that fire, at most 6: x, y, z and how strong. */
  flashes: number[] = [];
  vp: Mat4 = IDENT; private eye: Vec3 = [0, 0, 0];
  private main; private depth; private crowd; private crowdDepth; private crowdGeo?: Geo; private crowdBuf!: WebGLBuffer; private sky; private dust;
  private fb: WebGLFramebuffer; private dustBuf: WebGLBuffer; private dustVao: WebGLVertexArrayObject; private empty: WebGLVertexArrayObject;
  private sea: Geo;

  constructor(private canvas: HTMLCanvasElement, private world: World) {
    const gl = canvas.getContext("webgl2", { antialias: true, powerPreference: "high-performance" });
    if (!gl) throw new Error("webgl");
    this.gl = gl;
    this.main = this.program(VS, FS); this.depth = this.program(VS, DEPTH_FS); this.crowd = this.program(CROWD_VS, CROWD_FS); this.crowdDepth = this.program(CROWD_VS, DEPTH_FS); this.sky = this.program(SKY_VS, SKY_FS); this.dust = this.program(DUST_VS, DUST_FS);
    this.fb = gl.createFramebuffer()!;
    this.setLevel("low");
    this.empty = gl.createVertexArray()!;
    this.dustVao = gl.createVertexArray()!; this.dustBuf = gl.createBuffer()!;
    gl.bindVertexArray(this.dustVao); gl.bindBuffer(gl.ARRAY_BUFFER, this.dustBuf);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, SPECK * 4, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, SPECK * 4, 16); gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 3, gl.FLOAT, false, SPECK * 4, 32);
    const S = 1500;
    this.sea = this.geo(new Float32Array([-S, 0, -S, -S, 0, S, S, 0, -S, S, 0, S, S, 0, -S, -S, 0, S]), new Uint8Array(24));
    gl.enable(gl.DEPTH_TEST);
  }
  /** True on Medium and High. */
  get detailed() { return !!this.level.light; }
  /** The cars as Medium and High draw them. */
  get garage() { return this.light?.garage; }
  /** False on the rare computer that can't show Medium and High. */
  get hdr() { return Light.works(this.gl); }
  /** Tyre marks. Only Medium and High have them. */
  get tracks() { return this.level.light ? this.light?.tracks : undefined; }
  /** Switches the graphics level. Works at any time. */
  setLevel(name: Level) {
    const gl = this.gl; this.level = LEVELS[name];
    if (this.level.light && !this.light) {
      if (Light.works(gl)) { this.prepare(); this.light = this.makeLight(); } else { console.warn("This computer can't show Medium or High graphics."); this.level = LEVELS.low; }
    }
    this.scale = Math.min(devicePixelRatio || 1, this.level.sharp);
    if (this.level.light) { gl.deleteTexture(this.shadowTex); this.shadowTex = null; return; }
    this.light?.release();
    if (this.shadowTex) return;
    this.shadowTex = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.shadowTex);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, SH, SH);
    for (const [k, v] of [[gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.shadowTex, 0);
    gl.drawBuffers([gl.NONE]);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }
  // The scene as light.ts sees it. render() fills in what to draw this frame.
  private now = { casters: [] as Draw[], ground: null as Draw | null };
  private makeLight() {
    return new Light(this.gl, {
      program: (vs, fs) => this.program(vs, fs), vs: LIGHT_VS,
      world: this.world, solids: (u, vp) => { for (const d of this.now.casters) this.draw(d, u, vp); }, ground: (u) => this.draw(this.now.ground!, u),
      dust: this.dustBuf, probe: (part) => this.probe?.(part),
    }, bakeGround(this.world, LOW_SUN));
  }
  /** Hands a shader program to the graphics driver, without waiting for it. */
  private start(vs: string, fs: string) {
    const gl = this.gl, p = gl.createProgram()!;
    for (const [t, s] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]] as const) { const sh = gl.createShader(t)!; gl.shaderSource(sh, s); gl.compileShader(sh); gl.attachShader(p, sh); }
    gl.linkProgram(p); return p;
  }
  private early = new Map<string, WebGLProgram>();
  /** Gets the shader programs of Medium and High ready in the background: seconds of work the first time. Call it until it says true; then setLevel is quick. */
  prepare() {
    const gl = this.gl, X = gl.getExtension("KHR_parallel_shader_compile"); if (this.light || !X) return true;
    if (!this.early.size) for (const [vs, fs] of lightPrograms(LIGHT_VS)) this.early.set(vs + fs, this.start(vs, fs));
    return [...this.early.values()].every((p) => gl.getProgramParameter(p, X.COMPLETION_STATUS_KHR));
  }
  private program(vs: string, fs: string) {
    const gl = this.gl, p = this.early.get(vs + fs) ?? this.start(vs, fs); this.early.delete(vs + fs);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error([...(gl.getAttachedShaders(p) ?? []).map((s) => gl.getShaderInfoLog(s)), gl.getProgramInfoLog(p)].filter(Boolean).join("\n") || "shader");
    const u: Record<string, WebGLUniformLocation | null> = {};
    for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i < n; i++) { const name = gl.getActiveUniform(p, i)!.name.replace("[0]", ""); u[name] = gl.getUniformLocation(p, name); }
    return { p, u };
  }
  geo(pos: Float32Array, col: Uint8Array, idx?: Uint32Array): Geo {
    const gl = this.gl, vao = gl.createVertexArray()!;
    gl.bindVertexArray(vao);
    const buf = (loc: number, d: Float32Array | Uint8Array, n: number, t: number, nz: boolean) => {
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, d as BufferSource, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, n, t, nz, 0, 0);
    };
    buf(0, pos, 3, gl.FLOAT, false); buf(1, col, 4, gl.UNSIGNED_BYTE, true);
    if (idx) { gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx as BufferSource, gl.STATIC_DRAW); }
    gl.bindVertexArray(null);
    return { vao, count: idx ? idx.length : pos.length / 3, indexed: !!idx };
  }
  fromMesh(m: Mesh & { blocks?: Block[] }): Geo { return { ...this.geo(new Float32Array(m.pos), new Uint8Array(m.col.map((v) => Math.min(255, Math.round(v))))), blocks: m.blocks }; }

  /** The model for the crowd; m.limb says which body part each point belongs to. */
  setCrowd(m: Mesh) {
    const gl = this.gl; this.crowdGeo = this.fromMesh(m); this.crowdBuf = gl.createBuffer()!;
    gl.bindVertexArray(this.crowdGeo.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(m.limb), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 1, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.crowdBuf);
    for (let i = 0; i < 4; i++) { gl.enableVertexAttribArray(3 + i); gl.vertexAttribPointer(3 + i, i < 3 ? 4 : 1, gl.FLOAT, false, 52, i * 16); gl.vertexAttribDivisor(3 + i, 1); }
    gl.bindVertexArray(null);
  }
  private drawCrowd(n: number) { this.gl.bindVertexArray(this.crowdGeo!.vao); this.gl.drawArraysInstanced(this.gl.TRIANGLES, 0, this.crowdGeo!.count, n); }

  /** vp: the camera or the sun, whichever looks. What it can't see is left out. */
  private draw(d: Draw, u: Record<string, WebGLUniformLocation | null>, vp = this.vp) {
    const gl = this.gl, some = (from: number, n: number) => (d.geo.indexed ? gl.drawElements(gl.TRIANGLES, n, gl.UNSIGNED_INT, from * 4) : gl.drawArrays(gl.TRIANGLES, from, n));
    gl.uniformMatrix4fv(u.uModel, false, d.m);
    gl.uniform3fv(u.uPaint, d.paint ?? [1, 1, 1]);
    gl.bindVertexArray(d.geo.vao);
    if (d.geo.blocks) for (const b of blocksIn(d.geo.blocks, vp, this.eye)) some(b.from, b.count); else some(0, d.geo.count);
  }

  /** casters are drawn into the shadow map too; ground only receives shadows. */
  render(eye: Vec3, look: Vec3, fov: number, focus: Vec3, ground: Draw, casters: Draw[], dust: Float32Array, dustCount: number, time: number, crowd: Float32Array, crowdCount: number, horde: Horde, rush?: Rush) {
    const gl = this.gl, c = this.canvas;
    const w = Math.round(c.clientWidth * this.scale), h = Math.round(c.clientHeight * this.scale);
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    const V = view(eye, look), asp = w / h, t = Math.tan(fov / 2);
    this.vp = multiply(persp(fov, asp, 0.3, 1400), V); this.eye = eye;
    if (crowdCount && !this.level.light) { gl.bindBuffer(gl.ARRAY_BUFFER, this.crowdBuf); gl.bufferData(gl.ARRAY_BUFFER, crowd.subarray(0, crowdCount * 13), gl.DYNAMIC_DRAW); }
    if (dustCount) { gl.bindBuffer(gl.ARRAY_BUFFER, this.dustBuf); gl.bufferData(gl.ARRAY_BUFFER, dust.subarray(0, dustCount * SPECK), gl.DYNAMIC_DRAW); }
    if (this.level.light) {
      this.now = { casters, ground };
      return this.light!.render({ w, h, eye, look, focus, vp: this.vp, tan: t, aspect: asp, time, horde, dust: dustCount, rush, flashes: this.flashes,
        right: [V[0], V[4], V[8]], up: [V[1], V[5], V[9]], forward: [-V[2], -V[6], -V[10]], cars: casters.flatMap((d) => (d.car ? [{ ...d.car, m: d.m, paint: d.paint ?? [1, 1, 1] }] : [])) }, this.level.light);
    }
    // Snap the shadow area to whole texels so shadow edges don't shimmer.
    const R = 48, snap = (v: number) => Math.round(v / 2) * 2, f = focus.map(snap) as Vec3;
    const svp = multiply(ortho(R, 1, 260), view([f[0] + SUN[0] * 130, f[1] + SUN[1] * 130, f[2] + SUN[2] * 130], f));

    this.probe?.("shadow maps"); gl.bindFramebuffer(gl.FRAMEBUFFER, this.fb); gl.viewport(0, 0, SH, SH); gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.useProgram(this.depth.p); gl.uniformMatrix4fv(this.depth.u.uVP, false, svp);
    for (const d of casters) this.draw(d, this.depth.u, svp);
    if (crowdCount) {
      gl.useProgram(this.crowdDepth.p); gl.uniformMatrix4fv(this.crowdDepth.u.uVP, false, svp); this.drawCrowd(crowdCount);
    }

    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, w, h); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const use = ({ p, u }: typeof this.main) => {
      gl.useProgram(p);
      gl.uniformMatrix4fv(u.uVP, false, this.vp); gl.uniformMatrix4fv(u.uSVP, false, svp);
      gl.uniform3fv(u.uEye, eye); gl.uniform1f(u.uTime, time); gl.uniform1i(u.uShadow, 0); gl.uniform1i(u.uSea, 0); gl.uniform1i(u.uFlashes, this.flashes.length / 4); if (this.flashes.length) gl.uniform4fv(u.uFlash, this.flashes);
      return u;
    };
    this.probe?.("zombies"); if (crowdCount) { use(this.crowd); this.drawCrowd(crowdCount); }
    this.probe?.("cars, trees and houses");
    const u = use(this.main);
    for (const d of casters) this.draw(d, u);
    this.probe?.("ground"); this.draw(ground, u);
    this.probe?.("sea"); gl.uniform1i(u.uSea, 1); this.draw({ geo: this.sea, m: IDENT }, u);

    this.probe?.("sky and clouds"); gl.useProgram(this.sky.p); gl.depthFunc(gl.LEQUAL);
    gl.uniform3f(this.sky.u.uR, V[0] * t * asp, V[4] * t * asp, V[8] * t * asp);
    gl.uniform3f(this.sky.u.uU, V[1] * t, V[5] * t, V[9] * t);
    gl.uniform3f(this.sky.u.uF, -V[2], -V[6], -V[10]);
    gl.bindVertexArray(this.empty); gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.depthFunc(gl.LESS);

    if (dustCount) {
      this.probe?.("dust and dirt"); gl.useProgram(this.dust.p); gl.uniformMatrix4fv(this.dust.u.uVP, false, this.vp); gl.uniform1f(this.dust.u.uH, h / (2 * t));
      gl.bindVertexArray(this.dustVao); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); gl.drawArrays(gl.POINTS, 0, dustCount); gl.depthMask(true); gl.disable(gl.BLEND);
    }
    this.probe?.();
  }
  /** World point to screen pixels, or null when behind the camera. */
  project(p: Vec3): [number, number, number] | null {
    const m = this.vp, w = m[3] * p[0] + m[7] * p[1] + m[11] * p[2] + m[15];
    if (w < 0.5) return null;
    const x = (m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12]) / w, y = (m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13]) / w;
    return [(x * 0.5 + 0.5) * this.canvas.clientWidth, (0.5 - y * 0.5) * this.canvas.clientHeight, w];
  }
}
export { IDENT };
