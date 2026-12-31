// The camera: behind my car while I drive, and slowly around the chosen car behind the menu. Also the small shake after hits and hard landings.
import { clamp, lerp, rotate, type Quat, type Vec3 } from "../shared/math";
import type { World } from "../shared/world";

/** Where the camera is, what it looks at, and how wide it sees. */
export interface View { eye: Vec3; look: Vec3; fov: number }

export class Camera {
  /** Where it was in the last picture, or null right after it jumped. */
  pos: Vec3 | null = null;
  private yaw = 0; private shake = 0; private high = 0; // high: how high the car is, without the bumps

  constructor(private world: World) {}

  /** Jumps behind the car at once, after a start or a respawn. */
  jump(yaw: number) { this.yaw = yaw; this.pos = null; }
  /** Shakes it a little: 0 = still, 1 = the most. Fades within half a second. */
  jolt(a: number) { this.shake = Math.min(1, this.shake + a); }

  /** Behind my car. back: the player looks back. */
  follow(p: Vec3, q: Quat, speed: number, back: boolean, dt: number): View {
    const f = rotate(q, [0, 0, 1]), side = back ? -1 : 1, yaw = Math.atan2(f[0], f[2]);
    const diff = Math.atan2(Math.sin(yaw - this.yaw), Math.cos(yaw - this.yaw));
    this.yaw += diff * (1 - Math.exp(-5 * dt));
    const dist = 6.6 + speed * 0.05, cx = Math.sin(this.yaw) * side, cz = Math.cos(this.yaw) * side;
    const want: Vec3 = [p[0] - cx * dist, p[1] + 2.7, p[2] - cz * dist];
    const y = this.pos ? lerp(this.pos[1], want[1], 1 - Math.exp(-7 * dt)) : want[1]; // smooth height: hides the bumps
    const eye: Vec3 = [want[0], Math.max(y, this.world.ground(want[0], want[2]).h + 0.9, 0.6), want[2]]; this.pos = eye;
    return { eye, look: [p[0] + cx * 4, lerp(p[1], y - 2.7, 0.5) + 1.0, p[2] + cz * 4], fov: 1.05 + clamp(speed / 33, 0, 1) * 0.22 };
  }

  /** Around my car, wherever the mouse looks: in modes with a gun. The middle of the screen passes above the car, so the car is never in front of what the player aims at. zoom: 0 to 1. */
  aimed(p: Vec3, yaw: number, pitch: number, zoom: number, speed: number, dt: number): View {
    this.high = this.pos ? clamp(lerp(this.high, p[1], 1 - Math.exp(-9 * dt)), p[1] - 0.6, p[1] + 0.6) : p[1]; this.yaw = yaw;
    const d: Vec3 = [Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)], dist = lerp(6.8 + speed * 0.04, 4.6, zoom), side = 0.9 * zoom; // zoomed in, it looks past the right side of the gun
    const eye: Vec3 = [p[0] - d[0] * dist - Math.cos(yaw) * side, this.high + lerp(2.45, 2.1, zoom) - d[1] * dist, p[2] - d[2] * dist + Math.sin(yaw) * side];
    eye[1] = Math.max(eye[1], this.world.ground(eye[0], eye[2]).h + 0.7, 0.6); this.pos = eye;
    return { eye, look: [eye[0] + d[0] * 20, eye[1] + d[1] * 20, eye[2] + d[2] * 20], fov: lerp(1.05 + clamp(speed / 33, 0, 1) * 0.12, 0.72, zoom) };
  }

  /** Slowly around the chosen car, which stands right of the menu. c and yaw: how the car stands. */
  around(c: Vec3, yaw: number, now: number): View {
    const a = yaw + 0.6 + Math.sin(now / 9000) * 0.55, s = innerWidth > 760 ? 1.9 : 0, X = Math.sin(a), Z = Math.cos(a);
    const eye: Vec3 = [c[0] + X * 6.6, 0, c[2] + Z * 6.6]; eye[1] = Math.max(c[1] + 1.5, this.world.ground(eye[0], eye[2]).h + 0.8);
    return { eye: [eye[0] - Z * s, eye[1], eye[2] + X * s], look: [c[0] - Z * s, c[1] + 0.35, c[2] + X * s], fov: 0.95 };
  }

  /** The same view with the shake in it: a few centimetres, quick, in both directions. on: the switch in the menu. */
  shaken(view: View, now: number, dt: number, on: boolean): View {
    this.shake *= Math.exp(-6.5 * dt); if (this.shake < 0.01) this.shake = 0;
    if (!this.shake || !on) return view;
    const { eye, look, fov } = view, t = now / 1000, a = this.shake * 0.09, dy = (Math.sin(t * 61) + 0.5 * Math.sin(t * 97)) * a, dx = (Math.sin(t * 53 + 2) + 0.5 * Math.sin(t * 83)) * a * 0.6, sx = look[2] - eye[2], sz = eye[0] - look[0], l = Math.hypot(sx, sz) || 1;
    return { eye: [eye[0], eye[1] - dy * 0.5, eye[2]], look: [look[0] + (sx / l) * dx * 1.6, look[1] + dy * 1.6, look[2] + (sz / l) * dx * 1.6], fov };
  }
}
