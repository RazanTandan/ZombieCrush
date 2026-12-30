// What the camera, or the sun, can't see is not drawn. This saves more time than anything else.
import type { Mat4 } from "./gl";

/** Is a ball inside the box that m shows? Works for the camera and for the shadow maps. */
export function inView(m: Mat4, x: number, y: number, z: number, r: number) {
  for (let a = 0; a < 3; a++) for (const s of [-1, 1]) { const A = m[3] + s * m[a], B = m[7] + s * m[4 + a], C = m[11] + s * m[8 + a], D = m[15] + s * m[12 + a]; if (A * x + B * y + C * z + D < -r * Math.hypot(A, B, C)) return false; }
  return true;
}
/** A part of a big model: its middle and size, and which triangles it is. */
export interface Block { x: number; y: number; z: number; r: number; from: number; count: number }
/** The blocks in view, the nearest first, so that what they hide is skipped quickly. */
export function blocksIn<B extends Block>(list: B[], m: Mat4, eye: ArrayLike<number>, far = Infinity) {
  const off = (b: Block) => Math.hypot(b.x - eye[0], b.z - eye[2]) - b.r;
  return list.filter((b) => off(b) < far && inView(m, b.x, b.y, b.z, b.r)).map((b) => ({ b, d: off(b) })).sort((p, q) => p.d - q.d).map((p) => p.b);
}
