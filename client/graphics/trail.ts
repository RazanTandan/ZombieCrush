// What cars leave behind on Medium and High: dust in the sun, flying dirt and tyre marks.
import type { Vec3 } from "../../shared/math";
import type { World } from "../../shared/world";
import type { Prog } from "./light";
import { SCENE, SHADE } from "./shade";
import { SURF_GLSL } from "./surfaces";

/** One particle: place, size, colour, strength, a number of its own, what it is, and its age in seconds. */
export const SPECK = 11, CLOUD = 0, CLOD = 1, SMOKE = 2, FIRE = 3; // a cloud of dust, a solid bit of dirt, smoke that turns while it grows, a flame
/** Long thin things, for guns: an empty shell, a spark, a splinter of wood, the flame in front of a barrel, and the star around it. Instead of a colour they have the way they lie: half their length in metres. Their size is half their width. */
export const SHELL = 4, SPARK = 5, ZAP = 5.25, CHIP = 6, TONGUE = 7, STAR = 8, FLARE = 8.25; // ZAP: a blue spark, from a broken electric car. FLARE: the glow with it

/** A flat piece of cloud that always faces the camera. The sun is looked up once per cloud, which is enough for something this soft. */
export const CLOUD_VS = SCENE + `
layout(location=0) in vec4 aP; layout(location=1) in vec4 aC; layout(location=2) in vec3 aS;
uniform mat4 uVP; uniform vec3 uR, uU, uSunSide; out vec2 vP, vN; flat out vec2 vSun; flat out vec3 vLit, vShade, vHaze; flat out vec4 vA; out float vZ;
void main(){
  vP = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2. - 1.; bool clod = aS.y == 1., smoke = aS.y > 1.5; float turn = (aS.x - .5) * 2.4; turn += sign(turn) * .5;
  float a = aS.x * 6.28 + (clod ? uTime * 9. : smoke ? aS.z * turn : 0.), c = cos(a), s = sin(a); vec2 r = vec2(vP.x * c - vP.y * s, vP.x * s + vP.y * c), t = clod ? r : vP;
  vN = smoke ? r : vP; vec2 l = uSunSide.xy * .3; vSun = vec2(l.x * c - l.y * s, l.x * s + l.y * c); // smoke: the pattern turns, the light on it stays where the sun is
  vec3 mid = aP.xyz, w = mid + (uR * t.x + uU * t.y) * aP.w * .5, d = mid - uEye; float dist = length(d); d /= dist; bool rod = aS.y > 3.5; float thin = 1.;
  if (rod && aS.y < 7.5) { // lies along aC, and turns its flat side to the camera
    vec3 side = cross(aC.rgb, d); float l = length(side); side = l > 1e-5 ? side / l : uR; float wide = max(aP.w, dist * .0007); thin = aP.w / wide; vN = vP; w = mid + aC.rgb * vP.y + side * wide * vP.x - cross(side, d) * wide * vP.y * .6; vSun = vec2(dot(SUN, side), dot(SUN, -d)); // never thinner than about a pixel, or it would flicker
  } else if (rod) { vN = vP; w = mid + (uR * vP.x + uU * vP.y) * aP.w; }
  float sun = smoothstep(-.5, .5, mid.y - texture(uHill, mid.xz / 512. + .5).r); vec3 q = (uSunM[0] * vec4(mid, 1.)).xyz; float k = 0.;
  if (max(abs(q.x - .5), abs(q.y - .5)) > .49) { q = (uSunM[1] * vec4(mid, 1.)).xyz; k = 1.; }
  if (max(abs(q.x - .5), abs(q.y - .5)) < .49) sun *= texture(uShadow, vec4(q.xy, k, q.z - .001)) * .8 + .2; // light also comes in from the sides
  vec3 base = pow(rod ? aS.y < 4.5 ? vec3(.86,.62,.27) : vec3(.70,.55,.38) : aC.rgb, vec3(2.2)); float to = max(dot(d, SUN), 0.);
  vLit = base * SUN_COL * sun * (clod ? .5 : rod ? 1. : .85 + 1.6 * pow(to, 6.)); vShade = base * ambient(vec3(0., .6, 0.)) * (clod ? .8 : 1.); if (aS.y == 3.) { vLit = base * 7.; vShade = vec3(0.); } // a flame gives its own light
  float air = airAmount(uEye.y, mid.y, dist); vHaze = sky(normalize(vec3(d.x, max(d.y, .02), d.z))) * air + airGlow(d, dist, OPEN); vA = vec4(aC.a * thin * smoothstep(.6, 2.6, dist), aS.xy, 1. - air);
  gl_Position = uVP * vec4(w, 1.); vZ = gl_Position.w;
}`;
export const CLOUD_FS = SCENE + SURF_GLSL + `
in vec2 vP, vN; flat in vec2 vSun; flat in vec3 vLit, vShade, vHaze; flat in vec4 vA; in float vZ; out vec4 o; uniform vec3 uSunSide; // the sun as the camera sees it: right, up, towards
void main(){
  float r = dot(vP, vP); vec2 seed = vec2(vA.y, fract(vA.y * 7.13)); vec3 n;
  if (vA.z > 3.5) { // the small things around a gun
    float x = abs(vP.x), up = vP.y * .5 + .5, bulge = sqrt(max(1. - x * x, 0.)), noise = texture(uSurf, vec3(vP * .13 + seed, float(CLOUDS))).r; vec3 c; float a = 1.;
    if (vA.z < 4.5) { float face = max(vP.x * vSun.x + bulge * vSun.y, 0.); c = vLit * (face + 6. * pow(face, 14.)) + vShade * (.5 + .7 * bulge); } // a shiny little cylinder
    else if (vA.z < 5.5) { a = (1. - x * x) * smoothstep(0., .7, up); c = (vA.z > 5.1 ? vec3(.10,.34,1.) : vec3(1.,.50,.16)) * (3. + 22. * a * up); }
    else if (vA.z < 6.5) { if (x > .35 + noise * .9 * (1. - abs(vP.y) * .6)) discard; c = vLit * (.45 + .5 * vP.x * sign(vSun.x)) + vShade; }
    else if (vA.z < 7.5) { float wide = 2.4 * sqrt(up) * (1. - up) * (.65 + .7 * noise); a = smoothstep(1., .15, x / max(wide, .02)) * smoothstep(1., .6, up); c = mix(vec3(1.,.36,.07) * 7., vec3(1.,.82,.45) * 26., a * a * (1. - up)); }
    else if (vA.z > 8.1) { a = pow(max(1. - r, 0.), 2.); c = vec3(.10,.34,1.) * (1. + 16. * a * a); }
    else { float ang = atan(vP.y, vP.x), ray = .26 + .74 * pow(abs(cos(ang * 2.5 + vA.y * 6.28)), 7.) * (.35 + .9 * fract(sin(floor((ang * 2.5 + vA.y * 6.28) / 3.1416 + .5) * 12.9 + vA.y * 78.) * 437.)), q = sqrt(r); a = smoothstep(ray, ray * .1, q); c = mix(vec3(1.,.38,.08) * 6., vec3(1.,.85,.52) * 30., a * a * smoothstep(.55, .0, q)); }
    if (a < .01) discard; o = vec4(squeeze(c * vA.w + vHaze), vA.x * a); return;
  }
  if (vA.z == 1.) { // a clod: a rough little lump
    float edge = .35 + .95 * texture(uSurf, vec3(vP * .09 + seed, float(CLOUDS))).r; vec2 long_ = vec2(1., 1. + vA.y * .7); if (dot(vP * long_, vP * long_) > edge * edge) discard; n = vec3(vP, sqrt(1. - min(r, 1.)));
    o = vec4(squeeze((vLit * max(dot(n, uSunSide) + .35, 0.) + vShade) * vA.w + vHaze), min(1., vA.x * 1.6)); return;
  }
  if (r > 1.) discard;
  float lump = texture(uSurf, vec3(vN * .17 + seed, float(CLOUDS))).r, puff = lump * .6 + texture(uSurf, vec3(vN * .42 + seed.yx, float(CLOUDS))).g * .4;
  bool smoke = vA.z > 1.5; float body = smoothstep(.0, .5, (1. - r) * .75 + (puff - .5) * (smoke ? 2.1 : 1.5) - .06); // ragged edges
  float behind = texelFetch(uAO, ivec2(gl_FragCoord.xy * .5), 0).g - vZ; body *= clamp(behind / .7 + .1, 0., 1.); if (body < .004) discard; // no hard line where it touches the ground
  if (vA.z > 2.5) { float hot = body * (1. - r); o = vec4(squeeze(vLit * vec3(1., .35 + .65 * hot, .25 + .75 * hot * hot) * (.25 + hot) * vA.w + vHaze), vA.x * body); return; }
  n = vec3(vP * .8, .6) + vec3(puff - .5) * .9; float face = clamp(dot(n, uSunSide) * .55 + .5, .08, 1.);
  if (smoke) { // lumps: a place is darker when the smoke is thicker on the side of the sun
    face = clamp(.5 + dot(vP, uSunSide.xy) * .3 + (lump - texture(uSurf, vec3((vN + vSun) * .17 + seed, float(CLOUDS))).r) * 2., .1, 1.05);
  }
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
