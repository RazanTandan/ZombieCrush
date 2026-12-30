// What cars leave behind on Medium and High: dust in the sun, flying dirt and tyre marks.
import type { Vec3 } from "../shared/math";
import type { World } from "../shared/world";
import type { Prog } from "./light";
import { SCENE, SHADE } from "./shade";
import { SURF_GLSL } from "./surfaces";

/** One particle: place, size, colour, strength, a number of its own, and what it is (0 = a cloud of dust, 1 = a solid bit of dirt). */
export const SPECK = 10;

/** A flat piece of cloud that always faces the camera. The sun is looked up once per cloud, which is enough for something this soft. */
export const CLOUD_VS = SCENE + `
layout(location=0) in vec4 aP; layout(location=1) in vec4 aC; layout(location=2) in vec2 aS;
uniform mat4 uVP; uniform vec3 uR, uU; out vec2 vP; flat out vec3 vLit, vShade, vHaze; flat out vec4 vA; out float vZ;
void main(){
  vP = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2. - 1.; float a = aS.x * 6.28 + (aS.y > .5 ? uTime * 9. : 0.), c = cos(a), s = sin(a); vec2 t = aS.y > .5 ? vec2(vP.x * c - vP.y * s, vP.x * s + vP.y * c) : vP;
  vec3 mid = aP.xyz, w = mid + (uR * t.x + uU * t.y) * aP.w * .5, d = mid - uEye; float dist = length(d); d /= dist;
  float sun = smoothstep(-.5, .5, mid.y - texture(uHill, mid.xz / 512. + .5).r); vec3 q = (uSunM[0] * vec4(mid, 1.)).xyz; float k = 0.;
  if (max(abs(q.x - .5), abs(q.y - .5)) > .49) { q = (uSunM[1] * vec4(mid, 1.)).xyz; k = 1.; }
  if (max(abs(q.x - .5), abs(q.y - .5)) < .49) sun *= texture(uShadow, vec4(q.xy, k, q.z - .001)) * .8 + .2; // light also comes in from the sides
  vec3 base = pow(aC.rgb, vec3(2.2)); float to = max(dot(d, SUN), 0.);
  vLit = base * SUN_COL * sun * (aS.y > .5 ? .5 : .85 + 1.6 * pow(to, 6.)); vShade = base * ambient(vec3(0., .6, 0.)) * (aS.y > .5 ? .8 : 1.);
  float air = airAmount(uEye.y, mid.y, dist); vHaze = sky(normalize(vec3(d.x, max(d.y, .02), d.z))) * air + airGlow(d, dist, OPEN); vA = vec4(aC.a * smoothstep(.6, 2.6, dist), aS, 1. - air);
  gl_Position = uVP * vec4(w, 1.); vZ = gl_Position.w;
}`;
export const CLOUD_FS = SCENE + SURF_GLSL + `
in vec2 vP; flat in vec3 vLit, vShade, vHaze; flat in vec4 vA; in float vZ; out vec4 o; uniform vec3 uSunSide; // the sun as the camera sees it: right, up, towards
void main(){
  float r = dot(vP, vP); vec2 seed = vec2(vA.y, fract(vA.y * 7.13)); vec3 n;
  if (vA.z > .5) { // a clod: a rough little lump
    float edge = .35 + .95 * texture(uSurf, vec3(vP * .09 + seed, float(CLOUDS))).r; vec2 long_ = vec2(1., 1. + vA.y * .7); if (dot(vP * long_, vP * long_) > edge * edge) discard; n = vec3(vP, sqrt(1. - min(r, 1.)));
    o = vec4(squeeze((vLit * max(dot(n, uSunSide) + .35, 0.) + vShade) * vA.w + vHaze), min(1., vA.x * 1.6)); return;
  }
  if (r > 1.) discard;
  float puff = texture(uSurf, vec3(vP * .17 + seed, float(CLOUDS))).r * .6 + texture(uSurf, vec3(vP * .42 + seed.yx, float(CLOUDS))).g * .4;
  float body = smoothstep(.0, .5, (1. - r) * .75 + (puff - .5) * 1.5 - .06); // ragged edges
  float behind = texelFetch(uAO, ivec2(gl_FragCoord.xy * .5), 0).g - vZ; body *= clamp(behind / .7 + .1, 0., 1.); // no hard line where it touches the ground
  n = vec3(vP * .8, .6) + vec3(puff - .5) * .9; float face = clamp(dot(n, uSunSide) * .55 + .5, .08, 1.);
  o = vec4(squeeze((vLit * face + vShade) * vA.w + vHaze), vA.x * body);
}`;

const TRACK_VS = SCENE + `
layout(location=0) in vec4 aFrom; layout(location=1) in vec4 aTo; layout(location=2) in vec4 aSide; layout(location=3) in vec4 aInfo; // from + strength, to + strength, sideways at both ends, way so far + time + length
uniform mat4 uVP; out vec2 vT; out float vA; out vec3 vW;
void main(){
  bool end = gl_VertexID > 1; float s = float(gl_VertexID & 1) * 2. - 1.; vec4 p = end ? aTo : aFrom; vec2 side = end ? aSide.zw : aSide.xy;
  vT = vec2(s, aInfo.x + (end ? aInfo.z : 0.)); float age = uTime - aInfo.y; vA = p.w * (1. - smoothstep(aInfo.w * .35, aInfo.w, age));
  vW = p.xyz + vec3(side.x * s, .035, side.y * s); gl_Position = uVP * vec4(vW, 1.); gl_Position.z -= .0009 * gl_Position.w; if (age > aInfo.w || vA <= 0.) gl_Position = vec4(2., 2., 2., 1.);
}`;
const TRACK_FS = SHADE + SURF_GLSL + `
in vec2 vT; in float vA; in vec3 vW; out vec4 o;
void main(){
  float dist = distance(vW, uEye), a = vA * (1. - smoothstep(35., 70., dist)); if (a < .01) discard;
  float x = abs(vT.x), worn = texture(uSurf, vec3(vW.xz * .31, float(CLOUDS))).r, fine = 1. - smoothstep(6., 22., dist);
  float bar = fract(vT.y * 5.2 + x * .9), tread = mix(.62, smoothstep(.12, .3, bar) * smoothstep(.98, .8, bar) * smoothstep(.08, .16, x), fine); // V-shaped blocks, only when close enough to see
  float in_ = smoothstep(.98, .72, x), rim = smoothstep(.62, .86, x) * smoothstep(1., .9, x) * fine;
  float k = a * in_ * smoothstep(.12, .62, worn + a * .35); o = vec4(mix(vec3(1.), vec3(.44,.40,.38), k * (.45 + .55 * tread)) + rim * a * .1, 1.);
}`;

const MAX = 5000, STEP = 12;
export const TRAIL_PROGRAMS = [[CLOUD_VS, CLOUD_FS], [TRACK_VS, TRACK_FS]];
/** Tyre marks: a ring of short strips that lie on the ground. Old ones fade and are then overwritten. */
export class Tracks {
  private prog: Prog; private vao: WebGLVertexArrayObject; private buf: WebGLBuffer; private data = new Float32Array(MAX * 16); private next = 0; private used = 0; private dirty: [number, number] | null = null;
  private last = new Map<number, { p: Vec3; side: [number, number]; way: number; a: number }>();
  constructor(private gl: WebGL2RenderingContext, program: (vs: string, fs: string) => Prog) {
    this.prog = program(TRACK_VS, TRACK_FS); this.vao = gl.createVertexArray()!; this.buf = gl.createBuffer()!;
    gl.bindVertexArray(this.vao); gl.bindBuffer(gl.ARRAY_BUFFER, this.buf); gl.bufferData(gl.ARRAY_BUFFER, this.data.byteLength, gl.DYNAMIC_DRAW);
    for (let i = 0; i < 4; i++) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 64, i * 16); gl.vertexAttribDivisor(i, 1); }
    gl.bindVertexArray(null);
  }
  clear() { this.data.fill(0); this.next = this.used = 0; this.dirty = null; this.last.clear(); }
  /** One wheel on the ground. id: a number for this wheel, a: how strong the mark is (0 lifts the wheel). v: how the wheel moves. */
  roll(id: number, world: World, p: Vec3, v: Vec3, a: number, time: number) {
    const l = this.last.get(id), speed = Math.hypot(v[0], v[2]); if (a <= 0 || speed < 0.4) { if (a <= 0) this.last.delete(id); return; }
    const side: [number, number] = [(v[2] / speed) * 0.15, (-v[0] / speed) * 0.15], at: Vec3 = [p[0], world.ground(p[0], p[2]).h, p[2]];
    if (!l) { this.last.set(id, { p: at, side, way: 0, a: 0 }); return; }
    const long = Math.hypot(at[0] - l.p[0], at[2] - l.p[2]); if (long < (a > 0.5 ? 0.45 : 0.8)) return;
    if (long < 5) { // further than that is a jump or a new start, not a mark
      const i = this.next, o = i * 16; this.data.set([...l.p, l.a, ...at, a, ...l.side, ...side, l.way % 1000, time, long, a > 0.5 ? STEP * 1.6 : STEP], o);
      this.next = (i + 1) % MAX; this.used = Math.min(MAX, this.used + 1); this.dirty = this.dirty ? [Math.min(this.dirty[0], i), Math.max(this.dirty[1], i)] : [i, i];
    }
    this.last.set(id, { p: at, side, way: l.way + long, a: long < 5 ? a : 0 });
  }
  /** After the ground: makes it darker. */
  draw(use: (p: Prog) => Prog["u"]) {
    if (!this.used) return; const gl = this.gl;
    if (this.dirty) { const [a, b] = this.dirty; gl.bindBuffer(gl.ARRAY_BUFFER, this.buf); gl.bufferSubData(gl.ARRAY_BUFFER, a * 64, this.data, a * 16, (b - a + 1) * 16); this.dirty = null; }
    use(this.prog); gl.bindVertexArray(this.vao); gl.enable(gl.BLEND); gl.blendFunc(gl.DST_COLOR, gl.ZERO); gl.depthMask(false);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.used); gl.depthMask(true); gl.disable(gl.BLEND);
  }
}
