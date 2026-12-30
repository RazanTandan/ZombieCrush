// The ground and roads of Medium and High. The real shape of the ground is not touched: physics uses it.
// This only decides the colour, bumps and shine of every pixel.
import { SHADE } from "./shade";
import { SURF_GLSL } from "./surfaces";

/** Shared with the grass, so grass and ground always agree. land: normal x, normal z, height. roads: distance to the main road and to the side roads. */
export const LAND = `
uniform sampler2D uLand, uRoads;
vec4 land(vec2 p){ return texture(uLand, (p * .5 + 128.5) / 257.); }
vec3 tint(vec3 c){ return pow(c, vec3(2.2)); }
/** Large clouds of dry and greener grass, and of bare soil. */
vec4 patches(vec2 p){ return vec4(texture(uSurf, vec3(p / 71., float(CLOUDS))).rg, texture(uSurf, vec3(p.yx / 17. + .37, float(CLOUDS))).rg); }
vec3 grassColor(vec4 k){ return mix(mix(tint(vec3(.60,.52,.33)), tint(vec3(.69,.59,.39)), smoothstep(.4, .6, k.y)), tint(vec3(.46,.45,.29)), smoothstep(.42, .62, k.x)); }
float grassy(vec4 k){ return smoothstep(.36, .56, k.x * .45 + k.z * .55); }
float roadAt(vec4 r, vec4 k){ return 1. - smoothstep(2.7, 4.7, min(r.r, r.g) * 10. + (k.z - .5) * 3.2 + (k.w - .5) * 1.6); }
float sandAt(float h, vec4 k){ return smoothstep(2.5, 1.7, h + (k.w - .5) * 1.6); }
float rockAt(float up, vec4 k){ return smoothstep(.87, .77, up + (k.w - .5) * .12); }
`;

export const GROUND_FS = SHADE + SURF_GLSL + LAND + `
in vec3 vW; flat in vec3 vC; out vec4 o;
uniform sampler2D uOpen;
vec2 P, DX, DY;
/** Two sizes of the same surface over each other, so the eye can't find the repeat. k: how much the larger one shows. */
vec4 two(int l, float size, float k){ vec4 a = surf(l, size, P, DX, DY); mat2 r = mat2(.8, .6, -.6, .8); vec4 b = surf(l, size * 3.7, r * P + 1.7, r * DX, r * DY); b.yz = b.yz * r; return vec4(mix(a.x, b.x, .3 + k * .15), a.yz * .9 + b.yz * .45 * k, mix(a.w, b.w, .3 * k)); }
/** Wheel ruts along a road: how deep, and which way they slope. d: distance to the middle of the road, g: direction in which it grows. */
vec3 ruts(float d, vec2 g, float along, float near, float wob){
  float x = d + wob, deep = 0., slope = 0.; // one deep pair of ruts and a shallower one beside it
  for (int k = 0; k < 2; k++) { float c = k == 0 ? .82 : 1.75, w = k == 0 ? .24 : .17, a = k == 0 ? 1. : .45, e = (x - c) / w, q = a * exp(-e * e * e * e); deep += q; slope += q * e * e * e * 4. / w * .05; }
  float lug = sin(along * 6.2832 * 24. + abs(x - .82) * 34.) * near; // prints of the tread
  return vec3(slope * g, deep * (1. + lug * .16));
}
void main(){
  vec3 d = vW - uEye; float dist = length(d); d /= dist; P = vW.xz; DX = dFdx(P); DY = dFdy(P);
  vec3 flatN = normalize(cross(dFdx(vW), dFdy(vW))); vec4 L = land(P), K = patches(P), R = texture(uRoads, P / 512. + .5);
  vec3 N = vec3(L.x, sqrt(max(1. - dot(L.xy, L.xy), .01)), L.y);
  float road = roadAt(R, K), sand = sandAt(L.z, K) * (1. - road), rock = rockAt(N.y, K) * (1. - road), plain = (1. - road) * (1. - sand) * (1. - rock);
  float grass = plain * grassy(K), dry = smoothstep(.47, .58, K.y * .6 + K.w * .4), near = 1. - smoothstep(9., 26., dist);
  sand *= 1. - rock;
  float want[5] = float[5](grass, (plain - grass) + road * (1. - dry), road * dry, sand, rock);
  vec4 S[5]; float top = 0.;
  if (want[0] > .02) { S[0] = two(GRASS, GRASS_SIZE, 1.); want[0] += S[0].w * .5; top = max(top, want[0]); }
  if (want[1] > .02) { S[1] = two(GRAVEL, GRAVEL_SIZE, 0.); want[1] += S[1].w * .5; top = max(top, want[1]); }
  if (want[2] > .02) { S[2] = two(MUD, MUD_SIZE, .5); want[2] += S[2].w * .5; top = max(top, want[2]); }
  if (want[3] > .02) { S[3] = two(SAND, SAND_SIZE, 1.); want[3] += S[3].w * .5; top = max(top, want[3]); }
  if (want[4] > .02) { S[4] = two(ROCK, ROCK_SIZE, 1.); want[4] += S[4].w * .5; top = max(top, want[4]); }
  // The highest bumps win where two surfaces meet: grass over soil, stones over sand.
  vec3 base = vec3(0.); vec2 bump = vec2(0.); float all = 0., rough = 0., hollow = 0.;
  for (int k = 0; k < 5; k++) {
    float w = want[k] > .02 ? max(want[k] - top + .22, 0.) : 0.; if (w <= 0.) continue;
    vec4 s = S[k]; vec3 c; float r = .92;
    if (k == 0) c = grassColor(K) * mix(.42, 1.32, s.x);
    else if (k == 1) { c = mix(tint(vec3(.49,.385,.29)), tint(vec3(.60,.475,.355)), K.z) * mix(.55, 1.35, s.x); c = mix(c, tint(vec3(.55,.49,.43)) * mix(.5, 1.25, s.x), smoothstep(.36, .46, s.w) * .8); r = .85; }
    else if (k == 2) { c = mix(tint(vec3(.60,.44,.32)), tint(vec3(.72,.57,.43)), s.x) * mix(.35, 1.06, smoothstep(.12, .6, s.w)); r = .8; }
    else if (k == 3) { float wet = smoothstep(.75, .12, L.z + (K.z - .5) * .4); c = mix(tint(vec3(.71,.59,.44)), tint(vec3(.80,.685,.52)), s.x) * mix(1., .45, wet); r = mix(.9, .38, wet); s.yz *= 1. - wet * .7; }
    else { c = mix(tint(vec3(.42,.37,.33)), tint(vec3(.64,.57,.49)), s.x) * mix(.5, 1.1, s.w); r = .78; }
    base += c * w; bump += s.yz * w; rough += r * w; hollow += s.w * w; all += w;
  }
  base /= all; bump /= all; rough /= all; hollow /= all;
  if (road > .01) {
    const float E = 1. / 1024.; vec2 rx = texture(uRoads, P / 512. + .5 + vec2(E, 0.)).rg - R.rg, rz = texture(uRoads, P / 512. + .5 + vec2(0., E)).rg - R.rg; // 10 m per unit, half a metre per step
    float along = atan(R.b * 2. - 1., R.a * 2. - 1.) / 6.2832, wob = (K.w - .5) * .7;
    vec3 a = ruts(R.r * 10., vec2(rx.r, rz.r) * 20., along, near, wob), b = ruts(R.g * 10., vec2(rx.g, rz.g) * 20., along, near, -wob);
    float deep = max(a.z, b.z) * road * smoothstep(.15, .4, K.x * .4 + K.z * .6); deep = min(deep, 1.2); bump = bump * (1. - .75 * min(deep, 1.)) + (a.xy + b.xy) * road;
    base = mix(base, tint(vec3(.44,.335,.25)) * mix(.7, 1.15, K.w) * (.9 + .5 * (deep - 1.) * step(1., deep)), min(deep, 1.) * .8); rough -= .14 * min(deep, 1.); // packed smooth by wheels
  }
  bump *= 1. - smoothstep(22., 95., dist) * .85;
  vec3 n = normalize(N - vec3(bump.x, 0., bump.y));
  float under = max(-vW.y, 0.); // under water: the light turns green-blue, and moving bright lines dance on the sand
  if (under > 0.) { float a = surf(WATER, 3.1, P + uTime * vec2(.35, .22), DX, DY).x, b = surf(WATER, 2.3, P.yx - uTime * vec2(.27, .31), DX.yx, DY.yx).x; base *= exp(-under * vec3(1.5, .42, .36)) * (1. + 2.6 * pow(clamp(1. - abs(a - b) * 5., 0., 1.), 3.) * smoothstep(0., .5, under) * exp(-under * .5)); }
  BACK = -2.; // slopes get dark gradually, along the smooth ground
  float open = texture(uOpen, P / 512. + .5).r, ao = occlusion(), sun = max(dot(n, SUN), 0.) * smoothstep(-.24, .02, dot(N, SUN)) * sunlight(vW, flatN, n, dist);
  ao = min(ao, open * mix(1., ao, .5)) * underCars(vW) * mix(.72, 1.06, smoothstep(.05, .5, hollow));
  vec3 col = lit(base, n, -d, rough, vec3(.035), sun * mix(.8, 1.05, smoothstep(0., .4, hollow)), ao, 1.) + base * lamps(vW, n);
  o = vec4(squeeze(haze(col, d, dist)), 1.);
}`;
