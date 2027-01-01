// Draws the detailed cars of Medium and High: worn paint with clear coat, bare metal, rust, glass, rubber and lamps.
import type { Vec3 } from "../../shared/math";
import { carInfo, CARS } from "../../cars/list";
import { BLACK, CHROME, FLAT, GLASS, LAMP, PAINT, PLASTIC, RUBBER, RUSTY, STEEL, TAIL } from "../../cars/parts";
import { inView } from "./cull";
import { BENT, breakable, DAMAGE, loose, STEPS, type Hurt } from "./harm";
import type { Mat4 } from "./gl";
import type { Prog } from "./light";
import { CAR_MODELS } from "./models";
import { PIECES } from "./pieces";
import { SHADE } from "./shade";
import { Shape, type Fine } from "./shape";
import { SURF_GLSL } from "./surfaces";

/** One car body or wheel to draw. type: the id of the car. rear: a wheel at the back. dirt and brake: 0 to 1. flip: a wheel on the car's right side, seen in a mirror. piece: something else from pieces.ts instead of the car's own body or wheel. loose: it is not the body of a car. hot: the barrel of a gun after a long burst, 0 to 1. hurt: how damaged the car is, see harm.ts. Without it, it is whole. */
export interface CarPart { type: string; wheel: boolean; rear?: boolean; flip: boolean; piece?: string; loose?: boolean; m: Mat4; paint: Vec3; dirt: number; brake: number; hot?: number; hurt?: Hurt }

const CAR_VS = `#version 300 es
precision highp float; precision highp int;
layout(location=0) in vec3 aPos; layout(location=1) in vec4 aCol; layout(location=2) in vec4 aNor; layout(location=3) in vec2 aUv; layout(location=4) in float aLoose;
uniform mat4 uModel, uVP; out vec3 vW, vN, vO; out vec2 vUv; out float vEdge; flat out vec4 vC;
${BENT}
void main(){ vec3 n = aNor.xyz; vec4 w = uModel * vec4(bent(aPos, n, aLoose), 1.); vW = w.xyz; vN = mat3(uModel) * n; vO = aPos; vUv = aUv; vEdge = aNor.w; vC = vec4(aCol.rgb, floor(aCol.a * 255. + .5)); gl_Position = uVP * w; }`;
/** Only the shape of a damaged car, for shadows and the depth picture. */
const BENT_VS = `#version 300 es
precision highp float; precision highp int;
layout(location=0) in vec3 aPos; layout(location=4) in float aLoose; uniform mat4 uModel, uVP;
${BENT}
void main(){ vec3 n = vec3(0., 1., 0.); gl_Position = uVP * uModel * vec4(bent(aPos, n, aLoose), 1.); }`;
const BENT_FS = `#version 300 es
precision mediump float; void main(){}`;
const CAR_FS = SHADE + SURF_GLSL + DAMAGE + `
in vec3 vW, vN, vO; in vec2 vUv; in float vEdge; flat in vec4 vC; out vec4 o;
uniform mat4 uModel; uniform vec3 uPaint; uniform vec4 uCar; // dirt, brake, 1 for a wheel, how hot a barrel is
vec3 tint(vec3 c){ return pow(c, vec3(2.2)); }
/** What a shiny part reflects: sky, sunlit ground, and a dark uneven line of hills and trees between them. */
vec3 around(vec3 r, float rough){
  float hill = .07 + .05 * sin(r.x * 5. + 1.) + .035 * sin(r.z * 11. + r.x * 7.) + .02 * sin(r.x * 23. - r.z * 19.), s = .015 + rough * .5;
  vec3 land = mix(vec3(.42,.27,.155), vec3(.10,.085,.055), smoothstep(-.28 - s, .02, r.y));
  return mix(land, sky(normalize(vec3(r.x, max(r.y, .03), r.z))), smoothstep(hill - s, hill + s, r.y));
}
float glint(vec3 n, vec3 v, float rough){ vec3 h = normalize(v + SUN); float a = rough * rough, nh = max(dot(n, h), 0.), lh = max(dot(SUN, h), 0.), q = nh * nh * (a * a - 1.) + 1.; return min(a * a / (q * q * max(.1, lh * lh) * (rough * 4. + 2.)), 60.); }
void main(){
  vec3 d = vW - uEye, dx = dFdx(vW), dy = dFdy(vW), n = normalize(vN), flatN = normalize(cross(dx, dy)); float dist = length(d); d /= dist; if (dot(n, flatN) < 0.) n = -n;
  int m = int(vC.a); vec3 base = tint(vC.rgb), glow = vec3(0.); float dirtUp = uCar.x, wheel = uCar.z, fine = 1. - smoothstep(9., 26., dist);
  // The textures run over the car in one slanted direction, the other way round at the back, so they never stretch much.
  vec2 p = vec2(vO.z + .77 * vO.x, vO.y + .64 * vO.x * clamp(vO.z * 1.5 + .4, -1., 1.)), px = dFdx(p), py = dFdy(p); vec3 A = cross(dy, n), B = cross(n, dx); float det = dot(dx, A);
  vec3 T = det == 0. ? vec3(0.) : (A * px.x + B * py.x) / det, U = det == 0. ? vec3(0.) : (A * px.y + B * py.y) / det;
  vec4 k = texture(uSurf, vec3(p / 1.7, float(CLOUDS))), f = texture(uSurf, vec3(p.yx / .42 + .3, float(CLOUDS))); vec2 bump = vec2(0.);
  float metal = 0., rough = .6, coat = 0., much = uHurt.x, deep = 0., claw = 0., gone = 0.; vec3 f0 = vec3(.04); // much: the damage, gone: a piece of glass is missing
  if (much > 0.) { n = mat3(uModel) * dented(vO, n * mat3(uModel), deep); if (much > ${STEPS.scratches.toFixed(2)}) claw = claws(p, much, length(px) + length(py)) * (1. - smoothstep(18., 40., dist)); }
  if (m == ${PAINT} || m == ${RUSTY} || m == ${STEEL}) {
    vec4 r = surf(RUST, RUST_SIZE * .7, p, px, py); vec3 rust = mix(tint(vec3(.23,.135,.095)), tint(vec3(.55,.345,.215)), r.w) * mix(.8, 1.25, k.g), bare = tint(vec3(.56,.54,.51));
    if (m == ${PAINT}) {
      float chip = vEdge * .50 + (k.r - .5) * 1.0 + (f.g - .5) * .95 + (f.a - .5) * .35 + much * .09 + min(deep, .12) * 1.9, off = smoothstep(.46, .52, chip), rim = smoothstep(.38, .46, chip) - off; // paint comes off at the edges first
      float faded = smoothstep(.35, .75, k.g) * .10 * clamp(n.y + .3, 0., 1.); vec3 c = base * tint(uPaint); c = mix(c, vec3(dot(c, vec3(.3,.5,.2))) * 1.2, faded);
      float scratch = smoothstep(.70, .78, texture(uSurf, vec3(p.x / 2.9, p.y * 3.1, float(CLOUDS))).b) * smoothstep(.45, .6, f.r) * fine; c = mix(c, c * 1.5 + .05, scratch * .5);
      c = mix(c, tint(vec3(.62,.60,.56)), rim * .75); float eaten = smoothstep(.40, .60, k.b + (r.x - .5) * .5);
      base = mix(c, mix(bare, rust, eaten), off); metal = off * (1. - eaten); coat = (1. - off) * (1. - rim * .6) * (1. - scratch * .6); rough = mix(.5, mix(.38, .9, eaten), off); bump = r.yz * off * eaten * .8;
      if (much > 0.) { bump += surf(PLASTER, .5, p, px, py).yz * min(deep * 7., .6); base *= 1. - .55 * smoothstep(.0, .35, claw); float cut = smoothstep(.35, .8, claw); base = mix(base, bare * 1.1, cut); metal = mix(metal, .7, cut); coat *= 1. - cut; rough = mix(rough, .4, cut); }
    } else {
      float eaten = m == ${RUSTY} ? smoothstep(.30, .48, r.x * .7 + k.r * .45 + vEdge * -.08) : smoothstep(.60, .74, r.x * .5 + k.r * .6 + vEdge * -.1);
      float brushed = texture(uSurf, vec3(p.x / .9, p.y / .07, float(CLOUDS))).r; vec3 old = m == ${RUSTY} ? tint(vec3(.47,.41,.36)) : bare;
      base *= mix(old * mix(.75, 1.2, brushed), rust, eaten); base *= mix(1., mix(.55, 1.1, smoothstep(.25, .6, k.b)), .7); metal = (1. - eaten) * (m == ${RUSTY} ? .45 : 1.); rough = mix(mix(.34, .55, brushed), .92, eaten); bump = r.yz * eaten;
    }
  } else if (m == ${CHROME}) { metal = 1.; base *= vec3(.80,.79,.77); rough = .1 + .25 * smoothstep(.5, .75, k.r); }
  else if (m == ${PLASTIC}) { base *= vec3(.026,.027,.03) * mix(.8, 1.5, k.r); rough = .55; bump = surf(GRAVEL, .09, p, px, py).yz * .12 * fine; }
  else if (m == ${RUBBER}) { base = vec3(.021,.020,.020) * mix(.8, 1.5, f.r); rough = .82; float rr = length(vO.yz); bump = vec2(0.); base *= 1. + .5 * step(.93, sin(rr * 230.)) * fine; }
  else if (m == ${FLAT}) { rough = .92; base *= mix(.72, 1.15, k.r) * mix(.85, 1.1, f.g); bump = surf(GRASS, .3, p, px, py).yz * .25 * fine; }
  else if (m == ${BLACK}) { base = vec3(.008); rough = .7; }
  else if (m == ${GLASS}) { base = vec3(.012,.016,.018); coat = 1.; rough = .3;
    if (much > ${STEPS.glass.toFixed(2)}) { // webs of cracks. Later pieces fall out, and it is dark behind them
      vec2 c = cracks(p, min((much - ${STEPS.glass.toFixed(2)}) * 2.1 + .18, 1.), length(px) + length(py)); gone = c.y;
      base = mix(base, vec3(.46,.50,.51), c.x * .8); rough = mix(rough, .7, c.x); coat *= 1. - c.x * .7; base = mix(base, vec3(.003), gone); coat *= 1. - gone;
    }
  }
  else { // lamps: ribbed glass over a shiny bowl
    vec2 q = abs(fract(vO.xy * 44.) - .5); float rib = smoothstep(.5, .36, max(q.x, q.y)), seen = pow(max(dot(n, -d), 0.), 1.5); coat = 1.; rough = .3;
    if (m == ${LAMP}) { base = vec3(.62,.60,.54) * mix(.7, 1., rib); glow = vec3(1.,.90,.70) * (1.2 + 7.5 * seen) * mix(.6, 1., rib); float on = vO.x > 0. ? uLamps.x : uLamps.y; glow *= on; base *= .12 + .88 * on; }
    else { base = vec3(.42,.010,.008) * mix(.6, 1., rib) * vC.r; glow = vec3(1.,.006,.004) * vC.r * (.30 + uCar.y * (.9 + 1.5 * seen)) * mix(.55, 1., rib) * uLamps.z; }
  }
  // Dirt: thrown up from the wheels and low on the body. It climbs during a round, but the upper half keeps its colour.
  float low, dust; vec3 soil = mix(tint(vec3(.44,.32,.23)), tint(vec3(.62,.50,.38)), k.g * .6 + f.b * .4);
  if (wheel > .5) { low = .30 + dirtUp * .55 + (f.g - .5) * .7; low = smoothstep(.35, .75, low + .25 * step(float(m), ${RUBBER}.5) * step(${RUBBER}. - .5, float(m))); dust = .25 + dirtUp * .4; }
  else {
    float splash = max(exp(-pow(length(vec2(vO.z - 1.32, vO.y + .35)) / .95, 3.)), exp(-pow(length(vec2(vO.z + 1.28, vO.y + .35)) / 1.05, 3.))); float line = -.30 + dirtUp * .30 + splash * (.16 + dirtUp * .20);
    low = smoothstep(.16, -.14, vO.y - line + (k.r - .5) * .55 + (f.g - .5) * .3) * (.55 + .4 * dirtUp); dust = (.05 + .32 * dirtUp) * smoothstep(.3, .75, k.b * .6 + f.r * .5) * (.45 + .55 * clamp(n.y, 0., 1.));
  }
  if (m == ${GLASS}) { // the wipers keep two arcs clean
    float clean = 0.; if (vC.r > .5) for (int i = 0; i < 2; i++) { float r = length((vUv - vec2(i == 0 ? .22 : .60, -.12)) * vec2(1., .62)); clean = max(clean, smoothstep(.40, .37, r) * smoothstep(.10, .13, r)); }
    dust = (.05 + .17 * dirtUp) * mix(.4, 1.3, k.r) * (1. - clean * .85) + .10 * smoothstep(.2, 0., vUv.y); low *= 1. - clean;
  }
  if (m == ${FLAT}) low *= .55;
  if (m >= ${LAMP} && m <= ${TAIL}) { low *= .35; dust *= .5; }
  if (m == ${BLACK} && vO.z < -2.2) low = dust = 0.; // the end of the exhaust: black soot
  low *= 1. - gone; dust *= 1. - gone;
  if (much > .7) { float soot = smoothstep(.7, .95, much) * smoothstep(1.05, .35, length((vO - vec3(0., .5, 1.45)) / vec3(1.05, .55, .95)) + (k.r - .5) * .9); base *= 1. - .8 * soot; coat *= 1. - soot; } // black from the smoke around the engine
  float dirty = clamp(low + dust, 0., .93); base = mix(base, soil, dirty); metal *= 1. - dirty; coat *= 1. - min(1., dirty * 1.25); rough = mix(rough, .95, dirty); glow *= 1. - low * .7; bump *= 1. - dirty * .5;
  if (uHurt.y > 0.) { // a wreck: black, with grey ash and bare rust, and it glows here and there for a while
    vec3 ash = mix(vec3(.010,.009,.009), vec3(.050,.046,.043), smoothstep(.42, .7, k.g * .6 + f.r * .4)); ash = mix(ash, tint(vec3(.36,.22,.15)), smoothstep(.55, .70, k.b * .65 + f.g * .35) * .55); if (m == ${GLASS}) ash = vec3(.004);
    base = mix(base, ash, uHurt.y); metal *= 1. - uHurt.y; coat *= 1. - uHurt.y; rough = mix(rough, .95, uHurt.y); glow *= 1. - uHurt.y;
    float near = wheel > .5 ? .1 : smoothstep(1.15, .25, length((vO - vec3(0., .25, 1.35)) / vec3(1.25, .7, 1.2))); // it burns where the engine is
    if (m != ${GLASS}) glow += vec3(1.5,.19,.02) * uHurt.z * uHurt.y * near * smoothstep(.50, .78, k.r * .6 + f.g * .4 + .04 * sin(uTime * 1.7 + vO.z * 4.));
  }
  n = normalize(n - (T * bump.x + U * bump.y) * (1. - smoothstep(14., 40., dist))); base *= 1. - .45 * smoothstep(.015, .10, deep); // less light gets into a dent

  float sun = max(dot(n, SUN), 0.) * sunlight(vW, flatN, n, dist), ao = occlusion(), nv = max(dot(n, -d), 0.); if (m == ${BLACK}) ao *= .5;
  vec3 r = reflect(d, n); float open = ao * mix(.55, 1., smoothstep(-.6, .2, r.y)), edge = pow(1. - nv, 5.);
  vec3 col = lit(base * (1. - metal), n, -d, rough, vec3(.025) * (1. - metal) * (1. - coat), sun, ao, 1.) + base * lamps(vW, n);
  if (metal > .01) col += metal * base * (around(r, rough) * open * 1.45 + SUN_COL * sun * glint(n, -d, rough));
  if (coat > .01) { float F = .045 + .75 * edge; if (m == ${GLASS}) F = .17 + .75 * edge; col = col * (1. - F * coat) + coat * (around(r, .06) * F * open + SUN_COL * sun * glint(n, -d, .11) * .035); }
  if (uCar.w > 0.) glow += vec3(1.,.05 + .03 * uCar.w,.004) * uCar.w * smoothstep(.5, 1.05, vO.z) * step(abs(vO.x), .06) * (.7 + .6 * k.r) * .26; // a dull red towards the end of the barrel
  o = vec4(squeeze(haze(col + glow, d, dist)), 1.);
}`;

export const CAR_PROGRAMS = [[CAR_VS, CAR_FS], [BENT_VS, BENT_FS]];
const WHOLE: Hurt = { harm: 0, burnt: 0, heat: 0, side: 1, lamps: [1, 1, 1], swing: 0 };
export class Garage {
  private broken = new Map<string, Fine>(); private paint: Prog; private bent: Prog; private parts: Record<string, { body: Fine; wheel: Fine; rear: Fine }>; private pieces: Record<string, Fine>;
  constructor(private gl: WebGL2RenderingContext, program: (vs: string, fs: string) => Prog) {
    this.paint = program(CAR_VS, CAR_FS); this.bent = program(BENT_VS, BENT_FS);
    const build = (make: (m: Shape) => void) => { const m = new Shape(); make(m); return m.upload(gl); };
    this.parts = Object.fromEntries(CARS.map(({ id }) => { const c = CAR_MODELS[id], wheel = build(c.wheel); return [id, { body: build(c.body), wheel, rear: c.rear ? build(c.rear.wheel) : wheel }]; }));
    this.pieces = Object.fromEntries(Object.entries(PIECES).map(([name, { fine }]) => [name, build(fine)]));
  }
  hasBeaten({ type, piece }: Pick<CarPart, "type" | "piece">) { return this.broken.has(piece ?? carInfo(type).id); }
  /** The body of a damaged car, made when it is needed for the first time. A whole car keeps its own model. */
  beaten({ type, piece }: Pick<CarPart, "type" | "piece">): Fine {
    const id = carInfo(type).id, key = piece ?? id; let g = this.broken.get(key); if (!g) { const m = new Shape(); if (piece) PIECES[piece].fine(m); else CAR_MODELS[id].body(m); this.broken.set(key, g = m.upload(this.gl, breakable(m))); } return g;
  }
  private each(u: Prog["u"], list: CarPart[], vp: Mat4, set?: (c: CarPart) => void) {
    const gl = this.gl;
    for (const c of list) {
      if (!inView(vp, c.m[12], c.m[13], c.m[14], c.wheel ? 0.8 : 3.2)) continue;
      const m = new Float32Array(c.m); if (c.flip) for (let i = 0; i < 3; i++) m[i] *= -1;
      gl.uniformMatrix4fv(u.uModel, false, m); set?.(c);
      const p = this.parts[carInfo(c.type).id], g = c.hurt?.harm && !c.wheel && !c.loose ? this.beaten(c) : c.piece ? this.pieces[c.piece] : !c.wheel ? p.body : c.rear ? p.rear : p.wheel; gl.bindVertexArray(g.vao); gl.drawElements(gl.TRIANGLES, g.count, gl.UNSIGNED_INT, 0);
    }
  }
  /** What the shaders need to know about the damage of a car. Wheels only get burnt. */
  private harm(u: Prog["u"], { hurt: h = WHOLE, wheel }: CarPart) { const gl = this.gl; gl.uniform4f(u.uHurt, wheel ? 0 : h.harm, h.burnt, h.heat, h.side); gl.uniform3fv(u.uLoose, loose(h)); }
  /** Depth only. plain is a program that is already in use, for everything that still has its shape. */
  depth(plain: Prog, list: CarPart[], vp: Mat4) {
    const gl = this.gl, { p, u } = this.bent, changed = (c: CarPart) => !c.wheel && !!c.hurt?.harm, some = list.filter(changed); this.each(plain.u, some.length ? list.filter((c) => !changed(c)) : list, vp); if (!some.length) return;
    gl.useProgram(p); gl.uniformMatrix4fv(u.uVP, false, vp); this.each(u, some, vp, (c) => this.harm(u, c)); gl.useProgram(plain.p);
  }
  draw(use: (p: Prog) => Prog["u"], list: CarPart[], vp: Mat4) {
    const gl = this.gl, u = use(this.paint); this.each(u, list, vp, (c) => { gl.uniform3fv(u.uPaint, c.paint); gl.uniform4f(u.uCar, c.dirt, c.brake, c.wheel ? 1 : 0, c.hot ?? 0); this.harm(u, c); gl.uniform3fv(u.uLamps, (c.hurt ?? WHOLE).lamps); });
  }
}
