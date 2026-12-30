// Pictures of branches, palm leaves, twigs and dry grass, painted in code on a hidden canvas when the game loads.
import { rng } from "../../shared/math";

const C = 512; // one picture; four together make the sheet
/** Where each picture is on the sheet: left, top. Every picture grows from the left middle to the right, only grass grows from the bottom up. */
export const LEAF = { pine: [0, 0], palm: [0.5, 0], twig: [0, 0.5], grass: [0.5, 0.5] } as const;

export function paintLeaves(gl: WebGL2RenderingContext): WebGLTexture {
  const canvas = document.createElement("canvas"); canvas.width = canvas.height = C * 2;
  const c = canvas.getContext("2d")!, r = rng(77), R = (a: number, b: number) => a + r() * (b - a); c.lineCap = "round";
  const line = (x: number, y: number, x2: number, y2: number, w: number, color: string) => { c.strokeStyle = color; c.lineWidth = w; c.beginPath(); c.moveTo(x, y); c.lineTo(x2, y2); c.stroke(); };
  const sheet = (k: keyof typeof LEAF, paint: () => void) => { c.save(); c.beginPath(); c.rect(LEAF[k][0] * 2 * C + 3, LEAF[k][1] * 2 * C + 3, C - 6, C - 6); c.clip(); c.translate(LEAF[k][0] * 2 * C, LEAF[k][1] * 2 * C); paint(); c.restore(); };
  sheet("pine", () => {
    // Thin twigs with air between them, so that light and sky show through the branch.
    const needles = (x: number, y: number, a: number, l: number, light: number, wide = 1) => {
      const X = Math.cos(a), Y = Math.sin(a); line(x, y, x + X * l, y + Y * l, 3, "#5d4a37");
      for (let d = 4; d < l + 6; d += 3.4) for (const s of [-1, 1]) {
        const b = a + s * R(0.3, 0.75), n = R(15, 25) * wide * Math.min(1, 0.4 + (l + 6 - d) / 40); line(x + X * d, y + Y * d, x + X * d + Math.cos(b) * n, y + Y * d + Math.sin(b) * n, R(1.6, 2.6), `hsl(${R(70, 108)},${R(14, 28)}%,${R(26, 48) * light}%)`);
      }
    };
    for (let x = 34, s = 1; x < 470; x += R(19, 27), s = -s) {
      const a = s * R(0.6, 0.95), l = (1 - Math.pow(x / 520, 1.8)) * R(115, 200) + 16; needles(x, 256, a, l, 1);
      for (let t = R(0.25, 0.4); t < 0.85 && l > 90; t += R(0.24, 0.34)) needles(x + Math.cos(a) * l * t, 256 + Math.sin(a) * l * t, a + (r() < 0.5 ? -1 : 1) * R(0.45, 0.75), l * R(0.2, 0.34), 0.86, 0.85);
    }
    needles(6, 256, 0, 484, 1.05);
  });
  sheet("palm", () => {
    line(0, 256, 500, 256, 7, "#a08b50");
    for (let x = 26; x < 500; x += 8.5) for (const s of [-1, 1]) {
      const l = Math.sin(Math.min(1, x / 170) * 1.35) * (1 - Math.pow(x / 540, 3)) * R(185, 235), a = R(0.72, 0.95) - x / 1100, X = x + Math.cos(a) * l, Y = 256 + s * Math.sin(a) * l, w = R(3, 5);
      c.fillStyle = `hsl(${R(62, 88)},${R(22, 38)}%,${R(28, 48)}%)`; c.beginPath(); c.moveTo(x - w, 256); c.quadraticCurveTo(x + (X - x) * 0.5 - w, 256 + (Y - 256) * 0.55, X, Y); c.quadraticCurveTo(x + (X - x) * 0.5 + w, 256 + (Y - 256) * 0.45, x + w, 256); c.fill();
    }
  });
  sheet("twig", () => {
    const grow = (x: number, y: number, a: number, l: number, w: number, n: number) => {
      const X = x + Math.cos(a) * l, Y = y + Math.sin(a) * l; line(x, y, X, Y, w, "#7a6245");
      if (n < 3) for (let i = 0; i < 6; i++) { const t = r(), b = a + R(-1.4, 1.4), px = x + (X - x) * t, py = y + (Y - y) * t; c.fillStyle = `hsl(${R(52, 88)},${R(12, 28)}%,${R(28, 50)}%)`; c.beginPath(); c.ellipse(px + Math.cos(b) * 11, py + Math.sin(b) * 11, R(7, 12), R(3, 5), b, 0, 7); c.fill(); }
      if (n) for (let i = 0; i < 3; i++) grow(x + (X - x) * R(0.45, 1), y + (Y - y) * R(0.45, 1), a + R(-0.85, 0.85), l * R(0.55, 0.8), w * 0.62, n - 1);
    };
    for (let i = 0; i < 4; i++) grow(4, 256 + R(-20, 20), R(-0.45, 0.45), R(120, 165), 8, 4);
  });
  sheet("grass", () => {
    for (let i = 0; i < 72; i++) { // nearly grey: the shader gives it the colour of the ground it stands on
      const x = 256 + (r() + r() - 1) * 218, tall = R(150, 490) * (1 - Math.abs(x - 256) / 560), lean = R(-1, 1) * 52 + (x - 256) * 0.1, w = R(1.8, 3.6), dark = i < 28 ? 0.62 : 1;
      c.fillStyle = `hsl(${R(52, 84)},${R(5, 15)}%,${R(52, 84) * dark}%)`; c.beginPath(); c.moveTo(x - w, C); c.quadraticCurveTo(x - w * 0.7, C - tall * 0.6, x + lean, C - tall); c.quadraticCurveTo(x + w * 0.9, C - tall * 0.55, x + w, C); c.fill();
    }
  });
  const t = gl.createTexture()!; gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAX_LEVEL, 7);
  for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
  return t;
}
/** Shader code: colour and coverage of the leaf sheet. Leaves keep their size in the distance instead of thinning out. */
export const LEAF_GLSL = `
uniform sampler2D uLeaves;
vec4 leaf(vec2 uv){
  vec4 t = texture(uLeaves, uv); vec2 a = dFdx(uv) * 1024., b = dFdy(uv) * 1024.; float mip = max(0., .5 * log2(max(dot(a, a), dot(b, b)))), c = t.a * (1. + mip * .22);
  return vec4(pow(t.rgb / max(t.a, .02), vec3(2.2)), clamp((c - .45) / max(fwidth(c), .001) + .5, 0., 1.));
}`;
