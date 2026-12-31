// Puts the gun of a car into the picture: it turns on the roof, kicks back, flashes, and sends off tracers.
import type { CarInfo } from "../cars/list";
import { add, lerp, mul, norm, rotate, smooth, sub, unrotate, type Quat, type Vec3 } from "../shared/math";
import { WEAPONS, type WeaponInfo } from "../weapons/list";
import type { Dust } from "./graphics/dust";
import { model, type Draw, type Geo, type Renderer } from "./graphics/gl";
import { PIECES } from "./graphics/pieces";

const FAST = 380, LONG = 7, TIP = 0.55; // a tracer: metres a second, and metres long. And how far a gun looks up while it reloads, in radians
interface Tracer { from: Vec3; way: Vec3; far: number; gone: number }
const times = ([x, y, z, w]: Quat, [X, Y, Z, W]: Quat): Quat => [w * X + x * W + y * Z - z * Y, w * Y - x * Z + y * W + z * X, w * Z + x * Y - y * X + z * W, w * W - x * X - y * Y - z * Z];
const upDown = (a: number): Quat => [Math.sin(-a / 2), 0, 0, Math.cos(a / 2)], leftRight = (a: number): Quat => [0, Math.sin(a / 2), 0, Math.cos(a / 2)];

export class GunDrawer {
  private geos: Record<string, Geo>; private tracers: Tracer[] = [];
  /** How far each player's gun is kicked back right now, 0 to 1. */
  private kick = new Map<number, number>();
  constructor(R: Renderer, private dust: Dust) { this.geos = Object.fromEntries([...WEAPONS.flatMap(({ id }) => [`${id} mount`, `${id} gun`]), "tracer"].map((n) => [n, R.fromMesh(PIECES[n].plain())])); }

  private add(list: Draw[], piece: string, m: Draw["m"], type: string) { list.push({ geo: this.geos[piece], m, car: { type, piece, loose: true, wheel: false, flip: false, dirt: 0.1, brake: 0 } }); }
  /** The gun of one car. way: where it points, in the world. reload: how much of the reloading is done, 0 to 1, or -1. */
  draw(list: Draw[], id: number, car: CarInfo, gun: WeaponInfo, p: Vec3, q: Quat, way: Vec3, dt: number, reload = -1) {
    const [x, y, z] = car.roof, at = add(p, rotate(q, [x, y + gun.height, z])), l = unrotate(q, way), turned = times(q, leftRight(Math.atan2(l[0], l[2]))), k = (this.kick.get(id) ?? 0) * Math.exp(-22 * dt); this.kick.set(id, k);
    this.add(list, `${gun.id} mount`, model(at, turned), car.id); this.add(list, `${gun.id} gun`, model(add(at, mul(way, -0.055 * k)), times(turned, upDown(Math.asin(Math.max(-1, Math.min(1, l[1]))) + (reload < 0 ? 0 : TIP * smooth(0, 0.1, reload) * (1 - smooth(0.9, 1, reload)))))), car.id);
  }
  /** One shot: from the joint of the gun to where the bullet ends. v: the speed of the car. bright: it leaves a line of light. */
  shot(id: number, gun: WeaponInfo, from: Vec3, to: Vec3, v: Vec3, bright: boolean) {
    const way = norm(sub(to, from)), end = add(from, mul(way, gun.barrel)); this.kick.set(id, 1); this.dust.flash(end, way, v);
    const far = Math.hypot(...sub(to, end)); if (bright && far > 4) this.tracers.push({ from: end, way, far, gone: 0 });
  }
  /** The tracers that are on their way. */
  fly(list: Draw[], dt: number) {
    this.tracers = this.tracers.filter((t) => {
      const head = Math.min(t.far, t.gone + LONG), l = head - t.gone; if (l < 0.2) return false;
      const m = model(add(t.from, mul(t.way, lerp(t.gone, head, 0.5))), times(leftRight(Math.atan2(t.way[0], t.way[2])), upDown(Math.asin(t.way[1])))); for (let i = 8; i < 11; i++) m[i] *= l; this.add(list, "tracer", m, "");
      t.gone += FAST * dt; return true;
    });
  }
}
