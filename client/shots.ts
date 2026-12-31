// What a bullet hits on this screen, from my gun or a friend's. Only for the picture: the server decides what really happens.
import { along, meets, ON_CAR, stop, type Target } from "../shared/bullets";
import { rotate, type Quat, type Vec3 } from "../shared/math";
import type { World } from "../shared/world";
import { DOWN, HOLD, SPOTS } from "../shared/zombies";
import type { WeaponInfo } from "../weapons/list";
import type { Seen } from "./crowd";
import type { GunDrawer } from "./drawgun";
import type { Dust } from "./graphics/dust";

const BRIGHT = 4; // every fourth shot is a tracer
/** Where a car is on this screen, by the id of its player. */
export type Pose = (car: number) => { p: Vec3; q: Quat } | null;
export type Mark = Target & { s: Seen };

export class Shots {
  constructor(private world: World, private guns: Pick<GunDrawer, "shot">, private dust: Pick<Dust, "bleed" | "strike">, private hidden: (zombie: number, now: number) => boolean) {}

  /** All zombies that a player can hit: not those on their own car. */
  marks(zombies: Seen[], pose: Pose, shooter: number, now: number): Mark[] {
    return zombies.filter((s) => !(s.st === HOLD && s.car === shooter) && !this.hidden(s.id, now)).map((s) => {
      const on = s.st === HOLD ? pose(s.car) : null, o = on && rotate(on.q, [SPOTS[s.spot][0], 0, SPOTS[s.spot][1]]), x = on ? on.p[0] + o![0] : s.x, z = on ? on.p[2] + o![2] : s.z; // on a car it is where that car is on this screen
      return { s, kind: s.kind, x, z, h: this.world.ground(x, z).h + (s.st === HOLD ? ON_CAR : 0), yaw: s.yaw, down: s.st === DOWN };
    });
  }
  /** The first one on the way of a bullet, and after how many metres. */
  first(list: Mark[], o: Vec3, d: Vec3, far: number): { s: Seen; t: number } | null {
    let best: { s: Seen; t: number } | null = null; for (const z of list) { if (Math.hypot(z.x - o[0], z.z - o[2]) > far + 3) continue; const hit = meets(this.world, o, d, z); if (hit && hit.t < far) { best = { s: z.s, t: hit.t }; far = hit.t; } } return best;
  }
  /** Shows bullet number n of a player, from o in direction d: flash, tracer, and what it throws up where it hits. v: the speed of the car. Returns the zombie it hits. */
  show(shooter: number, info: WeaponInfo, n: number, o: Vec3, d: Vec3, v: Vec3, list: Mark[]): Seen | null {
    const { world, dust } = this, far = stop(world, o, d, info.range), hit = this.first(list, o, d, far), end = along(o, d, hit?.t ?? far);
    this.guns.shot(shooter, info, o, end, v, n % BRIGHT === 1);
    if (hit) dust.bleed(end, d, hit.s.kind.scale); else if (far < info.range) dust.strike(world, end);
    return hit?.s ?? null;
  }
}
