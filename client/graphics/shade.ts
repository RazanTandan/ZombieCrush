// Shader code shared by everything Medium and High draw: the sun, the sky, shadows, shade and haze.
import { glv, HAZE, LOW_SUN, SKY } from "./air";

export const LIGHT = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D; precision highp sampler2DArray; precision highp sampler2DArrayShadow;
const vec3 SUN = ${glv(LOW_SUN)}, SUN_COL = vec3(5.6, 3.25, 1.65);
${HAZE}${SKY}/** Light from the whole sky on a surface: cool from above, a little warm near the sunset, brown from the ground. */
vec3 ambient(vec3 n){
  vec3 c = mix(vec3(.36,.28,.24), vec3(.55,.68,.96), n.y * .5 + .5);
  return c + vec3(.34,.17,.08) * max(dot(n, normalize(vec3(SUN.x, 0., SUN.z))), 0.);
}
/** Squeezes HDR colour into 0..1 so that edge smoothing also works next to very bright things. Undone after smoothing. */
vec3 squeeze(vec3 c){ return c / (1. + max(c.r, max(c.g, c.b))); }
vec3 unsqueeze(vec3 c){ return c / max(1. - max(c.r, max(c.g, c.b)), .004); }
`;

/** The camera, the shadow maps and the cars. Works in vertex shaders too; SHADE does not. */
export const SCENE = LIGHT + `
uniform vec3 uEye; uniform float uTime, uBoost;
uniform mat4 uSunM[2]; uniform mat3 uSunAxes; uniform vec3 uSize[2]; // shadow maps: matrix to 0..1, and size in metres
uniform sampler2DArrayShadow uShadow; uniform sampler2DArray uDepths; uniform int uTaps, uSearch;
uniform sampler2D uAO, uHill; uniform vec4 uCarA[6], uCarB[6]; uniform vec2 uCarC[6]; uniform int uCars; uniform vec4 uFlash[6]; uniform int uFlashes; // the light of guns: where, and how strong
`;

/** Sun, shadows, shade and haze: shared by everything that is drawn. */
export const SHADE = SCENE + `
float RAY = -1.; // how much of the air in front of this pixel the sun reaches, see air.ts
float grain(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }
/** Averages with the neighbours in each block of 2 x 2 pixels, which look at different samples. Smoother for free. */
vec2 mates(vec2 v){ vec2 q = vec2(ivec2(gl_FragCoord.xy) & 1); return (dFdx(v * q.x) - dFdx(v * (1. - q.x)) + dFdy(v * q.y)) / 3.; }
struct Spot { vec3 s; vec2 slope; float bias; };
Spot spot(int i, vec3 w, vec3 n){
  vec3 l = n * uSunAxes; Spot p; p.s = (uSunM[i] * vec4(w + n * (i == 0 ? .03 : .1), 1.)).xyz;
  p.slope = clamp(l.xy / max(l.z, .04), -7., 7.);           // how the surface itself tilts away from the sun
  p.bias = (i == 0 ? .015 : .05) + uSize[i].x / float(textureSize(uShadow, 0).x) * (1. + max(abs(p.slope.x), abs(p.slope.y))) * .8;
  return p;
}
vec2 swirl(int k, int n, vec2 rnd){ float a = float(k) * 2.39996 + rnd.x; return vec2(cos(a), sin(a)) * sqrt((float(k) + rnd.y) / float(n)); }
const float REACH[2] = float[2](.5, 1.1);
/** What blocks the sun here: total distance to the blocking samples, and how many there are. */
vec2 blockers(int i, Spot p, vec2 rnd, int tries){
  vec2 sum = vec2(0.); vec3 size = uSize[i];
  for (int k = 0; k < tries; k++){
    vec2 m = swirl(k, tries, rnd) * REACH[i]; float gap = (p.s.z - textureLod(uDepths, vec3(p.s.xy + m / size.xy, float(i)), 0.).r) * size.z + dot(p.slope, m) - p.bias;
    if (gap > 0.) sum += vec2(gap, 1.);
  }
  return sum / float(tries);
}
/** Sun visibility. The further away the thing that blocks the sun, the softer the shadow. */
float shade(int i, Spot p, vec2 rnd, vec2 found, float extra, int taps){
  if (found.y < .001) return 1.;
  if (found.y > .999) return 0.; // the sun is blocked all around: no edge to work out
  vec3 size = uSize[i]; float dot1 = size.x / float(textureSize(uShadow, 0).x), soft = clamp(found.x / found.y * .021, dot1 * .9, REACH[i]) + extra, v = 0.;
  taps = clamp(int(soft / dot1 * 5.), 6, taps); // a sharp edge needs fewer samples than a soft one
  for (int k = 0; k < taps; k++){ vec2 m = swirl(k, taps, rnd) * soft; v += texture(uShadow, vec4(p.s.xy + m / size.xy, float(i), p.s.z + (dot(p.slope, m) - p.bias) / size.z)); }
  return mix(1., v / float(taps), min(1., found.y * float(uSearch))); // fades in, so a lone sample can't leave a hard speck
}
float BACK = -.2; // surfaces that face away from the sun more than this are dark without looking for shadows
/** n: the real tilt of the surface, m: the tilt with bumps, used for light. */
float sunlight(vec3 w, vec3 n, vec3 m, float dist){
  vec2 hill = texture(uHill, w.xz / 512. + .5).rg;           // long shadows of the hills, worked out in advance
  float soft = .12 + hill.y * .02, v = smoothstep(-soft, soft, w.y - hill.x) * step(BACK, dot(n, SUN)); // not m: neighbouring pixels must agree on whether to look for shadows
  float extra = clamp((dist - 16.) * .004, 0., .3);          // blurrier far away
  vec2 a = abs((uSunM[0] * vec4(w, 1.)).xy * 2. - 1.), b = abs((uSunM[1] * vec4(w, 1.)).xy * 2. - 1.);
  float far = smoothstep(.8, 1., max(a.x, a.y)), none = smoothstep(.85, 1., max(b.x, b.y));
  bool near = v > 0. && far < 1., wide = v > 0. && far > 0. && none < 1.;
  ivec2 q = ivec2(gl_FragCoord.xy) & 1; float part = float(q.x + 2 * q.y); // each pixel of a 2 x 2 block gets its own samples
  vec2 rnd = vec2(grain(floor(gl_FragCoord.xy * .5)) * 1.2 + part * 2.58, .17 + part * .33);
  if (part > 2.5) rnd.y = .5;
  Spot p0 = spot(0, w, n), p1 = spot(1, w, n); vec2 f0 = vec2(0.), f1 = vec2(0.); bool away = dist > 45.; int tries = away ? (uSearch + 3) / 2 : uSearch, taps = away ? (uTaps + 4) / 2 : uTaps; // far away, half as many are enough
  if (near) f0 = blockers(0, p0, rnd, tries); if (wide) f1 = blockers(1, p1, rnd, tries);
  f0 = mates(f0); f1 = mates(f1);
  vec2 s = vec2(1.);
  if (near) s.x = shade(0, p0, rnd, f0, extra, taps); if (wide) s.y = shade(1, p1, rnd, f1, extra, taps);
  s = mates(s);
  return v * step(0., dot(m, SUN)) * mix(s.x, mix(s.y, 1., none), far);
}
/** Sun visibility with a few samples: good enough for leaves, which are a jumble of light and shade anyway. */
float sunQuick(vec3 w, float dist){
  vec2 hill = texture(uHill, w.xz / 512. + .5).rg; float soft = .12 + hill.y * .02, v = smoothstep(-soft, soft, w.y - hill.x); if (v <= 0.) return 0.;
  vec3 q = (uSunM[0] * vec4(w, 1.)).xyz; vec2 a = abs(q.xy * 2. - 1.); int i = max(a.x, a.y) < .96 ? 0 : 1; if (i == 1) { q = (uSunM[1] * vec4(w, 1.)).xyz; a = abs(q.xy * 2. - 1.); if (max(a.x, a.y) > .97) return v; }
  float s = 0., turn = grain(gl_FragCoord.xy) * 6.28; for (int k = 0; k < 4; k++) s += texture(uShadow, vec4(q.xy + swirl(k, 4, vec2(turn, .5)) * (i == 0 ? .07 : .35) / uSize[i].xy, float(i), q.z - (i == 0 ? .08 : .4) / uSize[i].z));
  return v * s * .25;
}
/** The picture with ambient occlusion and sun rays is half size: take the nearby pixels that belong to the same surface. */
float occlusion(){
  float z = 1. / gl_FragCoord.w, all = 0.; vec2 sum = vec2(0.); vec2 p = gl_FragCoord.xy * .5 - .5, f = fract(p); ivec2 i = ivec2(floor(p)), top = textureSize(uAO, 0) - 1;
  for (int k = 0; k < 4; k++){
    ivec2 q = ivec2(k & 1, k >> 1); vec3 t = texelFetch(uAO, clamp(i + q, ivec2(0), top), 0).rgb; vec2 m = mix(1. - f, f, vec2(q));
    float g = (m.x * m.y + .01) / (.02 + abs(t.g - z) / z * 12.); sum += t.rb * g; all += g;
  }
  sum /= all; RAY = sum.y; return sum.x;
}
/** Darkness on the ground under and around each car. */
float underCars(vec3 w){
  float v = 1.;
  for (int i = 0; i < uCars; i++){
    vec3 d = w - uCarA[i].xyz; if (dot(d, d) > 25.) continue;
    vec2 l = vec2(dot(d.xz, uCarB[i].xy), dot(d.xz, uCarB[i].zw)), out2 = max(abs(l) - vec2(.62, 1.65), 0.);
    v *= 1. - .82 * exp(-dot(out2, out2) * 3.2) * smoothstep(2.6, .9, -d.y);
  }
  return v;
}
/** Light from the headlights of all cars (uCarC: how bright the left and the right one are), the red of their brake lights behind them, and the light of guns that fire. */
vec3 lamps(vec3 w, vec3 n){
  vec3 sum = vec3(0.);
  for (int i = 0; i < uCars; i++){
    vec3 d = w - uCarA[i].xyz; float z = dot(d.xz, uCarB[i].zw); if (abs(z) > 26. || abs(d.y) > 6.) continue; float x = dot(d.xz, uCarB[i].xy);
    if (z > 2.) { float far = z - 1.6, wide = .35 + far * .34, a = (abs(x) - .5) / wide; sum += vec3(1.,.86,.62) * exp(-a * a * 2.2) * smoothstep(26., 8., z) * smoothstep(2., 3.4, z) * mix(uCarC[i].y, uCarC[i].x, smoothstep(-.3, .3, x / wide)) * 1.5 / (1. + far * far * .035) * (.35 + .65 * max(dot(n, normalize(vec3(uCarA[i].x, uCarA[i].y + .3, uCarA[i].z) - w)), 0.)); }
    else if (z < -2. && uCarA[i].w > .01) { float far = -z - 1.7; sum += vec3(1.,.05,.02) * uCarA[i].w * exp(-x * x * .45) * smoothstep(2., 2.4, -z) * 1.1 / (1. + far * far * .8); }
  }
  for (int i = 0; i < uFlashes; i++){ vec3 d = uFlash[i].xyz - w; float q = dot(d, d); if (q < 120.) sum += vec3(1.,.60,.26) * uFlash[i].w * (.25 + .75 * max(dot(n, d) / sqrt(q), 0.)) / (1.7 + q) * smoothstep(120., 30., q); }
  return sum;
}
/** Light on a surface: sun, sky, a soft shine, and light that bounces around in corners and keeps their colour. */
vec3 lit(vec3 base, vec3 n, vec3 v, float rough, vec3 f0, float sun, float ao, float boost){
  ao = max(ao, .15); vec3 dark = max(vec3(ao), ((ao * (2.0404 * base - .3324) + .6417 - 4.7951 * base) * ao + 2.7552 * base + .6903) * ao);
  vec3 h = normalize(v + SUN); float a = rough * rough, nh = max(dot(n, h), 0.), lh = max(dot(SUN, h), 0.), q = nh * nh * (a * a - 1.) + 1.;
  float shine = a * a / (q * q * max(.1, lh * lh) * (rough * 4. + 2.));
  return base * (ambient(n) * boost * dark + SUN_COL * sun * mix(1., ao, .25)) + f0 * SUN_COL * sun * min(shine, 40.);
}
/** Haze and sun rays in front of a surface. d: direction from the eye. */
vec3 haze(vec3 c, vec3 d, float dist){ if (RAY < 0.) occlusion(); return mix(c, sky(normalize(vec3(d.x, max(d.y, .02), d.z))), airAmount(uEye.y, uEye.y + d.y * dist, dist)) + airGlow(d, dist, RAY); }
`;
