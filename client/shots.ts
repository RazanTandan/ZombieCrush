// What a bullet hits on this screen, from my gun or a friend's. Only for the picture: the server decides what really happens.
import { along, meets, ON_CAR, stop, type Part, type Target } from "../shared/bullets";
import { objectInfo } from "../objects/list";
import { rotate, type Quat, type Vec3 } from "../shared/math";
import type { World } from "../shared/world";
import { DOWN, HOLD, SPOTS } from "../shared/zombies";
import type { WeaponInfo } from "../weapons/list";
import type { Crowd, Seen } from "./crowd";
import type { GunDrawer } from "./drawgun";
import type { Dust } from "./graphics/dust";

const BRIGHT = 4; // every fourth shot is a tracer
/** Where a car is on this screen, by the id of its player. */
export type Pose = (car: number) => { p: Vec3; q: Quat } | null;
export type Mark = Target & { s: Seen };

export class Shots {
  constructor(private world: World, private guns: Pick<GunDrawer, "shot">, private dust: Pick<Dust, "bleed" | "strike" | "splash">, private crowd: Pick<Crowd, "hidden" | "struck">) {}

  /** All zombies that a player can hit: not those on their own car. */
  marks(zombies: Seen[], pose: Pose, shooter: number, now: number): Mark[] {
    return zombies.filter((s) => !(s.st === HOLD && s.car === shooter) && !this.crowd.hidden(s.id, now)).map((s) => {
      const on = s.st === HOLD ? pose(s.car) : null, o = on && rotate(on.q, [SPOTS[s.spot][0], 0, SPOTS[s.spot][1]]), x = on ? on.p[0] + o![0] : s.x, z = on ? on.p[2] + o![2] : s.z; // on a car it is where that car is on this screen
      return { s, kind: s.kind, x, z, h: this.world.ground(x, z).h + (s.st === HOLD ? ON_CAR : 0), yaw: s.yaw, down: s.st === DOWN };
    });
  }
  /** The first one on the way of a bullet, after how many metres, and where it is hit. */
  first(list: Mark[], o: Vec3, d: Vec3, far: number): { s: Seen; t: number; part: Part; at: Mark } | null {
    let best: { s: Seen; t: number; part: Part; at: Mark } | null = null; for (const z of list) { if (Math.hypot(z.x - o[0], z.z - o[2]) > far + 3) continue; const hit = meets(this.world, o, d, z); if (hit && hit.t < far) { best = { s: z.s, ...hit, at: z }; far = hit.t; } } return best;
  }
  /** What a solid thing at p is made of. Nothing if it is the ground. */
  private made(p: Vec3) {
    if (p[1] < this.world.ground(p[0], p[2]).h + 0.12) return;
    let best = 1e9, type = ""; for (const o of this.world.props) { const x = p[0] - o.x, z = p[2] - o.z; if (Math.abs(x) > 9 || Math.abs(z) > 9) continue; const a = objectInfo(o.type).solid(o.s), c = Math.cos(o.yaw), s = Math.sin(o.yaw), d = "r" in a ? Math.hypot(x, z) - a.r : Math.max(Math.abs(x * c - z * s) - a.box[0], Math.abs(x * s + z * c) - a.box[1]); if (d < best) { best = d; type = o.type; } } // whichever edge is closest
    return best < 0.5 ? objectInfo(type).made : undefined;
  }
  /** Shows bullet number n of a player, from o in direction d: flash, tracer, and what it throws up where it hits. v: the speed of the car. Returns the zombie it hits. */
  show(shooter: number, info: WeaponInfo, n: number, o: Vec3, d: Vec3, v: Vec3, list: Mark[], now: number): Seen | null {
    const { world, dust } = this, far = stop(world, o, d, info.range), hit = this.first(list, o, d, far), end = along(o, d, hit?.t ?? far);
    this.guns.shot(shooter, info, o, end, v, n % BRIGHT === 1);
    if (hit) { dust.bleed(end, d, hit.s.kind.scale); this.crowd.struck({ ...hit.s, x: hit.at.x, z: hit.at.z }, now, hit.part, end, d); }
    else if (end[1] < 0 && o[1] > 0) dust.splash(along(o, d, -o[1] / d[1])); else if (far < info.range) dust.strike(world, end, d, this.made(end));
    return hit?.s ?? null;
  }
}
