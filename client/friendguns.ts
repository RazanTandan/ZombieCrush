// The guns of friends on this screen: where they aim, every shot, and reloading. The server says that much with the positions of the cars. The rest every browser works out for itself.
import { carInfo } from "../cars/list";
import { flight, spread } from "../shared/gun";
import { add, clamp, rotate, type Quat, type Vec3 } from "../shared/math";
import type { WeaponInfo } from "../weapons/list";
import type { Seen } from "./crowd";
import type { GunDrawer } from "./drawgun";
import type { Draw } from "./graphics/gl";
import type { Aim } from "./remote";
import type { Mark, Pose, Shots } from "./shots";

const FAR = 170, MOST = 3; // metres: further away nobody sees a shot; and how many of them show at once after a gap in the connection
/** shots: the last one that was shown, at: when. heat: like in shared/gun.ts, for the spread. full: when it began to reload, or 0. */
interface Known { shots: number; at: number; heat: number; full: number }
export interface Friend { id: number; type: string; p: Vec3; q: Quat; v: Vec3; aim: Aim | null }

export class FriendGuns {
  private known = new Map<number, Known>();
  constructor(private shots: Pick<Shots, "marks" | "show">, private guns: Pick<GunDrawer, "draw">) {}

  /** Puts the guns of all friends into the picture, and shows the shots they have fired since the last one. */
  draw(list: Draw[], friends: Friend[], gun: WeaponInfo, zombies: Seen[], pose: Pose, eye: Vec3, now: number, dt: number) {
    for (const { id, type, p, q, v, aim } of friends) {
      const car = carInfo(type); if (!aim) { this.known.delete(id); this.guns.draw(list, gun, { id, car, p, q, v, way: rotate(q, [0, 0.06, 1]) }, dt); continue; } // between rounds it looks ahead
      const k = this.known.get(id) ?? { shots: aim.shots, at: now, heat: 0, full: 0 }, { yaw, pitch } = aim, way: Vec3 = [Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)]; this.known.set(id, k);
      if (!aim.reloading) k.full = 0; else if (!k.full) k.full = now;
      this.guns.draw(list, gun, { id, car, p, q, v, way, reload: k.full ? clamp((now - k.full) / (gun.reload * 1000), 0, 1) : -1 }, dt);
      if (aim.shots < k.shots) k.shots = aim.shots; if (aim.shots === k.shots) continue; // a new round starts to count again
      const o = add(p, rotate(q, [car.roof[0], car.roof[1] + gun.height, car.roof[2]])), near = Math.hypot(p[0] - eye[0], p[2] - eye[2]) < FAR, marks: Mark[] = near ? this.shots.marks(zombies, pose, id, now) : [];
      k.heat = Math.max(0, k.heat - Math.max(0, now - k.at - 50 - 1000 / gun.rate) / (gun.burst.rest * 1000)); k.at = now;
      for (let n = Math.max(k.shots, aim.shots - MOST) + 1; n <= aim.shots; n++) { k.heat = Math.min(1, k.heat + 1 / gun.burst.wild); if (near) this.shots.show(id, gun, n, o, flight(yaw, pitch, spread(gun, k.heat, 0), n), v, marks, now); }
      k.shots = aim.shots;
    }
  }
}
