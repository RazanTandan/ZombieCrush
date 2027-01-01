// Is this car position possible? Every browser drives its own car, so that steering reacts at once. The server therefore checks everything it says, and nobody can fly, jump or fake a speed.
import type { Vec3 } from "../shared/math";
import { SEND_HZ, unpack, type Wire } from "../shared/protocol";
import { newPlace, revive, wrecked } from "./damage";
import { send, world, type Conn, type Room } from "./rooms";

/**
 * Accepts a position only if it is a real, reachable one. reset: the player went back to the road or to the start, or has put a new car where the server wanted it.
 * Returns where the car was before, or nothing if it didn't drive there.
 */
export function move(room: Room, c: Conn, s: unknown, reset: boolean, now: number): Vec3 | undefined {
  if (!Array.isArray(s) || s.length !== 12 || !s.every((v) => typeof v === "number" && Number.isFinite(v))) return;
  if (Math.abs(s[0]) > 300 || Math.abs(s[2]) > 300 || Math.abs(s[1]) > 100 || Math.hypot(s[7], s[8], s[9]) > 75) return;
  if (Math.abs(Math.hypot(s[3], s[4], s[5], s[6]) - 1) > 0.05) return;
  const to = newPlace(c); if (reset && wrecked(c) && !(to && Math.hypot(s[0] - to[0], s[2] - to[2]) < 6)) return; // a wreck stays where it is
  c.budget = Math.min(150, c.budget + ((now - c.seen) / 1000) * 60); // metres it may have driven since the last message
  c.seen = now;
  const from = c.p; let jumped = !c.state, d = 0;
  if (c.state) {
    d = Math.hypot(s[0] - c.state[0], s[1] - c.state[1], s[2] - c.state[2]);
    const home = world.spawn(c.slot).p, sane = d < 130 || Math.hypot(s[0] - home[0], s[2] - home[2]) < 5;
    if (reset && (to || (sane && (c.freeReset || now - c.lastReset > 1500)))) { c.lastReset = now; c.freeReset = false; jumped = true; }
    else if (d > c.budget) return void send(c.ws, { t: "fix", s: c.state });
    else c.budget -= d;
  }
  c.state = s as Wire;
  const u = unpack(c.state), was = c.v;
  c.p = u.p; c.q = u.q; c.v = u.v;
  if (jumped) {
    c.steps = []; c.speed = c.before = c.swerve = 0; c.safeUntil = Math.max(c.safeUntil, now + 2500);
    room.horde?.release(c.id, now); if (to && reset) revive(room, c, now);
    return;
  }
  // The speed must match the distance really driven, so a fake speed can't crush anything.
  c.steps.push(d); if (c.steps.length > 4) c.steps.shift();
  const driven = c.steps.reduce((a, b) => a + b, 0) / c.steps.length * SEND_HZ, v = Math.hypot(...c.v);
  c.before = c.speed; c.speed = Math.min(v, driven * 1.3 + 3);
  const old = Math.hypot(was[0], was[2]), turn = old > 4 && v > 4 ? Math.abs(Math.atan2(was[0] * c.v[2] - was[2] * c.v[0], was[0] * c.v[0] + was[2] * c.v[2])) : 0;
  c.swerve += (turn * SEND_HZ * c.speed - c.swerve) * 0.35; // sideways pull, in m/s²
  return from;
}
