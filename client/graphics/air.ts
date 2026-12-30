// The evening air: haze, sky, clouds and sun rays.
// HAZE is used by every graphics level, Low included, so nobody sees a zombie earlier or later than the others.
import { norm, type Vec3 } from "../../shared/math";

/** A low evening sun, 17 degrees above the horizon, in the same direction as in Low. */
export const LOW_SUN = (() => { const l = Math.hypot(0.62, 0.5), a = (17 * Math.PI) / 180; return norm([(-0.62 / l) * Math.cos(a), Math.sin(a), (-0.5 / l) * Math.cos(a)]); })();
export const glv = (v: Vec3) => `vec3(${v.map((n) => n.toFixed(5)).join(",")})`;

export const HAZE = `
const vec3 EVENING = ${glv(LOW_SUN)};
/** Colour of the air near the horizon: golden towards the sun, dusty pink on the other side. */
vec3 airColor(vec3 d){ float side = dot(normalize(d.xz + 1e-5), normalize(EVENING.xz)) * .5 + .5; return mix(vec3(.80,.58,.55), vec3(1.30,.74,.38), side * side); }
/** How much of a thing the haze covers, 0 to 1. Thicker near sea level. At 80 metres never more than about 13%, so zombies stay clear. */
float airAmount(float eye, float y, float dist){
  float a = max(eye, 0.), b = max(y, 0.), p = exp(-a / 9.), q = exp(-b / 9.), low = abs(a - b) < .5 ? (p + q) * .5 : 9. * (p - q) / (b - a);
  return 1. - exp(-pow(dist * .0046, 2.2) * (.45 + .9 * low));
}
/** Sunlight caught by the air on the way to the eye. It shows mostly when looking towards the sun. lit: how much of that air the sun reaches. */
vec3 airGlow(vec3 d, float dist, float lit){ return vec3(1.,.60,.27) * .46 * pow(.1444 / (1.3844 - 1.24 * dot(d, EVENING)), 1.5) * (1. - exp(-dist * .026)) * lit; }
/** Zombies within 80 metres get only half the haze of the ground behind them, on every level: they stay dark against the lit air. */
float hunted(float dist){ return dist * mix(.5, 1., smoothstep(80., 150., dist)); }
/** Where the sun rays are not worked out: about what an open field gets. */
const float OPEN = .8;
`;

/** The sky without clouds. Cheap: also used for light in reflections. */
export const SKY = `
vec3 sky(vec3 d){
  float h = max(d.y, 0.), s = max(dot(d, SUN), 0.), side = dot(normalize(d.xz + 1e-5), normalize(SUN.xz)) * .5 + .5; side *= side; // 1 = towards the sun
  vec3 c = mix(airColor(d), mix(vec3(.66,.52,.63), vec3(1.06,.72,.47), side), smoothstep(0., .15, h));
  c = mix(c, mix(vec3(.36,.45,.72), vec3(.58,.58,.66), side), smoothstep(.08, .36, h)); c = mix(c, vec3(.13,.26,.58), smoothstep(.3, .85, h));
  return c + vec3(1.,.50,.18) * (pow(s, 7.) * .32 + pow(s, 90.) * .8);
}
`;

/** Soft evening clouds, drifting slowly: heaps lower down and thin streaks high up. Needs uSurf and uTime. */
export const CLOUDY = `
/** The sky with clouds in front of it. */
vec3 cloudy(vec3 d){
  vec3 c = sky(d); if (d.y < .012) return c;
  vec2 p = d.xz / (d.y + .16), w = vec2(.0040, .0023) * uTime, sun = normalize(SUN.xz); float L = float(CLOUDS), s = max(dot(d, SUN), 0.);
  float big = texture(uSurf, vec3(p * .061 + w, L)).g, mid = texture(uSurf, vec3(p * .19 + w * 1.7, L)).r, fine = texture(uSurf, vec3(p * .62 + w * 2.6, L)).r;
  float n = big * .52 + mid * .33 + fine * .15, ahead = texture(uSurf, vec3((p + sun * .42) * .061 + w, L)).g * .52 + texture(uSurf, vec3((p + sun * .22) * .19 + w * 1.7, L)).r * .33 + fine * .15;
  float body = smoothstep(.475, .565, n), face = clamp(.42 + (n - ahead) * 9., 0., 1.), rise = smoothstep(.02, .10, d.y);
  vec2 q = vec2(p.x * .8 + p.y * .6, p.y * .8 - p.x * .6); float thin = texture(uSurf, vec3(q * vec2(.05, .19) + w * .6 + .3, L)).r * .65 + texture(uSurf, vec3(q * vec2(.16, .60) + w, L)).g * .35; thin = smoothstep(.45, .66, thin) * .55;
  float side = dot(normalize(d.xz), sun) * .5 + .5; side *= side; vec3 warm = mix(vec3(1.02,.60,.50), vec3(1.75,.86,.36), side), cool = mix(vec3(.40,.37,.55), vec3(.60,.40,.42), side);
  c = mix(c, warm * .85, thin * rise * (1. - body));
  vec3 cloud = mix(cool, warm, face * (1. - .55 * smoothstep(.55, .66, n))) + vec3(1.5,.72,.28) * pow(s, 12.) * (1. - body * .8); // thin edges near the sun shine
  return mix(c, cloud, body * .86 * rise);
}
`;

/**
 * Sun rays, at half resolution, in the same pass as the ambient occlusion: how much of the air between the eye and a point the sun reaches.
 * Each pixel of a 4 x 4 block looks at other places along the way, and the blur after it mixes them. So few steps are enough and no bands show.
 */
export const RAYS = `
uniform vec3 uEye, uR, uU, uF; uniform mat4 uSunM[2]; uniform highp sampler2DArrayShadow uShadow; uniform sampler2D uHill; uniform int uSteps;
float rays(vec3 P, float turn){
  vec3 d = uR * P.x + uU * P.y - uF * P.z; float far = length(d); d /= far; far = min(far, 60.);
  if (dot(d, SUN) < .05) return OPEN; // looking away from the sun: the glow is too weak to see
  float sum = 0.;
  for (int i = 0; i < uSteps; i++){
    vec3 q = uEye + d * far * (float(i) + turn) / float(uSteps); float v = smoothstep(-.6, .6, q.y - texture(uHill, q.xz / 512. + .5).r);
    vec3 c = (uSunM[0] * vec4(q, 1.)).xyz; float k = 0.; if (max(abs(c.x - .5), abs(c.y - .5)) > .49) { c = (uSunM[1] * vec4(q, 1.)).xyz; k = 1.; }
    if (max(abs(c.x - .5), abs(c.y - .5)) < .49) v *= texture(uShadow, vec4(c.xy, k, c.z - .0008));
    sum += v;
  }
  return pow(sum / float(uSteps), 3.); // more contrast between the beams and the shade beside them
}
`;
