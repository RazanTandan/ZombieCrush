// Puts one car into the picture: its body and wheels, dirt and brake lights, damage, tyre marks, dust, smoke and sound. Also the burnt wrecks.
// My car, friends' cars and the one behind the menu all go this way. Every browser works all of this out for itself from what it knows anyway: nothing is sent for it.
import { carInfo, CARS } from "../cars/list";
import { castWheel, forwardSpeed, G, WHEELS } from "../shared/car";
import { add, clamp, lerp, mul, rotate, unrotate, type Quat, type Vec3 } from "../shared/math";
import type { World } from "../shared/world";
import type { Camera } from "./camera";
import { soil, type Dust } from "./graphics/dust";
import { battered, charred, lampsOf, smokeOf, stepOf, WRECK, type Hurt } from "./graphics/harm";
import { model, type Draw, type Geo, type Renderer } from "./graphics/gl";
import { CAR_MODELS } from "./graphics/models";
import { PIECES } from "./graphics/pieces";
import type { Ears } from "./sound/ears";
import { Wrecks, type Wreck } from "./wrecks";

/** One car at this moment. id: whose, -1 = the one behind the menu. type: the id of the car. roll: how far the wheels have turned. slide: 0 to 1. left: how much health it has, 0 to 1, only in modes in which cars have it. */
export interface Shown { id: number; type: string; p: Vec3; q: Quat; v: Vec3; steer: number; roll: number; slide: number; paint: Vec3; left?: number | null }
/** harm: how much damage it shows, 0 to 1. It follows the health, never in one jump. left: the health in the last picture. rock: how far the body leans right now after the blows of zombies, to the front and to the side, in radians, and how fast that changes. */
interface Wear { dirt: number; brake: number; harm: number; left: number | null; rock: [number, number, number, number] }
const ASH: Vec3 = [0.06, 0.055, 0.053];
const SHOWS = 0.45; // how much of the damage appears or disappears in a second

export class CarDrawer {
  private now = 0; private turn = 0; private models; private bare: Record<string, Geo>; private wear = new Map<number, Wear>();
  /** Every car has a real gun in this mode. Dusti then comes without the one that is only decoration. */
  armed = false;
  /** Places where something burns, for its light: x, y, z and how strong. */
  fires: number[] = [];
  private wrecks = new Wrecks(); private beaten = new Map<string, Geo>();

  constructor(private world: World, private R: Renderer, private dust: Dust, private ears: Ears, private camera: Camera) {
    this.models = Object.fromEntries(CARS.map(({ id }) => { const c = CAR_MODELS[id]; const front = { geo: R.fromMesh(c.plainWheel()), r: c.wheelRadius }; return [id, { body: R.fromMesh(c.plainBody()), front, rear: c.rear ? { geo: R.fromMesh(c.rear.plainWheel()), r: c.rear.wheelRadius } : front }]; }));
    this.bare = Object.fromEntries(CARS.filter(({ id }) => CAR_MODELS[id].bare).map(({ id }) => [id, R.fromMesh(PIECES[`${id} bare`].plain())]));
  }

  /** Everyone starts with a clean car on clean ground. */
  clean() { this.wear.clear(); this.wrecks.list = []; this.R.tracks?.clear(); }
  /** Is this player's car a burnt wreck in this picture? */
  wrecked(id: number) { return this.wrecks.list.some((w) => w.id === id && w.held); }
  /** The simple model of a car that is damaged, made when it is needed for the first time. bare: without the gun that is only decoration. */
  private plain(type: string, bare: boolean, step: number, side: number): Geo {
    const { body } = this.models[type]; if (!step || this.R.detailed) return bare ? this.bare[type] : body;
    const key = `${type} ${bare} ${step} ${side}`; let g = this.beaten.get(key); if (!g) this.beaten.set(key, g = this.R.fromMesh(battered(bare ? PIECES[`${type} bare`].plain() : CAR_MODELS[type].plainBody(), step, side))); return g;
  }
  /** Makes the models of damaged cars before they are needed, one in every picture. In the middle of a fight the picture would stand still for a moment. */
  ready(cars: { id: number; type: string }[]) {
    const { detailed, garage } = this.R, all = `${detailed} ${cars.map((c) => `${c.type} ${c.id % 2}`)}`; if (all === this.made) return;
    for (const c of cars) {
      const type = carInfo(c.type).id, bare = !!this.bare[type], part = { type, ...(bare ? { piece: `${type} bare` } : {}) };
      if (detailed) { if (garage && !garage.hasBeaten(part)) return void garage.beaten(part); continue; }
      const many = this.beaten.size; this.black(type, false); this.black(type, true); for (let step = 1; step <= WRECK && this.beaten.size === many; step++) this.plain(type, bare, step, c.id % 2 ? 1 : -1); if (this.beaten.size > many) return;
    }
    this.made = all;
  }
  private made = "";
  /** A burnt wheel. */
  private black(type: string, rear: boolean): Geo { const key = `${type} wheel ${rear}`, c = CAR_MODELS[type]; let g = this.beaten.get(key); if (!g) this.beaten.set(key, g = this.R.fromMesh(charred((rear && c.rear ? c.rear : c).plainWheel()))); return g; }
  /** A zombie hits a car at p. way: into the car. The body leans away from it a little and swings back: only the picture, not how it drives. */
  knock(id: number, p: Vec3, way: Vec3, c: { q: Quat; v: Vec3 }, glass: boolean, hard: number) {
    this.dust.knock(p, way, c.v, glass); const w = this.wear.get(id); if (!w) return;
    const l = unrotate(c.q, way); w.rock[2] += l[2] * 0.22 * hard; w.rock[3] += l[0] * 0.42 * hard;
  }

  /** Dirt and brake lights. pedal: the player's own brake; for other cars it is guessed from how fast they slow down. */
  private wearOf(c: Shown, dt: number, pedal?: boolean): Wear {
    const left = c.left ?? null; let w = this.wear.get(c.id); if (!w) this.wear.set(c.id, w = { dirt: 0.12, brake: 0, harm: left === null ? 0 : 1 - left, left, rock: [0, 0, 0, 0] });
    if (left === null || !w.left) w.harm = left === null ? 0 : 1 - left; else { const want = 1 - left, lost = w.left - left; w.harm = w.harm < want ? Math.min(want, w.harm + SHOWS * dt) : Math.max(want, w.harm - SHOWS * dt); if (lost > 0.05) { const a = this.turn++ * 2.4; w.rock[2] += Math.cos(a) * 0.5; w.rock[3] += Math.sin(a) * 0.9; } } w.left = left; // a heavy punch shakes it more
    const r = w.rock, n = Math.ceil(dt / 0.008); for (let i = 0; i < n; i++) for (const k of [0, 1]) { const h = dt / n; r[k + 2] += (-900 * r[k] - 15 * r[k + 2]) * h; r[k] = clamp(r[k] + r[k + 2] * h, -0.035, 0.035); } // a stiff spring: five times a second
    const v = forwardSpeed(c), slowing = -(this.dust.push(c.id) + G * rotate(c.q, [0, 0, 1])[1]) * Math.sign(v); // hills slow a car down too, that is no braking
    w.dirt = Math.min(1, w.dirt + (Math.hypot(...c.v) * dt) / 4200); // fully dirty after about 4 km
    if (this.wrecks.list.length) this.wrecks.leave(c.id, this.now);
    w.brake = lerp(w.brake, (pedal ?? (slowing > 2.5 && Math.abs(v) > 1)) ? 1 : 0, 1 - Math.exp(-14 * dt)); return w;
  }

  /** Adds a car and its wheels to the list of things to draw. */
  draw(list: Draw[], c: Shown, now: number, dt: number, pedal?: boolean) {
    const { world, dust, ears, R } = this, { id, type, p, q, v, steer, roll, slide, paint } = c, { id: car, engine } = carInfo(type); this.now = now;
    if (c.left == null) this.wrecks.drop(id); else if (!c.left) { if (this.wrecks.hold(c, now, () => dust.blast(world, p, !engine))) return void this.wear.delete(id); c = { ...c, left: 1 }; }
    const look = id < 0 ? { dirt: 0.2, brake: 0, harm: 0, rock: [0, 0, 0, 0] } : this.wearOf(c, dt, pedal), { front, rear } = this.models[car], bare = this.armed && !!this.bare[car], part = { type, dirt: look.dirt, brake: look.brake }, cam = this.camera.pos;
    const { harm, rock } = look, side = id % 2 ? 1 : -1, shakes = Math.abs(rock[0]) + Math.abs(rock[1]) > 1e-4, body = shakes ? turn(turn(q, rotate(q, [1, 0, 0]), rock[0]), rotate(q, [0, 0, 1]), -rock[1]) : q; // the same one of two ways to get damaged for the same player
    const hurt: Hurt | undefined = harm ? { harm, burnt: 0, heat: 0, side, lamps: lampsOf(harm, side, !engine, id, now), swing: Math.sin(now / 90 + id) * clamp(Math.hypot(...v) / 20, 0, 1) + rock[1] * 20 } : undefined;
    list.push({ geo: this.plain(car, bare, stepOf(harm), side), m: model(p, body), paint, car: { ...part, wheel: false, flip: false, ...(bare ? { piece: `${car} bare` } : {}), ...(hurt ? { hurt } : {}) } });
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
    const smokes = smokeOf(c.left); dust.car(world, { id, type, p, q, v, slide, feet, down, hurt: smokes }, dt);
    if (smokes > 2 && engine) this.fires.push(...add(p, rotate(q, add(engine.smoke, [0, 0.5, 0]))), glow(id, now) * 0.5);
    if (id >= 0) ears.car({ id, type, p, q, v, slide, push: dust.push(id), down });
  }
  /** All wrecks, after the cars. They make no sound. */
  ruins(list: Draw[], now: number, dt: number) { for (const x of this.wrecks.all(now)) this.ruin(list, x.w, x.age, x.sunk, now, dt); }
  private ruin(list: Draw[], { id, type, p, q, steer, roll }: Wreck, age: number, sunk: number, now: number, dt: number) {
    const { id: car, engine } = carInfo(type), bare = !!this.bare[car], side = id % 2 ? 1 : -1, burnt = clamp(age / 1.4, 0, 1), { front, rear } = this.models[car], low: Vec3 = [0, -sunk, 0];
    const hurt: Hurt = { harm: 0.96, burnt, heat: engine ? clamp(1 - age / 13, 0, 1) : 0, side, lamps: [0, 0, 0], swing: 0 }, part = { type, dirt: 0.5, brake: 0, hurt };
    list.push({ geo: this.plain(car, bare, WRECK, side), m: model(add(add(p, low), rotate(q, [0, -0.1 * burnt, 0])), q), paint: ASH, car: { ...part, wheel: false, flip: false, ...(bare ? { piece: `${car} bare` } : {}) } }); // the tyres are flat
    WHEELS.forEach((_, i) => {
      const { r } = i > 1 ? rear : front, geo = this.black(car, i > 1), w = castWheel(this.world, p, q, i); let wq = q; if (i < 2 && steer) wq = turn(wq, w.up, steer); wq = turn(wq, rotate(wq, [1, 0, 0]), roll % (Math.PI * 2));
      list.push({ geo, m: model(add(add(w.mount, mul(w.up, -(w.t - r))), low), wq), car: { ...part, wheel: true, rear: i > 1, flip: i % 2 === 1 } });
    });
    this.dust.burn(this.world, add(p, low), q, age, !engine, dt); const fire = engine ? clamp((12 - age) / 7, 0, 1) : 0; if (fire) this.fires.push(p[0], p[1] + 1.1, p[2], glow(id, now) * fire);
  }
}

/** The light of a fire: it moves softly and never flashes. */
const glow = (id: number, now: number) => 3.2 + 0.5 * Math.sin(now / 130 + id) * Math.sin(now / 310 + id * 2) + 0.3 * Math.sin(now / 470);
/** Turns q by exactly a around an axis. */
function turn(q: Quat, axis: Vec3, a: number): Quat {
  const s = Math.sin(a / 2), [x, y, z] = mul(axis, s), w = Math.cos(a / 2), [X, Y, Z, W] = q;
  return [w * X + x * W + y * Z - z * Y, w * Y - x * Z + y * W + z * X, w * Z + x * Y - y * X + z * W, w * W - x * X - y * Y - z * Z];
}
