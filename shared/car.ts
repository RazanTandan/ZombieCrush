// Car physics: a rigid body on four spring wheels. Runs at a fixed step.
import { add, clamp, cross, dot, fromYaw, len, mul, norm, rotate, spin, sub, unrotate, type Quat, type Vec3 } from "./math";
import type { Collider, World } from "./world";

export const STEP = 1 / 120;
export const HX = 0.95, HY = 0.5, HZ = 2.05; // half size of the body
export const WHEEL_R = 0.45, SUSP = 0.5;
export const TOP_SPEED = 33; // m/s, about 120 km/h
export const WHEELS: Vec3[] = [[0.92, -0.1, 1.32], [-0.92, -0.1, 1.32], [0.92, -0.1, -1.28], [-0.92, -0.1, -1.28]];

const MASS = 1200, G = 14, K = 30000, C = 3300;
const INERTIA: Vec3 = [1900, 2200, 800];

/** throttle -1..1, steer + is left, load: weight of the zombies hanging on (0..4) */
export interface Input { throttle: number; steer: number; handbrake: boolean; load?: number }
export interface Car {
  p: Vec3; q: Quat; v: Vec3; w: Vec3;
  steer: number; roll: number; // roll: how far the wheels have turned
  grounded: number; slide: number; flipped: number;
}
/** Another player's car, seen as a moving obstacle. */
export interface Other { p: Vec3; q: Quat; v: Vec3; hitV?: Vec3 }
/**
 * The speed to use in a crash: the fastest from the last moments. By the time we see another
 * car touch us, its own player's computer has already slowed it down for the same crash.
 */
export const fastest = (recent: Vec3[]): Vec3 => recent.reduce((a, b) => (len(b) > len(a) ? b : a));

export const newCar = (p: Vec3, yaw: number): Car => ({
  p: [...p], q: fromYaw(yaw), v: [0, 0, 0], w: [0, 0, 0], steer: 0, roll: 0, grounded: 0, slide: 0, flipped: 0,
});

export const forwardSpeed = (c: { q: Quat; v: Vec3 }) => dot(c.v, rotate(c.q, [0, 0, 1]));

/** Distance from a wheel mount down to the ground, along the car's own "down". */
export function castWheel(world: World, p: Vec3, q: Quat, i: number) {
  const up = rotate(q, [0, 1, 0]), mount = add(p, rotate(q, WHEELS[i])), max = SUSP + WHEEL_R;
  if (up[1] < 0.25) return { t: max, hit: false, mount, up, n: up };
  let g = world.ground(mount[0], mount[2]), t = (mount[1] - g.h) / up[1];
  for (let k = 0; k < 2; k++) {
    const pt = sub(mount, mul(up, clamp(t, 0, max)));
    g = world.ground(pt[0], pt[2]);
    t = clamp(t, 0, max) + (pt[1] - g.h) / up[1];
  }
  return { t: clamp(t, 0, max), hit: t < max, mount, up, n: g.n };
}

export function stepCar(car: Car, inp: Input, world: World, others: Other[] = []) {
  const dt = STEP, { p, q } = car;
  const force: Vec3 = [0, -MASS * G, 0], torque: Vec3 = [0, 0, 0];
  const push = (f: Vec3, at: Vec3) => {
    const t = cross(sub(at, p), f);
    for (let i = 0; i < 3; i++) { force[i] += f[i]; torque[i] += t[i]; }
  };
  const velAt = (at: Vec3) => add(car.v, cross(car.w, sub(at, p)));

  const fwd = rotate(q, [0, 0, 1]), vf = dot(car.v, fwd), sp = len(car.v);
  const maxSteer = 0.58 / (1 + (sp / 15) ** 1.5);
  const target = clamp(inp.steer, -1, 1) * maxSteer;
  car.steer += clamp(target - car.steer, -3.2 * dt, 3.2 * dt);
  car.roll += (vf / WHEEL_R) * dt;
  car.grounded = 0; car.slide = 0;
  const load = inp.load ?? 0, engine = 3500 * (1 - 0.15 * load);

  for (let i = 0; i < 4; i++) {
    const c = castWheel(world, p, q, i);
    if (!c.hit) continue;
    car.grounded++;
    const front = i < 2;
    const vUp = dot(velAt(c.mount), c.up);
    const press = clamp(K * (SUSP + WHEEL_R - c.t) - C * vUp, 0, 26000);
    push(mul(c.up, press), c.mount);

    const contact = sub(c.mount, mul(c.up, c.t));
    const a = front ? car.steer : 0;
    let f = rotate(q, [Math.sin(a), 0, Math.cos(a)]);
    f = norm(sub(f, mul(c.n, dot(f, c.n))));
    const side = cross(c.n, f), vel = velAt(contact), vs = dot(vel, side), vl = dot(vel, f);

    const lock = inp.handbrake && !front;
    const mu = lock ? 0.62 : front ? 1.35 : 1.28;
    let fl = 0;
    if (lock) fl = clamp(-vl * 6000, -press * mu, press * mu);
    else if (inp.throttle !== 0) {
      if (vf * inp.throttle < -0.8) fl = Math.sign(inp.throttle) * 5200; // braking
      else {
        const top = inp.throttle > 0 ? TOP_SPEED : 11;
        fl = inp.throttle * engine * clamp(1.15 - (Math.abs(vf) / top) ** 2 * 1.15, 0, 1);
      }
    } else { // rolling resistance; when almost stopped, the parking brake holds the car on slopes
      const hold = Math.abs(vf) < 1.2 ? 4000 : 420;
      fl = clamp(-vl * 6000, -hold, hold);
    }
    let fs = -vs * 9000;
    const total = Math.hypot(fl, fs), limit = press * mu;
    if (total > limit) { fl *= limit / total; fs *= limit / total; }
    if (Math.abs(vs) > 2.5) car.slide = Math.max(car.slide, Math.min(1, Math.abs(vs) / 9));
    // Push from above the contact point: keeps the car from tipping over in fast turns.
    push(add(mul(f, fl), mul(side, fs)), add(contact, mul(c.up, 0.55)));
  }

  // The body itself touching the ground (landings, flips).
  let scraping = 0;
  for (const x of [-HX, HX]) for (const y of [-HY, HY + 0.45]) for (const z of [-HZ, HZ]) {
    const at = add(p, rotate(q, [y > 0 ? x * 0.75 : x, y, y > 0 ? z * 0.45 : z])), g = world.ground(at[0], at[2]);
    const pen = (g.h - at[1]) * g.n[1];
    if (pen <= 0) continue;
    scraping++;
    const vel = velAt(at), vn = dot(vel, g.n), fn = clamp(pen * 70000 - vn * 4500, 0, 70000);
    const slide = sub(vel, mul(g.n, vn)), s = len(slide);
    push(add(mul(g.n, fn), mul(slide, -Math.min(fn * 0.45, s * 2500) / (s || 1))), at);
  }

  const up = rotate(q, [0, 1, 0]);
  if (car.grounded === 0 && !scraping) { // gentle self-levelling in the air
    const level = cross(up, [0, 1, 0]);
    for (let i = 0; i < 3; i++) torque[i] += level[i] * 2600 - car.w[i] * 900;
  }
  car.flipped = up[1] < 0.35 && sp < 3 ? car.flipped + dt : 0;
  const drag = (p[1] < 0.2 ? 1.6 : 0.012) + load * 0.06; // sea water slows you down hard
  for (let i = 0; i < 3; i++) {
    force[i] -= car.v[i] * MASS * drag;
    car.v[i] += (force[i] / MASS) * dt;
  }
  const lt = unrotate(q, torque);
  const dw = rotate(q, [lt[0] / INERTIA[0], lt[1] / INERTIA[1], lt[2] / INERTIA[2]]);
  for (let i = 0; i < 3; i++) car.w[i] = clamp((car.w[i] + dw[i] * dt) * (1 - 0.7 * dt), -9, 9);

  for (let i = 0; i < 3; i++) p[i] += car.v[i] * dt;
  car.q = spin(q, car.w, dt);
  // Safety net: never sink through the terrain.
  const floor = world.ground(p[0], p[2]).h + 0.25;
  if (p[1] < floor) { p[1] = floor; car.v[1] = Math.max(0, car.v[1]); }

  for (const c of world.collidersNear(p[0], p[2])) if (p[1] - 0.6 < c.top) hitStatic(car, c);
  for (const o of others) hitCar(car, o);
}

const SPOTS = [1.15, 0, -1.15], SPOT_R = 0.98; // the car as three circles, seen from above

function bounce(car: Car, at: Vec3, n: Vec3, depth: number, otherV: Vec3, share: number) {
  car.p[0] += n[0] * depth * share; car.p[2] += n[2] * depth * share;
  const r: Vec3 = [at[0] - car.p[0], 0, at[2] - car.p[2]];
  const vel = sub(add(car.v, cross([0, car.w[1], 0], r)), otherV), vn = dot(vel, n);
  if (vn >= 0) return 0;
  const lever = r[2] * n[0] - r[0] * n[2];
  const j = (-(1.3) * vn * share) / (1 / MASS + lever ** 2 / INERTIA[1]);
  car.v = add(car.v, mul(n, j / MASS));
  car.w[1] += (lever * j) / INERTIA[1];
  return -vn;
}

function hitStatic(car: Car, c: Collider) {
  for (const s of SPOTS) {
    const at = add(car.p, rotate(car.q, [0, 0, s]));
    let dx = at[0] - c.x, dz = at[2] - c.z, d: number, reach: number;
    if (c.kind === "circle") { d = Math.hypot(dx, dz); reach = SPOT_R + c.r; }
    else {
      const cs = Math.cos(c.yaw), sn = Math.sin(c.yaw);
      const lx = dx * cs - dz * sn, lz = dx * sn + dz * cs; // into the box's own axes
      let ox = lx - clamp(lx, -c.hx, c.hx), oz = lz - clamp(lz, -c.hz, c.hz);
      reach = SPOT_R;
      if (ox === 0 && oz === 0) { // centre is inside the box: leave by the nearest wall
        const ex = c.hx - Math.abs(lx), ez = c.hz - Math.abs(lz);
        if (ex < ez) ox = Math.sign(lx) || 1; else oz = Math.sign(lz) || 1;
        reach = SPOT_R + 1 + Math.min(ex, ez);
      }
      d = Math.hypot(ox, oz);
      dx = ox * cs + oz * sn; dz = -ox * sn + oz * cs;
    }
    if (d >= reach) continue;
    const l = d || 1, n: Vec3 = [dx / l || (d ? 0 : 1), 0, dz / l];
    bounce(car, sub(at, mul(n, SPOT_R)), n, reach - d, [0, 0, 0], 1);
  }
}

function hitCar(car: Car, o: Other) {
  if (Math.hypot(car.p[0] - o.p[0], car.p[2] - o.p[2]) > 6 || Math.abs(car.p[1] - o.p[1]) > 1.7) return;
  // Resolve only the deepest overlap, so one crash gives one push.
  let best = 0, n: Vec3 = [1, 0, 0], at: Vec3 = car.p;
  for (const a of SPOTS) for (const b of SPOTS) {
    const pa = add(car.p, rotate(car.q, [0, 0, a])), pb = add(o.p, rotate(o.q, [0, 0, b]));
    const dx = pa[0] - pb[0], dz = pa[2] - pb[2], d = Math.hypot(dx, dz), depth = SPOT_R * 2 - d;
    if (depth > best) { best = depth; n = d > 1e-6 ? [dx / d, 0, dz / d] : [1, 0, 0]; at = sub(pa, mul(n, SPOT_R)); }
  }
  // Each player's computer moves only its own car, so each takes half of the crash.
  if (best > 0) bounce(car, at, n, best, o.hitV ?? o.v, 0.5);
}
