// The sea of Medium and High: waves that move, reflections of the sky and the sun, clear water near the beach, and foam.
// The water only looks alive: for the cars it is still flat, at height 0.
import { CLOUDY } from "./air";
import { SHADE } from "./shade";
import { SURF_GLSL } from "./surfaces";
import type { Prog } from "./light";

/** Height of the water and its slope at a place. Calm near the beach, where it slowly washes up and down. deep: depth of still water. */
const WAVES = `
uniform sampler2D uLand;
float bed(vec2 p){ return max(abs(p.x), abs(p.y)) > 255. ? -5. : texture(uLand, (p * .5 + 128.5) / 257.).z; }
vec3 waves(vec2 p, float deep, float t){
  vec3 v = vec3(0.); float big = smoothstep(.2, 3., deep);
  const vec4 W[4] = vec4[4](vec4(.80,.60,.24,.95), vec4(-.35,.94,.37,1.20), vec4(.97,-.24,.58,1.55), vec4(.45,-.89,.93,2.05)); const float A[4] = float[4](.10, .065, .038, .020); // direction, waves per metre, speed; height
  for (int i = 0; i < 4; i++) { float a = dot(p, W[i].xy) * W[i].z + t * W[i].w, h = A[i] * big; v += vec3(sin(a) * h, W[i].xy * cos(a) * h * W[i].z); }
  v.x += (1. - big) * .055 * sin(t * .8 + p.x * .11 + sin(p.y * .13) * 1.7); return v;
}
`;
const VS = `#version 300 es
precision highp float; layout(location=0) in vec2 aAt; uniform mat4 uVP; uniform vec3 uEye; uniform float uTime; out vec3 vW;
` + WAVES + `
void main(){ vec2 p = uEye.xz + aAt; float d = length(aAt); vW = vec3(p.x, waves(p, -bed(p), uTime).x * (1. - smoothstep(60., 220., d)), p.y); gl_Position = uVP * vec4(vW, 1.); }`;
const FS = SHADE + SURF_GLSL + WAVES + CLOUDY + `
in vec3 vW; out vec4 o;
void main(){
  vec3 d = vW - uEye; float dist = length(d); d /= dist; vec2 p = vW.xz, dx = dFdx(p), dy = dFdy(p); float t = uTime, land = bed(p), deep = vW.y - land; if (deep < 0.) discard;
  vec2 a = surf(WATER, 5.3, p + vec2(.42, .31) * t, dx, dy).yz, b = surf(WATER, 2.1, p.yx + vec2(-.33, .24) * t, dx.yx, dy.yx).zy, c = surf(WATER, 23., p + vec2(-.6, .8) * t, dx, dy).yz;
  float calm = mix(.35, 1., smoothstep(.05, 1.4, deep)), far = smoothstep(30., 320., dist);
  vec2 slope = waves(p, -land, t).yz * (1. - far * .6) + (a * .20 + b * .13 + c * .14) * calm; vec3 n = normalize(vec3(-slope.x, 1., -slope.y));
  float nv = max(dot(n, -d), .02), fresnel = .02 + .98 * pow(1. - nv, 5.); fresnel = mix(fresnel, min(fresnel, .62), far); // far waves show the eye their faces, so they mirror less
  vec3 r = reflect(d, n); r.y = abs(r.y) + .02; vec3 mirror = cloudy(normalize(r));
  float hill = texture(uHill, p / 512. + .5).r, sun = smoothstep(-1., 1., vW.y - hill), wide = mix(520., 90., far); vec3 h = normalize(SUN - d);
  vec3 glint = SUN_COL * pow(max(dot(n, h), 0.), wide) * (wide + 8.) * .010 * sun * (.3 + fresnel);
  // Light inside the water: you see the ground through shallow water, and only blue-green where it is deep.
  float column = deep / max(-d.y, .28), clear = exp(-column * .62); vec3 inside = mix(vec3(.10,.30,.30), vec3(.014,.060,.085), 1. - exp(-deep * .55)) * (ambient(vec3(0.,1.,0.)) + SUN_COL * sun * .16);
  // Foam: the edge of the water, a few lines that roll in, and small crests further out.
  vec4 f = texture(uSurf, vec3(p / 3.1 + vec2(t * .015, 0.), float(CLOUDS))), g = texture(uSurf, vec3(p.yx / 11. - t * .006, float(CLOUDS))); float net = f.b * .5 + f.r * .5;
  float edge = smoothstep(.17, .0, deep - .05 * g.r), roll = fract(deep * .95 + t * .085 + g.r * 1.1), line = smoothstep(.80, .97, roll) * smoothstep(1., .985, roll) * smoothstep(1.35, .45, deep) * smoothstep(.0, .12, deep);
  float crest = smoothstep(.115, .20, vW.y + (g.g - .5) * .16) * (1. - far) * .35, foam = clamp(edge * smoothstep(.34, .52, net + edge * .22) + line * smoothstep(.42, .58, net) + crest * smoothstep(.50, .62, net), 0., 1.);
  vec3 white = vec3(.78,.76,.72) * (ambient(vec3(0.,1.,0.)) + SUN_COL * sun * .24);
  float solid = 1. - clear * (1. - fresnel); vec3 col = (inside * (1. - clear) * (1. - fresnel) + mirror * fresnel) / solid + glint / solid;
  float alpha = mix(solid, 1., foam * .9); col = mix(col, white, foam * .9 / max(alpha, .01)); alpha = clamp(alpha, 0., 1.);
  o = vec4(squeeze(haze(col, d, dist)) * alpha, alpha);
}`;

export const SEA_PROGRAMS = [[VS, FS]];
export class Sea {
  private prog: Prog; private vao: WebGLVertexArrayObject; private count: number;
  /** A round net of points that moves with the camera: fine nearby, wide far away. */
  constructor(private gl: WebGL2RenderingContext, program: (vs: string, fs: string) => Prog) {
    this.prog = program(VS, FS); const RINGS = 72, AROUND = 120, pos: number[] = [0, 0], idx: number[] = [];
    for (let i = 0; i < RINGS; i++) for (let j = 0; j < AROUND; j++) { const r = 1.2 * Math.pow(1500 / 1.2, i / (RINGS - 1)), a = ((j + (i % 2) * 0.5) / AROUND) * Math.PI * 2; pos.push(Math.sin(a) * r, Math.cos(a) * r); }
    for (let j = 0; j < AROUND; j++) idx.push(0, 1 + j, 1 + ((j + 1) % AROUND));
    for (let i = 0; i + 1 < RINGS; i++) for (let j = 0; j < AROUND; j++) { const a = 1 + i * AROUND + j, b = 1 + i * AROUND + ((j + 1) % AROUND), c = a + AROUND, d = b + AROUND; if (i % 2) idx.push(a, c, d, a, d, b); else idx.push(a, c, b, b, c, d); }
    this.vao = gl.createVertexArray()!; gl.bindVertexArray(this.vao); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(pos), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(idx), gl.STATIC_DRAW); gl.bindVertexArray(null); this.count = idx.length;
  }
  /** After everything solid: the water is laid over it. */
  draw(use: (p: Prog) => Prog["u"]) {
    const gl = this.gl; use(this.prog); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.bindVertexArray(this.vao); gl.drawElements(gl.TRIANGLES, this.count, gl.UNSIGNED_INT, 0); gl.disable(gl.BLEND);
  }
}
