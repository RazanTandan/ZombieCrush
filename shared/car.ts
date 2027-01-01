// Car physics: a rigid body on four spring wheels. Runs at a fixed step.
import { add, clamp, cross, dot, fromYaw, len, lerp, mul, norm, rotate, spin, sub, unrotate, type Quat, type Vec3 } from "./math";
import type { Collider, World } from "./world";

export const STEP = 1 / 120;
export const HX = 0.95, HY = 0.5, HZ = 2.05; // half size of the body
export const WHEEL_R = 0.45, SUSP = 0.5;
export const TOP_SPEED = 33; // m/s, about 120 km/h
export const WHEELS: Vec3[] = [[0.92, -0.1, 1.32], [-0.92, -0.1, 1.32], [0.92, -0.1, -1.28], [-0.92, -0.1, -1.28]];

export const G = 14; // gravity
const MASS = 1200, K = 30000, C = 3300;
const INERTIA: Vec3 = [1900, 1450, 800]; // how hard it is to tip the nose, to turn, and to roll over. The middle one was 2200 before drifting: lower starts a slide faster
const DEG = Math.PI / 180;

/** Everything that decides how the car drives and drifts. All cars use the same numbers. Angles in degrees, speeds in m/s (10 m/s = 36 km/h), times in seconds, forces in newtons. */
export const FEEL = {
  // Pedals
  engine: 14000,        // push of the engine, all of it on the rear wheels
  brakeFront: 6200,     // S: brake force of each front wheel
  brakeRear: 4400,      // S: brake force of each rear wheel. Less than in front, so the car stays straight
  handbrake: 2.9,       // Space: speed lost each second (2.9 m/s = 10.5 km/h, and the air adds a little), also downhill
  gasUp: 0.12,          // how long W takes to reach full gas in a slide. Longer: tapping W gives a more even "half gas"
  gasDown: 0.22,        // how long the gas takes to fade after letting go of W in a slide
  gasOff: 0.07,         // the same without a steering key: that means the drift is over
  // Tyres
  gripFront: 1.3,       // sideways grip of the front tyres
  gripRear: 1.38,       // sideways grip of the rear tyres in normal driving. Must be more than in front, or the car spins by itself
  traction: 1.4,        // how well the rear tyres push forward. Higher: quicker start and better climbing
  slipPeak: 6,          // a tyre grips best when it slips this many degrees
  slipFade: 0.86,       // grip that is left when a tyre slides fully sideways, as a share of the best grip
  // Starting a drift: Space while steering
  startSpeed: 8.5,      // slower than this, Space and steering start no drift (8.5 = 31 km/h)
  gripSpace: 0.15,      // sideways grip of the rear tyres while Space is held. Lower: the back swings out faster
  looseIn: 0.04,        // how fast the rear lets go
  looseOut: 0.4,        // how long the rear takes to grip again after Space is released
  // Holding it: W
  gripDrift: 1.15,      // grip of the rear tyres in a drift. Lower: longer, wider slides that are harder to end
  gasShare: 0.86,       // how much of that grip full gas may use up. Higher: more gas pushes the back out further
  ease: 12,             // this many degrees past the wanted angle, the wheels stop spinning. Lower: safer, higher: wilder
  spin: 0.76,           // full gas keeps the rear wheels spinning: they lose at least this share. Higher: fast drifts last longer
  fadeOut: 0.12,        // how long a drift takes to end after letting go of W
  endSpeed: 5.5,        // slower than this, a drift ends by itself
  // Steering in a drift
  lock: 35,             // how far the front wheels can turn in a slide, at any speed
  turnRate: 260,        // how fast the front wheels turn in a slide, degrees a second (183 in normal driving)
  angleGas: 34,         // the angle the steering help aims for with full gas and no steering key
  angleLift: 26,        // the same with no gas: less gas gives a tighter slide
  angleKey: 5,          // steering into the turn asks for this much more
  help: 1.7,            // strength of the steering help
  lean: 4,              // degrees the front wheels point into the turn on top of that, to pull the car around it
  bite: 9,              // the help never turns the front wheels further than this past the way they roll: more would only make them slide
  ahead: 0.15,          // the rear tyres react to the angle the car will have this much later. Higher: swings less far
  widen: 0.25,          // how much more the rear wheels spin while the angle is still too small. Higher: drifts widen faster
  calm: 0.32,           // how much it slows down the swing from one angle to another. Higher: fewer wobbles, but lazier
  // Jumps
  airCalm: 3,           // how quickly a car stops turning in the air. Lower: jumping out of a bend can end in a spin
  // Too much angle
  spinFrom: 40,         // from this angle on, the rear tyres grip more and more
  spinGrip: 2.5,        // how much more grip they have when the car is fully sideways
};

/** throttle -1..1, steer + is left, load: weight of the zombies hanging on (0..4). Only for a damaged car (shared/weak.ts): power is what is left of the engine (1 is all of it, and with a full load of zombies it is never less than that of a whole car), pull how far it steers by itself, + to the left (1 is a full turn of the wheel). */
export interface Input { throttle: number; steer: number; handbrake: boolean; load?: number; power?: number; pull?: number }
export interface Car {
  p: Vec3; q: Quat; v: Vec3; w: Vec3;
  steer: number; roll: number; // roll: how far the wheels have turned
  grounded: number; slide: number; flipped: number;
  drift: number; // 0 = normal driving, 1 = in a drift
  loose: number; // how much Space has loosened the rear tyres, 0 to 1
  gas: number; // the gas pedal, smoothed
  was: number; // the drift angle one step ago
  still?: Vec3; // where the car stands while it is held
}
const ramp = (a: number, b: number, x: number) => clamp((x - a) / (b - a), 0, 1);
/** How far the car points away from where it goes, in radians. + when it slides through a left turn. */
export const driftAngle = (c: { q: Quat; v: Vec3 }) => {
  const s = unrotate(c.q, c.v); return Math.hypot(s[0], s[2]) < 1 ? 0 : Math.atan2(-s[0], s[2]);
};
/** Share of its grip a tyre has at this slip: up to 1 at the best slip, then slowly less. x: slip as a multiple of the best slip. */
const tyre = (x: number) => (x < 1 ? x * (2 - x) : FEEL.slipFade + (1 - FEEL.slipFade) / (1 + ((x - 1) / 3) ** 2));
/** Another player's car, seen as a moving obstacle. */
export interface Other { p: Vec3; q: Quat; v: Vec3; hitV?: Vec3 }
/**
 * The speed to use in a crash: the fastest from the last moments. By the time we see another
 * car touch us, its own player's computer has already slowed it down for the same crash.
 */
export const fastest = (recent: Vec3[]): Vec3 => recent.reduce((a, b) => (len(b) > len(a) ? b : a));

export const newCar = (p: Vec3, yaw: number): Car => ({
  p: [...p], q: fromYaw(yaw), v: [0, 0, 0], w: [0, 0, 0], steer: 0, roll: 0, grounded: 0, slide: 0, flipped: 0, drift: 0, loose: 0, gas: 0, was: 0,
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
  const steer = clamp(inp.steer, -1, 1), load = inp.load ?? 0, wantGas = inp.handbrake ? 0 : Math.max(0, inp.throttle);
  car.gas += clamp(wantGas - car.gas, -dt / (steer ? FEEL.gasDown : FEEL.gasOff), dt / FEEL.gasUp);

  // Drifting. Only Space while steering starts it, W keeps it alive. All of it changes only the grip and the front wheels: the tyres do the rest.
  const angle = driftAngle(car), out = Math.abs(angle) / DEG, way = Math.sign(angle), sliding = vf > 0 && out > 8, swing = clamp((angle - car.was) / dt, -4, 4); // swing: how fast that changes
  car.was = angle;
  const pull = inp.handbrake && vf > 3 && (steer !== 0 || sliding);
  car.loose = clamp(car.loose + (pull ? dt / FEEL.looseIn : -dt / FEEL.looseOut), 0, 1);
  if (pull && sp > FEEL.startSpeed) car.drift = Math.min(1, car.drift + dt / FEEL.looseIn);
  else if (!(car.gas > 0.1 && vf > FEEL.endSpeed && (sliding || steer))) car.drift = Math.max(0, car.drift - dt / FEEL.fadeOut);

  // Steering. In a drift the front wheels look where the car is going, plus what is needed for the angle the driver asks for. The pull of a damaged car is no steering of the driver: it never starts, holds or ends a drift.
  const normal = clamp(steer + (inp.pull ?? 0), -1, 1) * 0.58 / (1 + (sp / 15) ** 1.5), lock = FEEL.lock * DEG;
  let target = normal, rate = 3.2, spinning = 1; // spinning: how much the gas may loosen the rear wheels
  const help = Math.max(car.drift, vf > 6 && !inp.handbrake ? ramp(8, 16, out) : 0); // also after a drift, or when a crash or a bump has turned the car
  if (help > 0 && vf > 1) {
    const local = unrotate(q, car.v), turning = dot(car.w, rotate(q, [0, 1, 0])), rolls = Math.atan2(local[0] + turning * WHEELS[0][2], vf); // where the front wheels are really going
    const hold = (lerp(FEEL.angleLift, FEEL.angleGas, car.gas) + FEEL.angleKey * Math.abs(steer)) * car.drift;
    const to = steer ? Math.sign(steer) : sliding ? way : 0, want = to * hold * DEG;
    const aim = rolls + clamp((want - angle) * FEEL.help + to * FEEL.lean * DEG * car.drift - swing * FEEL.calm, -FEEL.bite * DEG, FEEL.bite * DEG);
    // Like a good driver: less wheelspin once the angle is wider than asked for, or when steering against the slide
    const soon = Math.max(0, out + (way * swing * FEEL.ahead) / DEG); // the angle a moment from now
    spinning = to === way ? 1 - ramp(0, FEEL.ease, soon - hold) + FEEL.widen * ramp(hold * 0.9, hold * 0.4, soon) : 1 - ramp(0, FEEL.ease / 2, out);
    target = clamp(lerp(normal, aim, help), -lock, lock); rate = lerp(rate, FEEL.turnRate * DEG, help);
  }
  car.steer += clamp(target - car.steer, -rate * dt, rate * dt);
  car.roll += (vf / WHEEL_R) * dt;
  car.grounded = 0; car.slide = 0;

  // Standing still: below walking speed and without gas, all four wheels hold the car where it is, on slopes too.
  const holding = Math.abs(vf) < 1.2 && (inp.handbrake || inp.throttle === 0);
  if (!holding || sp > 1.5) car.still = undefined; else if (!car.still || len(sub(p, car.still)) > 0.3) car.still = [...p];
  const off: Vec3 = car.still ? sub(p, car.still) : [0, 0, 0];

  const downhill = Math.max(0, -Math.sign(vf) * fwd[1]) * G;
  const weaker = (1 - (inp.power ?? 1)) * clamp(1 - load / 4, 0, 1); // the more zombies hang on, the less the damage counts: everyone can still get away
  const power = (FEEL.engine / 2) * (1 - 0.15 * load) * (1 - weaker), rearGrip = lerp(lerp(FEEL.gripRear, FEEL.gripDrift, car.drift), FEEL.gripSpace, car.loose) * (1 + FEEL.spinGrip * ramp(FEEL.spinFrom, 90, out) * car.drift);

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

    // Along the wheel: engine, brakes, or simply rolling
    let fl = 0;
    if (holding) { const most = inp.handbrake ? 1e9 : 4000; fl = clamp(-vl * 6000 - dot(off, f) * 40000, -most, most); }
    else if (inp.handbrake && !front) fl = clamp(-vl * 6000, -1, 1) * Math.max(0, (MASS * (FEEL.handbrake + downhill)) / 2 - 420);
    else if (!inp.handbrake && inp.throttle * vf < -0.8 && inp.throttle) fl = Math.sign(inp.throttle) * (front ? FEEL.brakeFront : FEEL.brakeRear);
    else if (!inp.handbrake && inp.throttle) {
      if (!front) fl = (inp.throttle > 0 ? lerp(inp.throttle, car.gas, car.drift) : inp.throttle) * power * clamp(1.15 - (Math.abs(vf) / (inp.throttle > 0 ? TOP_SPEED : 11)) ** 2 * 1.15, 0, 1);
    } else fl = clamp(-vl * 6000, -420, 420);

    // Across the wheel: the grip grows with the slip, and slowly gets less when the tyre slides
    const grip = press * (front ? FEEL.gripFront : rearGrip), slip = Math.atan2(Math.abs(vs), Math.abs(vl)) / (FEEL.slipPeak * DEG);
    let fs = -Math.sign(vs) * Math.min(Math.abs(vs) * 9000, grip * (sp < 3 ? 1 : tyre(slip)));
    if (car.still) fs = clamp(-vs * 9000 - dot(off, side) * 40000, -grip, grip);

    // Both share one grip. Normally sideways comes first, so the engine and the brakes never make the car slide. In a drift the engine takes its part first, and the back moves out.
    const all = press * (front ? FEEL.gripFront : Math.max(FEEL.traction, rearGrip)), rest = Math.sqrt(Math.max(0, all ** 2 - fs ** 2));
    if (front || !car.drift || inp.throttle <= 0 || inp.handbrake) fl = clamp(fl, -rest, rest);
    else {
      fl = Math.min(fl, lerp(rest, grip * FEEL.gasShare * Math.min(1, spinning), car.drift));
      const used = Math.max(fl / Math.max(grip, 1), FEEL.spin * car.gas * spinning), left = Math.sqrt(Math.max(0, 1 - used ** 2)); // spinning wheels hold less sideways, even at a speed where the engine has little push left
      fs *= lerp(1, left, car.drift);
    }
    if (!front && Math.abs(vs) > (car.loose || car.drift ? 1 : 2.4)) car.slide = Math.max(car.slide, Math.min(1, Math.abs(vs) / 9));
    // Push from above the contact point: keeps the car from tipping over in fast turns. Engine and brakes push from lower down, so the weight moves back and forward.
    push(mul(f, fl), add(contact, mul(c.up, 0.4))); push(mul(side, fs), add(contact, mul(c.up, 0.55)));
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
  // The fewer wheels touch the ground, the more the turning calms down: jumping out of a bend must not end in a spin.
  const free = (1 - car.grounded / 4) * dot(car.w, up) * INERTIA[1] * FEEL.airCalm; for (let i = 0; i < 3; i++) torque[i] -= up[i] * free;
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
