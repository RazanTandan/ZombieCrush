// Puts the gun of a car into the picture: it turns on the roof, kicks back, flashes, gets hot, throws out shells, sends off tracers, and changes its box of bullets. What is heard of it comes at the same moment.
import type { CarInfo } from "../cars/list";
import { add, lerp, mul, norm, rotate, spin, sub, unrotate, type Quat, type Vec3 } from "../shared/math";
import type { World } from "../shared/world";
import { WEAPONS, type WeaponInfo } from "../weapons/list";
import type { Dust } from "./graphics/dust";
import { model, type Draw, type Geo, type Renderer } from "./graphics/gl";
import { WEAPON_MODELS } from "./graphics/models";
import { PIECES } from "./graphics/pieces";
import { DROPS, handling } from "./reload";
import type { Ears } from "./sound/ears";

const FAST = 380, LONG = 7, TIP = 0.55; // a tracer: metres a second, and metres long. And how far a gun looks up while it reloads, in radians
const HOT = 45, COOL = 6, LIGHT = 9, AFTER = 16; // the barrel: hot after this many shots, cool again after about this many seconds. And the light of a shot: how strong, and how fast it goes out. It never goes out completely between two shots: hard flickering is bad for some people's eyes
interface Tracer { from: Vec3; way: Vec3; far: number; gone: number }
/** What this file remembers about one gun. kick: how far it is kicked back, 0 to 1. warm: its barrel, 0 to 1. fed: how many bullets the belt has moved on, and how many it should have. done: how much of the reloading was done in the last picture. light: of the last shot, and where. */
interface Held { kick: number; warm: number; fed: number; feed: number; done: number; light: number; at: Vec3 }
/** An empty box that has fallen off. mid: the middle of the box, seen from the joint of its gun. */
interface Dropped { gun: string; p: Vec3; q: Quat; v: Vec3; w: Vec3; age: number }
/** A car with its gun. way: where the gun points, in the world. reload: how much of the reloading is done, 0 to 1, or -1. empty: no bullets at all. */
export interface Armed { id: number; car: CarInfo; p: Vec3; q: Quat; v: Vec3; way: Vec3; reload?: number; empty?: boolean }
const times = ([x, y, z, w]: Quat, [X, Y, Z, W]: Quat): Quat => [w * X + x * W + y * Z - z * Y, w * Y - x * Z + y * W + z * X, w * Z + x * Y - y * X + z * W, w * W - x * X - y * Y - z * Z];
const upDown = (a: number): Quat => [Math.sin(-a / 2), 0, 0, Math.cos(a / 2)], leftRight = (a: number): Quat => [0, Math.sin(a / 2), 0, Math.cos(a / 2)], roll = (a: number): Quat => [0, 0, Math.sin(a / 2), Math.cos(a / 2)];
/** The middle of a simple model. */
const middle = (pos: number[]): Vec3 => [0, 1, 2].map((k) => { let a = 1e9, b = -1e9; for (let i = k; i < pos.length; i += 3) { a = Math.min(a, pos[i]); b = Math.max(b, pos[i]); } return (a + b) / 2; }) as Vec3;

export class GunDrawer {
  private geos: Record<string, Geo> = {}; private middles: Record<string, Vec3> = {}; private tracers: Tracer[] = []; private boxes: Dropped[] = []; private guns = new Map<number, Held>();
  constructor(R: Renderer, private world: World, private dust: Dust, private ears: Ears) {
    for (const n of ["tracer", ...WEAPONS.flatMap(({ id }) => ["mount", "gun", "box", "belt"].map((p) => `${id} ${p}`))]) if (PIECES[n]) { const m = PIECES[n].plain(); this.geos[n] = R.fromMesh(m); this.middles[n] = middle(m.pos); }
  }

  /** The light of all shots right now, for the renderer: x, y, z and how strong, for each gun. */
  get lights(): number[] { return [...this.guns.values()].filter((g) => g.light > 0.05).slice(-6).flatMap((g) => [...g.at, g.light]); }
  private add(list: Draw[], piece: string, m: Draw["m"], type: string, hot = 0) { list.push({ geo: this.geos[piece], m, paint: hot ? [1 + 2.6 * hot, 1 - 0.1 * hot, 1 - 0.4 * hot] : undefined, car: { type, piece, loose: true, wheel: false, flip: false, dirt: 0.1, brake: 0, hot } }); }
  private held(id: number) { let g = this.guns.get(id); if (!g) this.guns.set(id, g = { kick: 0, warm: 0, fed: 0, feed: 0, done: -1, light: 0, at: [0, 0, 0] }); return g; }

  /** The gun of one car. */
  draw(list: Draw[], gun: WeaponInfo, { id, car, p, q, v, way, reload = -1, empty = false }: Armed, dt: number) {
    const [x, y, z] = car.roof, { belt } = WEAPON_MODELS[gun.id], g = this.held(id), at = add(p, rotate(q, [x, y + gun.height, z])), l = unrotate(q, way), turned = times(q, leftRight(Math.atan2(l[0], l[2]))), hand = handling(reload);
    this.ears.reload(id, gun, p, id === this.ears.me, reload);
    const clicks = reload >= 0.74 && g.done >= 0 && g.done < 0.74; g.kick = clicks ? 0.5 : g.kick * Math.exp(-22 * dt); g.warm *= Math.exp(-dt / COOL); g.fed += (g.feed - g.fed) * (1 - Math.exp(-32 * dt));
    const tilt = times(turned, upDown(Math.asin(Math.max(-1, Math.min(1, l[1]))) + TIP * hand.tip)), joint = add(at, mul(way, -0.055 * g.kick)), place = (o: Vec3) => add(joint, rotate(tilt, o)), hot = Math.max(0, g.warm * 1.7 - 0.7);
    this.add(list, `${gun.id} mount`, model(at, turned), car.id); this.add(list, `${gun.id} gun`, model(joint, tilt), car.id, hot);
    if (hand.box !== "gone") this.add(list, `${gun.id} box`, model(hand.box === "new" ? add(place([hand.at[0], 0, 0]), rotate(q, [0, hand.at[1], 0])) : place(hand.at), tilt), car.id);
    if (belt && hand.belt && !empty) this.add(list, `${gun.id} belt`, model(place([...belt.at, 0]), times(tilt, roll((g.fed % 1) * belt.step - (1 - hand.belt) * Math.PI))), car.id);
    if (reload >= DROPS && g.done >= 0 && g.done < DROPS) this.drop(gun.id, place(hand.at), tilt, v); g.done = reload;
    if (g.warm > 0.4) this.dust.wisp(place([0, 0.03, gun.barrel * 0.96]), v, Math.min(1, (g.warm - 0.4) * 1.7), dt); if (g.light > 0.05) g.at = place([0, 0.05, gun.barrel + 0.25]);
  }
  /** One shot: from the joint of the gun to where the bullet ends. v: the speed of the car. bright: it leaves a line of light. */
  shot(id: number, gun: WeaponInfo, from: Vec3, to: Vec3, v: Vec3, bright: boolean) {
    const way = norm(sub(to, from)), end = add(from, mul(way, gun.barrel)), g = this.held(id), flat = Math.hypot(way[0], way[2]) || 1, right: Vec3 = [-way[2] / flat, 0, way[0] / flat], { shells } = WEAPON_MODELS[gun.id];
    if (g.kick < 1) this.ears.shot(gun, from, id === this.ears.me); // 1: it has already fired in this picture, after a gap in the connection. All those shots at once would be one loud bang
    g.kick = 1; g.warm = Math.min(1, g.warm + 1 / HOT); g.feed++; g.light = LIGHT * (0.8 + Math.random() * 0.4); g.at = end; this.dust.flash(end, way, v);
    if (shells) this.dust.shell(this.world, add(from, add(mul(right, -shells[0]), add([0, shells[1], 0], mul(way, shells[2])))), right, v);
    const far = Math.hypot(...sub(to, end)); if (bright && far > 4) this.tracers.push({ from: end, way, far, gone: 0 });
  }
  private drop(gun: string, joint: Vec3, q: Quat, v: Vec3) {
    const left = rotate(q, [1, 0, 0]); this.boxes.push({ gun, p: add(joint, rotate(q, this.middles[`${gun} box`])), q, v: [v[0] + left[0] * 2.3, v[1] * 0.5 + 1.3, v[2] + left[2] * 2.3], w: [(Math.random() - 0.5) * 5, (Math.random() - 0.5) * 6, -4 - Math.random() * 3], age: 0 }); if (this.boxes.length > 12) this.boxes.shift();
  }
  /** Everything that has left a gun: tracers on their way, and empty boxes. They lie on the ground for a while and then sink into it. */
  fly(list: Draw[], dt: number) {
    for (const g of this.guns.values()) g.light *= Math.exp(-AFTER * dt); // also for somebody who has just left
    this.tracers = this.tracers.filter((t) => {
      const head = Math.min(t.far, t.gone + LONG), l = head - t.gone; if (l < 0.2) return false;
      const m = model(add(t.from, mul(t.way, lerp(t.gone, head, 0.5))), times(leftRight(Math.atan2(t.way[0], t.way[2])), upDown(Math.asin(t.way[1])))); for (let i = 8; i < 11; i++) m[i] *= l; this.add(list, "tracer", m, "");
      t.gone += FAST * dt; return true;
    });
    this.boxes = this.boxes.filter((b) => {
      b.age += dt; b.v[1] -= 9.8 * dt; b.p = add(b.p, mul(b.v, dt)); b.q = spin(b.q, b.w, dt); const { h, n } = this.world.ground(b.p[0], b.p[2]), up = rotate(b.q, [0, 1, 0]), low = h + 0.1;
      if (b.p[1] < low) { // bounces, then comes to rest on its bottom or its lid
        b.p[1] = low; const hard = b.v[1] < -2; if (hard) this.dust.puff([b.p[0], h, b.p[2]], [0, 0, 0], 0.35, 4); b.v = [b.v[0] * 0.55, hard ? -b.v[1] * 0.3 : 0, b.v[2] * 0.55]; const s = up[1] < 0 ? -1 : 1, to = mul(n, s); b.w = hard ? mul(b.w, 0.5) : [(up[1] * to[2] - up[2] * to[1]) * 9, 0, (up[0] * to[1] - up[1] * to[0]) * 9];
      }
      const sunk = Math.max(0, b.age - 9) * 0.25; this.add(list, `${b.gun} box`, model(sub(add(b.p, [0, -sunk, 0]), rotate(b.q, this.middles[`${b.gun} box`])), b.q), ""); return b.age < 10.2;
    });
  }
}
