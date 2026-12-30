// Surface textures of Medium and High, drawn by the graphics card when the game loads. Nothing is downloaded.
// Every layer repeats without a seam. Red: tone. Green and blue: slope of the bumps. Alpha: height of the bumps.
import type { Prog } from "./light";

export const SURF_N = 512; // pixels along one side of a layer
/** Order = layer number in the texture array. size: metres before it repeats. bump: metres between its lowest and highest point. */
export const SURFACES = {
  grass: { size: 2.6, bump: 0.022, code: `
    float soil = fbm(u, 6, 5); t = soil * .5; h = soil * .25;
    for (int k = 0; k < 7; k++) { // matted dry stalks in several directions
      vec2 q = mat2(k < 2 ? 1 : k < 4 ? 2 : 1, k % 2 == 0 ? k - 2 : 1, k % 3 - 1, k % 2 == 0 ? 1 : -2) * u; float a = noise(q * vec2(127., 8.) + float(k) * 7.3, ivec2(127, 8), k), b = noise(q * vec2(11., 9.), ivec2(11, 9), k + 20);
      float s = smoothstep(.56, .86, a) * smoothstep(.3, .65, b), e = s * (.45 + .08 * float(k)); if (e > h) { h = e; t = .35 + .6 * a * b + .02 * float(k); }
    }` },
  gravel: { size: 2.8, bump: 0.04, code: `
    float base = fbm(u, 7, 6); h = base * .34; t = .25 + base * .4;
    for (int k = 0; k < 3; k++) { // loose stones of three sizes
      int n = k == 0 ? 13 : k == 1 ? 29 : 61; vec4 v = cells(u, n, k); float r = .16 + v.z * .26, d = v.x / r;
      if (v.w > (k == 0 ? .92 : k == 1 ? .88 : .91) && d < 1.) { float e = .4 + sqrt(1. - d * d) * (k == 0 ? .6 : k == 1 ? .34 : .16); if (e > h) { h = e; t = .3 + v.z * .6 + (base - .5) * .3; } }
    }` },
  mud: { size: 3.4, bump: 0.03, code: `
    vec2 w = u + (vec2(fbm(u, 5, 3), fbm(u + .37, 5, 3)) - .5) * .06; vec4 a = cells(w, 9, 1), b = cells(w, 23, 2); float f = fbm(u, 12, 5);
    h = .72 + f * .2 + smoothstep(.22, .04, a.y) * .1; h -= smoothstep(.075, .015, a.y) * .8; h -= smoothstep(.09, .02, b.y) * .22 * step(.4, a.z); h = max(h, 0.); t = .3 + a.z * .3 + f * .4;` },
  sand: { size: 3.0, bump: 0.03, code: `
    float w = fbm(u, 4, 4), a = .5 + .5 * sin(6.2832 * (u.y * 11. + u.x * 2. + w * 2.6)), k = smoothstep(.35, .65, fbm(u + .5, 3, 3)); h = a * a * .55 * k + w * .3 + noise(u * 170., ivec2(170), 3) * .1; t = .35 + w * .4 + noise(u * 128., ivec2(128), 4) * .25;` },
  rock: { size: 4.0, bump: 0.16, code: `
    vec2 w = u + (vec2(fbm(u, 4, 4), fbm(u + .61, 4, 4)) - .5) * .16; vec4 a = cells(w, 5, 1), b = cells(w, 13, 2); float f = fbm(u, 5, 7), r = 0., q = .5;
    for (int k = 0; k < 5; k++) { int n = 6 << k; r += q * (1. - abs(noise(w * float(n), ivec2(n), k + 40) * 2. - 1.)); q *= .5; }
    h = r * .55 + a.z * .25 + f * .2; h -= smoothstep(.06, .0, a.y) * .55; h -= smoothstep(.05, .0, b.y) * .2 * step(.5, b.z); h = clamp(h, 0., 1.); t = f * .65 + a.z * .2 + r * .15;` },
  bark: { size: 1.4, bump: 0.05, code: `
    vec2 q = u + vec2(fbm(u, 6, 4) - .5, 0.) * .07; float a = 1. - abs(noise(q * vec2(23., 5.), ivec2(23, 5), 1) * 2. - 1.), b = 1. - abs(noise(q * vec2(41., 9.), ivec2(41, 9), 2) * 2. - 1.), f = fbm(u, 12, 5);
    h = clamp(1. - a * a * .75 - b * b * .3 + (f - .5) * .5, 0., 1.); t = h * .6 + f * .4;` },
  plaster: { size: 3.6, bump: 0.02, code: `
    float f = fbm(u, 4, 7), g = fbm(u + .4, 9, 5); vec4 a = cells(u + (vec2(f, g) - .5) * .1, 6, 1); h = f; t = g; h = clamp(h * 1.25 - smoothstep(.02, .0, a.y) * .25 * step(.55, a.z), 0., 1.);` },
  brick: { size: 1.5, bump: 0.03, code: `
    vec2 q = u * vec2(6., 18.); q.x += floor(mod(q.y, 2.)) * .5; ivec2 i = wrap(ivec2(floor(q)), ivec2(6, 18)); vec2 e = min(fract(q), 1. - fract(q)) * vec2(.25, .083) * 12.; float f = fbm(u, 14, 5);
    h = smoothstep(.05, .2, min(e.x, e.y) + (f - .5) * .18) * (.75 + f * .3); t = rnd(i, 5) * .6 + f * .4;` },
  sheet: { size: 2.4, bump: 0.045, code: `
    float w = .5 + .5 * cos(u.x * 6.2832 * 20.), f = fbm(u, 5, 6), s = fbm(vec2(u.x * 5., u.y), 5, 4); t = clamp(f * .75 + s * .5 - .1, 0., 1.); h = w * .85 + f * .15;` },
  planks: { size: 1.6, bump: 0.03, code: `
    float n = 10., k = floor(u.x * n), x = fract(u.x * n), e = min(x, 1. - x); ivec2 i = ivec2(int(k), 0); float g = noise(vec2(u.x * 110., u.y * 6. + rnd(i, 3) * 6.), ivec2(110, 6), 4), f = fbm(u, 8, 5);
    h = smoothstep(.02, .09, e) * (.62 + g * .22 + f * .16); t = rnd(i, 1) * .45 + g * .35 + f * .2;` },
  rust: { size: 1.6, bump: 0.012, code: `
    float f = fbm(u, 5, 7), g = fbm(u + .3, 17, 5); t = f; h = clamp(f * .6 + g * .5 - .05, 0., 1.);` },
  /** Small ripples on the sea. */
  water: { size: 5, bump: 0.22, code: `float a = 1. - abs(noise(u * 5., ivec2(5), 3) * 2. - 1.), b = 1. - abs(noise(u.yx * 11. + .3, ivec2(11), 4) * 2. - 1.), c = noise(u * 23., ivec2(23), 5), e = noise(u * 47., ivec2(47), 6); h = a * a * .5 + b * b * .28 + c * .15 + e * .07; t = h;` },
  /** Not a surface: red, green, blue and alpha are clouds of four sizes, used for large differences in colour. */
  clouds: { size: 1, bump: 0, code: `t = fbm(u, 3, 6); h = fbm(u + .29, 5, 5);` },
} as const;
export type Surface = keyof typeof SURFACES;
const NAMES = Object.keys(SURFACES) as Surface[];
/** The layer numbers and sizes as shader constants: GRASS, GRASS_SIZE and so on. */
export const SURF_GLSL = NAMES.map((n, i) => `const int ${n.toUpperCase()} = ${i}; const float ${n.toUpperCase()}_SIZE = ${SURFACES[n].size.toFixed(2)};`).join("\n") + `
uniform highp sampler2DArray uSurf;
/** A surface at a place, with the slope of its bumps in y and z. dx, dy: how the place changes from pixel to pixel. */
vec4 surf(int layer, float size, vec2 p, vec2 dx, vec2 dy){ vec4 s = textureGrad(uSurf, vec3(p / size, float(layer)), dx / size, dy / size); s.yz = (s.yz * 255. - 127.) / 127. * 1.6; return s; }
`;

const HEAD = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D;
in vec2 p; out vec4 o;
uint mixup(ivec2 q, int s){ uint h = uint(q.x) * 374761393u ^ uint(q.y) * 668265263u ^ uint(s) * 1274126177u; h = (h ^ (h >> 13)) * 1103515245u; return h ^ (h >> 16); }
float rnd(ivec2 q, int s){ return float(mixup(q, s) & 0xffffu) / 65535.; }
ivec2 wrap(ivec2 q, ivec2 n){ return ((q % n) + n) % n; }
/** Smooth noise 0..1 that repeats every n squares. */
float noise(vec2 q, ivec2 n, int s){ ivec2 i = ivec2(floor(q)); vec2 f = fract(q); f = f * f * f * (f * (f * 6. - 15.) + 10.);
  return mix(mix(rnd(wrap(i, n), s), rnd(wrap(i + ivec2(1,0), n), s), f.x), mix(rnd(wrap(i + ivec2(0,1), n), s), rnd(wrap(i + 1, n), s), f.x), f.y); }
float fbm(vec2 u, int n, int layers){ float v = 0., a = .5, all = 0.; for (int k = 0; k < layers; k++) { v += a * noise(u * float(n), ivec2(n), k + n); all += a; a *= .55; n *= 2; } return v / all; }
/** Random cells: distance to the middle, distance to the edge, and two random numbers of the cell. */
vec4 cells(vec2 u, int n, int s){
  vec2 q = u * float(n); ivec2 i = ivec2(floor(q)), at = ivec2(0); vec2 f = fract(q), near = vec2(0.); float best = 9.;
  for (int k = 0; k < 9; k++) { ivec2 g = ivec2(k % 3, k / 3) - 1, c = wrap(i + g, ivec2(n)); vec2 r = vec2(g) + vec2(rnd(c, s), rnd(c, s + 9)) * .8 + .1 - f; float d = dot(r, r); if (d < best) { best = d; near = r; at = g; } }
  float edge = 9.;
  for (int k = 0; k < 25; k++) { ivec2 g = at + ivec2(k % 5, k / 5) - 2, c = wrap(i + g, ivec2(n)); vec2 r = vec2(g) + vec2(rnd(c, s), rnd(c, s + 9)) * .8 + .1 - f, d = r - near; if (dot(d, d) > 1e-4) edge = min(edge, dot(.5 * (near + r), normalize(d))); }
  ivec2 c = wrap(i + at, ivec2(n)); return vec4(sqrt(best), edge, rnd(c, s + 3), rnd(c, s + 5));
}`;

const VS = `#version 300 es
out vec2 p; void main(){ p = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.; gl_Position = vec4(p * 2. - 1., 0., 1.); }`;
const SLOPES_FS = HEAD + `uniform sampler2D uTex; uniform float uSteep;
    vec2 at(ivec2 q){ return texelFetch(uTex, (q + ${SURF_N}) % ${SURF_N}, 0).rg; }
    void main(){ ivec2 q = ivec2(gl_FragCoord.xy); vec2 v = at(q); if (uSteep == 0.) { o = vec4(v, noise(p * 9., ivec2(9), 77) * .6 + noise(p * 31., ivec2(31), 78) * .4, noise(p * 128., ivec2(128), 79)); return; }
      vec2 s = vec2(at(q + ivec2(1,0)).g - at(q - ivec2(1,0)).g, at(q + ivec2(0,1)).g - at(q - ivec2(0,1)).g) * uSteep; o = vec4(v.r, (clamp(s / 1.6, -1., 1.) * 127. + 127.) / 255., v.g); }`;
const surfaceFs = (n: keyof typeof SURFACES) => HEAD + `void main(){ vec2 u = p; float h = 0., t = 0.; ${SURFACES[n].code} o = vec4(clamp(t, 0., 1.), clamp(h, 0., 1.), 0., 1.); }`;
export const SURFACE_PROGRAMS = [SLOPES_FS, ...NAMES.map(surfaceFs)].map((fs) => [VS, fs]);

export function makeSurfaces(gl: WebGL2RenderingContext, program: (vs: string, fs: string) => Prog, sharp: number): WebGLTexture {
  const make = (kind: number, format: number, depth: number) => {
    const t = gl.createTexture()!; gl.activeTexture(gl.TEXTURE0); gl.bindTexture(kind, t);
    if (kind === gl.TEXTURE_2D) gl.texStorage2D(kind, 1, format, SURF_N, SURF_N); else gl.texStorage3D(kind, Math.log2(SURF_N) + 1, format, SURF_N, SURF_N, depth);
    gl.texParameteri(kind, gl.TEXTURE_MIN_FILTER, kind === gl.TEXTURE_2D ? gl.NEAREST : gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(kind, gl.TEXTURE_MAG_FILTER, kind === gl.TEXTURE_2D ? gl.NEAREST : gl.LINEAR);
    return t;
  };
  const raw = make(gl.TEXTURE_2D, gl.RG16F, 0), out = make(gl.TEXTURE_2D_ARRAY, gl.RGBA8, NAMES.length), fbRaw = gl.createFramebuffer(), fbOut = gl.createFramebuffer(), empty = gl.createVertexArray();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbRaw); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, raw, 0);
  const slopes = program(VS, SLOPES_FS);
  gl.disable(gl.DEPTH_TEST); gl.bindVertexArray(empty); gl.viewport(0, 0, SURF_N, SURF_N);
  NAMES.forEach((n, layer) => {
    const s = SURFACES[n], p = program(VS, surfaceFs(n));
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbRaw); gl.useProgram(p.p); gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbOut); gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, out, 0, layer);
    gl.useProgram(slopes.p); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, raw); gl.uniform1i(slopes.u.uTex, 0); gl.uniform1f(slopes.u.uSteep, (s.bump * SURF_N) / (2 * s.size)); gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.deleteProgram(p.p);
  });
  gl.bindTexture(gl.TEXTURE_2D_ARRAY, out); gl.generateMipmap(gl.TEXTURE_2D_ARRAY); // smaller copies, so detail fades with distance and doesn't shimmer
  const wide = gl.getExtension("EXT_texture_filter_anisotropic"); if (wide) gl.texParameterf(gl.TEXTURE_2D_ARRAY, wide.TEXTURE_MAX_ANISOTROPY_EXT, sharp);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.deleteFramebuffer(fbRaw); gl.deleteFramebuffer(fbOut); gl.deleteTexture(raw); gl.deleteProgram(slopes.p); gl.deleteVertexArray(empty); gl.enable(gl.DEPTH_TEST);
  return out;
}
