// Puts one car into the picture: its body and wheels, dirt and brake lights, tyre marks, dust, smoke and sound.
// My car, friends' cars and the one behind the menu all go this way. Every browser works all of this out for itself from what it knows anyway: nothing is sent for it.
import { carInfo, CARS } from "../cars/list";
import { castWheel, forwardSpeed, G, WHEELS } from "../shared/car";
import { add, lerp, mul, rotate, type Quat, type Vec3 } from "../shared/math";
import type { World } from "../shared/world";
import type { Camera } from "./camera";
import { soil, type Dust } from "./graphics/dust";
import { model, type Draw, type Geo, type Renderer } from "./graphics/gl";
import { CAR_MODELS } from "./graphics/models";
import { PIECES } from "./graphics/pieces";
import type { Ears } from "./sound/ears";

/** One car at this moment. id: whose, -1 = the one behind the menu. type: the id of the car. roll: how far the wheels have turned. slide: 0 to 1. */
export interface Shown { id: number; type: string; p: Vec3; q: Quat; v: Vec3; steer: number; roll: number; slide: number; paint: Vec3 }
/** hurt: engine smoke, 0 to 3, see Smoker in graphics/dust.ts. It stays off until stage 3 adds damage. */
interface Wear { dirt: number; brake: number; hurt: number }

export class CarDrawer {
  private models; private bare: Record<string, Geo>; private wear = new Map<number, Wear>();
  /** Every car has a real gun in this mode. Dusti then comes without the one that is only decoration. */
  armed = false;

  constructor(private world: World, private R: Renderer, private dust: Dust, private ears: Ears, private camera: Camera) {
    this.models = Object.fromEntries(CARS.map(({ id }) => { const c = CAR_MODELS[id]; const front = { geo: R.fromMesh(c.plainWheel()), r: c.wheelRadius }; return [id, { body: R.fromMesh(c.plainBody()), front, rear: c.rear ? { geo: R.fromMesh(c.rear.plainWheel()), r: c.rear.wheelRadius } : front }]; }));
    this.bare = Object.fromEntries(CARS.filter(({ id }) => CAR_MODELS[id].bare).map(({ id }) => [id, R.fromMesh(PIECES[`${id} bare`].plain())]));
  }

  /** Everyone starts with a clean car on clean ground. */
  clean() { this.wear.clear(); this.R.tracks?.clear(); }

  /** Dirt and brake lights. pedal: the player's own brake; for other cars it is guessed from how fast they slow down. */
  private wearOf(c: Shown, dt: number, pedal?: boolean): Wear {
    let w = this.wear.get(c.id); if (!w) this.wear.set(c.id, w = { dirt: 0.12, brake: 0, hurt: 0 });
    const v = forwardSpeed(c), slowing = -(this.dust.push(c.id) + G * rotate(c.q, [0, 0, 1])[1]) * Math.sign(v); // hills slow a car down too, that is no braking
    w.dirt = Math.min(1, w.dirt + (Math.hypot(...c.v) * dt) / 4200); // fully dirty after about 4 km
    w.brake = lerp(w.brake, (pedal ?? (slowing > 2.5 && Math.abs(v) > 1)) ? 1 : 0, 1 - Math.exp(-14 * dt)); return w;
  }

  /** Adds a car and its wheels to the list of things to draw. */
  draw(list: Draw[], c: Shown, now: number, dt: number, pedal?: boolean) {
    const { world, dust, ears, R } = this, { id, type, p, q, v, steer, roll, slide, paint } = c, look = id < 0 ? { dirt: 0.2, brake: 0, hurt: 0 } : this.wearOf(c, dt, pedal);
    const { body, front, rear } = this.models[carInfo(type).id], bare = this.armed ? this.bare[carInfo(type).id] : undefined, part = { type, dirt: look.dirt, brake: look.brake }, cam = this.camera.pos;
    list.push({ geo: bare ?? body, m: model(p, q), paint, car: { ...part, wheel: false, flip: false, ...(bare ? { piece: `${carInfo(type).id} bare` } : {}) } });
    const feet: Vec3[] = []; let down = false;
    WHEELS.forEach((_, i) => {
      const { geo, r } = i > 1 ? rear : front, w = castWheel(world, p, q, i), at = add(w.mount, mul(w.up, -(w.t - r)));
      let wq = q;
      if (i < 2 && steer) wq = turn(wq, w.up, steer);
      wq = turn(wq, rotate(wq, [1, 0, 0]), roll % (Math.PI * 2));
      list.push({ geo, m: model(at, wq), car: { ...part, wheel: true, rear: i > 1, flip: i % 2 === 1 } });
      down ||= w.hit; if (id < 0) return;
      const foot = add(at, mul(w.up, -r)), dry = w.hit && at[1] > 0.3; if (dry && i > 1) feet.push(foot);
      if (dry) dust.wheel(world, foot, v, slide, i > 1, dt, cam ? Math.hypot(foot[0] - cam[0], foot[2] - cam[2]) : 0);
      // The front wheels run in the same line as the rear ones, so they only draw their own mark in a slide.
      if (R.tracks) R.tracks.roll(id * 4 + i, world, foot, v, dry && (i > 1 || slide > 0.25) ? Math.min(1, soil(world, foot[0], foot[2], foot[1]).mark + slide * 0.75) : 0, now / 1000);
    });
    dust.car(world, { id, type, p, q, v, slide, feet, down, hurt: look.hurt }, dt);
    if (id >= 0) ears.car({ id, type, p, q, v, slide, push: dust.push(id), down });
  }
}

/** Turns q by exactly a around an axis. */
function turn(q: Quat, axis: Vec3, a: number): Quat {
  const s = Math.sin(a / 2), [x, y, z] = mul(axis, s), w = Math.cos(a / 2), [X, Y, Z, W] = q;
  return [w * X + x * W + y * Z - z * Y, w * Y - x * Z + y * W + z * X, w * Z + x * Y - y * X + z * W, w * W - x * X - y * Y - z * Z];
}
