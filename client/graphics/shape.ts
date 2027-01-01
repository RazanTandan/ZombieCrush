// Builder for the detailed models of Medium and High: smooth normals, texture places in metres, and a material per point.
import { add, cross, dot, len, mul, norm, sub, type Vec3 } from "../../shared/math";

export type Xf = (v: Vec3) => Vec3;
export interface Fine { vao: WebGLVertexArrayObject; count: number }
const STRIDE = 28; // bytes: position 12, normal and extra 4, texture place 8, colour and material 4

export class Shape {
  private f = new Float32Array(7 * 4096); private b = new Uint8Array(this.f.buffer); private s = new Int8Array(this.f.buffer); private idx = new Uint32Array(8192);
  verts = 0; count = 0;
  /** The first point of every part (a box, a tube, a skin), in the order they were made. harm.ts finds the bumpers with it. */
  parts: number[] = [];
  /** Where the next points go, their material (see the shaders), their colour, and the size of one metre in the model. */
  xf: Xf = (v) => v; mat = 0; tint: Vec3 = [1, 1, 1]; unit = 1;
  /** For models with joints: gives two free numbers and the extra for a point, instead of its texture place. */
  bind: ((p: Vec3) => [number, number, number]) | null = null;

  vert(p: Vec3, n: Vec3, u: number, v: number, extra = 0) {
    if (this.bind) [u, v, extra] = this.bind(p);
    if ((this.verts + 1) * 7 > this.f.length) { const f = new Float32Array(this.f.length * 2); f.set(this.f); this.f = f; this.b = new Uint8Array(f.buffer); this.s = new Int8Array(f.buffer); }
    const q = this.xf(p), o = this.xf([0, 0, 0]), m = norm(sub(this.xf(n), o)), i = this.verts * 7, k = i * 4;
    this.f[i] = q[0]; this.f[i + 1] = q[1]; this.f[i + 2] = q[2]; this.f[i + 4] = u * this.unit; this.f[i + 5] = v * this.unit;
    for (let c = 0; c < 3; c++) { this.s[k + 12 + c] = Math.round(m[c] * 127); this.b[k + 24 + c] = Math.max(0, Math.min(255, Math.round(this.tint[c] * 255))); }
    this.s[k + 15] = Math.round(extra * 127); this.b[k + 27] = this.mat;
    return this.verts++;
  }
  tri(a: number, b: number, c: number) {
    if (this.count + 3 > this.idx.length) { const n = new Uint32Array(this.idx.length * 2); n.set(this.idx); this.idx = n; }
    this.idx[this.count++] = a; this.idx[this.count++] = b; this.idx[this.count++] = c;
  }
  /** Moves the triangles of one material to the end of what came after from. Returns how many numbers of the list come before them. */
  last(mat: number, from: number) {
    const list = Array.from({ length: (this.count - from) / 3 }, (_, i) => this.idx.slice(from + i * 3, from + i * 3 + 3)), is = (t: Uint32Array) => this.b[t[0] * 28 + 27] === mat, rest = list.filter((t) => !is(t));
    [...rest, ...list.filter(is)].forEach((t, i) => this.idx.set(t, from + i * 3)); return rest.length * 3;
  }
  /** Flat four-sided face. Texture: metres along a-b and a-d, starting at (u0, v0). */
  quad(a: Vec3, b: Vec3, c: Vec3, d: Vec3, u0 = 0, v0 = 0, extra = 0) {
    this.parts.push(this.verts);
    const n = norm(cross(sub(b, a), sub(d, a))), x = norm(sub(b, a)), y = cross(n, x), at = (p: Vec3) => this.vert(p, n, u0 + dot(sub(p, a), x), v0 + dot(sub(p, a), y), extra);
    const [i, j, k, l] = [at(a), at(b), at(c), at(d)]; this.tri(i, j, k); this.tri(i, k, l);
  }
  /** Smooth tube through a line of points. */
  tube(points: Vec3[], radii: number[], sides: number, extra: (i: number) => number = () => 0, close = false) {
    this.parts.push(this.verts);
    let along = 0, side: Vec3 = Math.abs(norm(sub(points[1], points[0]))[1]) > 0.8 ? [1, 0, 0] : [0, 1, 0]; const first = this.verts;
    points.forEach((p, i) => {
      const d = norm(sub(points[Math.min(i + 1, points.length - 1)], points[Math.max(i - 1, 0)])), x = norm(sub(side, mul(d, dot(side, d)))), y = cross(d, x); side = x;
      if (i) along += len(sub(p, points[i - 1]));
      for (let k = 0; k <= sides; k++) {
        const a = (k / sides) * Math.PI * 2, n = add(mul(x, Math.cos(a)), mul(y, Math.sin(a)));
        this.vert(add(p, mul(n, radii[i])), n, (k / sides) * Math.PI * 2 * Math.max(radii[0], 0.02), along, extra(i));
      }
    });
    for (let i = 0; i + 1 < points.length; i++) for (let k = 0; k < sides; k++) { const a = first + i * (sides + 1) + k, c = a + sides + 1; this.tri(a, a + 1, c); this.tri(a + 1, c + 1, c); }
    if (close) for (const [e, o] of [[0, 1], [points.length - 1, points.length - 2]]) {
      const n = norm(sub(points[e], points[o])), m = this.vert(points[e], n, 0, 0), ring = first + e * (sides + 1), at: number[] = [];
      for (let k = 0; k <= sides; k++) { const q = (ring + k) * 7; at.push(this.raw([this.f[q], this.f[q + 1], this.f[q + 2]], n, this.f[q + 4], this.f[q + 5])); }
      for (let k = 0; k < sides; k++) this.tri(m, at[k], at[k + 1]);
    }
  }
  /** A point that is already in its final place. */
  private raw(p: Vec3, n: Vec3, u: number, v: number) { const xf = this.xf, unit = this.unit, o = xf([0, 0, 0]), m = sub(xf(n), o); this.xf = (q) => q; this.unit = 1; const i = this.vert(p, m, u, v); this.xf = xf; this.unit = unit; return i; }
  /**
   * A skin over rows of points. Gentle bends look smooth, bends sharper than crease (a cosine) stay sharp edges.
   * inside: a point behind the skin, so it knows which side is out. Narrow strips on a bend are edges, where paint wears off first.
   */
  skin(g: Vec3[][], inside: Vec3 | ((p: Vec3) => Vec3) = [0, 0, 0], crease = 0.78) {
    this.parts.push(this.verts);
    const R = g.length - 1, C = g[0].length - 1, N: Vec3[][] = [], core = typeof inside === "function" ? inside : () => inside; let sign = 0;
    for (let i = 0; i < R; i++) { N.push([]); for (let j = 0; j < C; j++) { const n = cross(sub(g[i + 1][j + 1], g[i][j]), sub(g[i + 1][j], g[i][j + 1])), mid = mul(add(add(g[i][j], g[i + 1][j + 1]), add(g[i + 1][j], g[i][j + 1])), 0.25); N[i].push(n); sign += dot(n, sub(mid, core(mid))); } }
    const loop = len(sub(g[0][0], g[R][0])) < 1e-5 && len(sub(g[0][C], g[R][C])) < 1e-5; // the rows close into a ring
    for (let i = 0; i < R; i++) for (let j = 0; j < C; j++) {
      const f = N[i][j], l = len(f); if (l < 1e-9) continue;
      const turns = (a?: Vec3, b?: Vec3) => !!a && !!b && dot(a, b) < 0.93 * len(a) * len(b), w = len(sub(g[i][j + 1], g[i][j])) + len(sub(g[i + 1][j + 1], g[i + 1][j])), h = len(sub(g[i + 1][j], g[i][j])) + len(sub(g[i + 1][j + 1], g[i][j + 1]));
      const worn = (w < 0.08 && turns(N[i][j - 1], N[i][j + 1])) || (h < 0.08 && turns(N[i - 1]?.[j], N[i + 1]?.[j])) ? 1 : 0;
      const id = [[i, j], [i, j + 1], [i + 1, j + 1], [i + 1, j]].map(([a, b]) => {
        let n: Vec3 = [0, 0, 0]; for (const x of [a - 1, a]) for (const y of [b - 1, b]) { const q = N[loop ? (x + R) % R : x]?.[y]; if (q && dot(q, f) > crease * len(q) * l) n = add(n, q); }
        return this.vert(g[a][b], mul(n, sign < 0 ? -1 : 1), b / C, a / R, worn);
      });
      this.tri(id[0], id[1], id[2]); this.tri(id[0], id[2], id[3]);
    }
  }
  /** A round shape turned about the x axis. profile: [x, radius]. */
  lathe(profile: [number, number][], sides: number, inside: Vec3 | ((p: Vec3) => Vec3) = [0, 0, 0], crease = 0.78) {
    this.skin(Array.from({ length: sides + 1 }, (_, i) => { const a = (i / sides) * Math.PI * 2; return profile.map(([x, r]): Vec3 => [x, Math.cos(a) * r, Math.sin(a) * r]); }), inside, crease);
  }
  /** Box with rounded edges. top = [half x, half z, z shift] as in Mesh.box. extra is 1 on the edges, for worn paint. */
  box(x: number, y: number, z: number, hx: number, hy: number, hz: number, round = 0.03, top?: [number, number, number]) {
    const [tx, tz, sh] = top ?? [hx, hz, 0], b = y - hy, t = y + hy; this.parts.push(this.verts);
    const P: Vec3[] = [[x - hx, b, z - hz], [x + hx, b, z - hz], [x + hx, b, z + hz], [x - hx, b, z + hz], [x - tx, t, z - tz + sh], [x + tx, t, z - tz + sh], [x + tx, t, z + tz + sh], [x - tx, t, z + tz + sh]];
    const F = [[4, 7, 6, 5], [0, 1, 2, 3], [0, 4, 5, 1], [2, 6, 7, 3], [1, 5, 6, 2], [3, 7, 4, 0]];
    let least = Infinity; for (const f of F) for (let i = 0; i < 4; i++) { const l = len(sub(P[f[i]], P[f[(i + 1) % 4]])); if (l > 1e-4) least = Math.min(least, l); }
    const r = Math.min(round, least * 0.42), N: Vec3[] = [], In: Vec3[][] = [];
    F.forEach((f, n) => {
      const mid = mul(f.reduce((a, i) => add(a, P[i]), [0, 0, 0] as Vec3), 0.25); N[n] = norm(cross(sub(P[f[1]], P[f[3]]), sub(P[f[2]], P[f[0]]))); if (dot(N[n], sub(mid, [x, y, z + sh * 0.5])) < 0) N[n] = mul(N[n], -1);
      In[n] = f.map((i, k) => { const q = P[i], e = (o: number) => { const d = sub(P[f[(k + o) % 4]], q), l = len(d); return l > 1e-4 ? mul(d, Math.min(r / l, 0.45)) : [0, 0, 0] as Vec3; }; return add(q, add(e(1), e(3))); });
      const ax: Vec3 = Math.abs(N[n][1]) > 0.7 ? [1, 0, 0] : Math.abs(N[n][0]) > 0.7 ? [0, 0, 1] : [1, 0, 0], ay: Vec3 = Math.abs(N[n][1]) > 0.7 ? [0, 0, 1] : [0, 1, 0];
      const [i, j, k, l] = In[n].map((p) => this.vert(p, N[n], dot(p, ax), dot(p, ay))); this.tri(i, j, k); this.tri(i, k, l);
    });
    const corner = (f: number, i: number) => In[f][F[f].indexOf(i)], ev = (f: number, i: number) => { const p = corner(f, i); return this.vert(p, N[f], p[0] + p[2], p[1] + p[2], 1); };
    for (let f = 0; f < 6; f++) for (let g = f + 1; g < 6; g++) { const both = F[f].filter((i) => F[g].includes(i)); if (both.length === 2) { const [a, c] = both, q = [ev(f, a), ev(f, c), ev(g, c), ev(g, a)]; this.tri(q[0], q[1], q[2]); this.tri(q[0], q[2], q[3]); } }
    for (let i = 0; i < 8; i++) { const q = F.map((f, n) => (f.includes(i) ? n : -1)).filter((n) => n >= 0).map((n) => ev(n, i)); this.tri(q[0], q[1], q[2]); }
  }
  /** Every part with its material, and the corners of the box it fits into. */
  *boxes(): Generator<{ from: number; to: number; mat: number; low: Vec3; high: Vec3 }> {
    for (const [n, from] of this.parts.entries()) {
      const to = this.parts[n + 1] ?? this.verts, low: Vec3 = [1e9, 1e9, 1e9], high: Vec3 = [-1e9, -1e9, -1e9];
      for (let i = from; i < to; i++) for (let c = 0; c < 3; c++) { const v = this.f[i * 7 + c]; low[c] = Math.min(low[c], v); high[c] = Math.max(high[c], v); } if (to > from) yield { from, to, mat: this.b[from * 28 + 27], low, high };
    }
  }
  /** Cuts triangles with long edges into smaller ones, so that a dent can bend a big flat panel too. It looks the same as before. Long edges are always cut in the middle, also in the neighbour, so there are no gaps. Returns for every point the one it was made from. */
  refine(most: number): Uint32Array {
    const from: number[] = Array.from({ length: this.verts }, (_, i) => i); let all = Array.from(this.idx.subarray(0, this.count));
    for (let round = 0; round < 4; round++) {
      const next: number[] = [], cut = new Map<number, number>(), f = () => this.f, long = (a: number, b: number) => Math.hypot(f()[a * 7] - f()[b * 7], f()[a * 7 + 1] - f()[b * 7 + 1], f()[a * 7 + 2] - f()[b * 7 + 2]) > most;
      const half = (a: number, b: number) => {
        const key = Math.min(a, b) * 1048576 + Math.max(a, b), old = cut.get(key); if (old !== undefined) return old; const A = a * 7, B = b * 7, [p, n] = [0, 3].map((o) => (o ? [0, 1, 2].map((c) => this.s[a * 28 + 12 + c] + this.s[b * 28 + 12 + c]) : [0, 1, 2].map((c) => (this.f[A + c] + this.f[B + c]) / 2)) as Vec3);
        const u = (this.f[A + 4] + this.f[B + 4]) / 2, v = (this.f[A + 5] + this.f[B + 5]) / 2, edge = (this.s[a * 28 + 15] + this.s[b * 28 + 15]) / 254, color = this.f[A + 6], i = this.raw(p, n, u, v); this.f[i * 7 + 6] = color; this.s[i * 28 + 15] = Math.round(edge * 127); from.push(from[a]); cut.set(key, i); return i;
      };
      for (let t = 0; t < all.length; t += 3) {
        const [a, b, c] = [all[t], all[t + 1], all[t + 2]], x = long(a, b), y = long(b, c), z = long(c, a); if (!x && !y && !z) { next.push(a, b, c); continue; }
        const ab = x ? half(a, b) : -1, bc = y ? half(b, c) : -1, ca = z ? half(c, a) : -1;
        if (x && y && z) next.push(a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca); else if (x && y) next.push(ab, b, bc, a, ab, bc, a, bc, c); else if (y && z) next.push(bc, c, ca, b, bc, ca, b, ca, a); else if (z && x) next.push(ca, a, ab, c, ca, ab, c, ab, b); else if (x) next.push(a, ab, c, ab, b, c); else if (y) next.push(b, bc, a, bc, c, a); else next.push(c, ca, b, ca, a, b);
      }
      if (next.length === all.length) break; all = next;
    }
    this.idx = new Uint32Array(all); this.count = all.length; return new Uint32Array(from);
  }
  /** extra: one more small number for every point, for the cars. */
  upload(gl: WebGL2RenderingContext, extra?: Uint8Array): Fine {
    const vao = gl.createVertexArray()!; gl.bindVertexArray(vao); if (extra) { gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, extra as BufferSource, gl.STATIC_DRAW); gl.enableVertexAttribArray(4); gl.vertexAttribPointer(4, 1, gl.UNSIGNED_BYTE, false, 0, 0); }
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, this.f.subarray(0, this.verts * 7), gl.STATIC_DRAW);
    for (const [loc, n, t, nz, o] of [[0, 3, gl.FLOAT, false, 0], [1, 4, gl.UNSIGNED_BYTE, true, 24], [2, 4, gl.BYTE, true, 12], [3, 2, gl.FLOAT, false, 16]] as const) { gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, n, t, nz, STRIDE, o); }
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, this.idx.subarray(0, this.count), gl.STATIC_DRAW);
    gl.bindVertexArray(null); return { vao, count: this.count };
  }
}
