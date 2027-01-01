// The main loop. For every picture, in this order: drive my car, put cars and zombies into the picture, place the camera, draw, and update what is written on the screen.
import { forwardSpeed, WHEEL_R, type Other } from "../shared/car";
import type { Vec3 } from "../shared/math";
import { carInfo } from "../cars/list";
import { COLORS } from "../shared/protocol";
import type { World } from "../shared/world";
import { modeInfo } from "../modes/list";
import { ZOMBIE_DELAY } from "../shared/zombies";
import type { Camera } from "./camera";
import type { CarHealth } from "./carhealth";
import type { Controls } from "./controls";
import type { CarDrawer } from "./drawcar";
import type { Crates } from "./crates";
import type { GunDrawer } from "./drawgun";
import type { FriendGuns } from "./friendguns";
import type { MyGun } from "./gun";
import type { GunHud } from "./gunhud";
import type { Dust } from "./graphics/dust";
import type { Draw, Renderer } from "./graphics/gl";
import { hex } from "./graphics/mesh";
import type { HealthBars } from "./healthbars";
import type { Quality } from "./graphics/tune";
import type { Menu } from "./menu";
import type { Minimap } from "./minimap";
import { SHOW_YAW, type MyCar } from "./mycar";
import type { NameTags } from "./nametags";
import type { Net } from "./net";
import { $ } from "./page";
import type { RoundUi } from "./round";
import type { Pose } from "./shots";
import type { Ears } from "./sound/ears";

/** All parts of the game. main.ts makes them. ground and props: the island and everything that stands on it. */
export interface Game {
  world: World; net: Net; menu: Menu; ui: RoundUi; controls: Controls; my: MyCar; camera: Camera; map: Minimap; tags: NameTags; bars: HealthBars;
  R: Renderer; quality: Quality; ground: Draw; props: Draw; cars: CarDrawer; dust: Dust; ears: Ears; gun: MyGun; guns: GunDrawer; friendGuns: FriendGuns; aimHud: GunHud; crates: Crates; body: CarHealth;
}

const PAINTS = COLORS.map(hex);

export function run({ world, net, menu, ui, controls, my, camera, map, tags, bars, R, quality, ground, props, cars, dust, ears, gun, guns, friendGuns, aimHud, crates, body }: Game) {
  const { crowd } = net; let last = performance.now(), hud = 0; // hud: when the numbers on the screen are due again

  function frame(now: number) {
    requestAnimationFrame(frame);
    const raw = (now - last) / 1000, dt = Math.min(0.1, raw), { playing } = menu, { phase } = net.round; last = now;
    quality.sharpness(now, raw);

    // Friends and zombies, a moment in the past, and my own car.
    const friends: (Other & { id: number; steer: number; slide: number; left: number | null })[] = [];
    if (playing) for (const [id, r] of net.remotes) { const s = r.sample(net.now()); if (s) friends.push({ id, ...s }); }
    const load = playing ? crowd.load(net.id) : 0, zombies = playing ? crowd.sample(net.now() - ZOMBIE_DELAY) : [];
    if (playing) my.drive(now, dt, controls.input(), load, my.dead ? [] : friends.filter((o) => o.left !== 0), zombies); // nobody crashes into a wreck

    // Everything into the picture.
    const { car, parked } = my, { p, q } = my.pose(), me = net.players.find((x) => x.id === net.id), color = me?.color ?? menu.color, list: Draw[] = [props]; cars.armed = playing && !!gun.weapon; cars.fires = [];
    if (playing) {
      const inp = controls.input(), v = forwardSpeed(car), stop = inp.handbrake || (inp.throttle < 0 && v > 0.5) || (inp.throttle > 0 && v < -0.5) || phase === "countdown";
      cars.draw(list, { id: net.id, type: me?.car ?? menu.car, p, q, v: car.v, steer: car.steer, roll: car.roll, slide: car.slide, paint: PAINTS[color], left: net.left }, now, dt, stop);
    } else cars.draw(list, { id: -1, type: menu.car, p: parked.p, q: parked.q, v: [0, 0, 0], steer: 0.35, roll: 0, slide: 0, paint: PAINTS[menu.color] }, now, dt);
    for (const o of friends) {
      const pl = net.players.find((x) => x.id === o.id), r = net.remotes.get(o.id)!;
      r.roll += (forwardSpeed(o) / WHEEL_R) * dt;
      if (pl) cars.draw(list, { ...o, type: pl.car, roll: r.roll, paint: PAINTS[pl.color] }, now, dt);
    }
    if (playing) { cars.ruins(list, now, dt); if (crowd.fierce) cars.ready(net.players.map((x) => ({ id: x.id, type: x.car }))); }
    const pose: Pose = (id) => (id === net.id ? { p, q } : friends.find((o) => o.id === id) ?? null);
    crowd.animate(zombies, now, dt, world, pose, crowd.fierce ? [{ id: net.id, p, q }, ...friends].filter((o) => !cars.wrecked(o.id)) : []);
    for (const f of crowd.puffs) dust.puff(f.p, f.v, f.size, 6);
    for (const k of crowd.knocks) { const c = k.car === net.id ? { q, v: car.v } : friends.find((o) => o.id === k.car); if (c) cars.knock(k.car, k.p, k.way, c, k.glass, k.big ? 2 : 1); }

    // The camera. The player hears from the same place.
    const speed = Math.hypot(...car.v), behind = () => camera.follow(p, q, speed, !gun.armed && !!controls.held("KeyC"), dt), view = playing ? gun.view(p, speed, dt, behind) : camera.around(parked.p, SHOW_YAW, now);
    // My gun turns to what the middle of the screen shows. It fires together with the message that tells the server where I am.
    if (playing) {
      const type = me?.car ?? menu.car, { weapon } = gun; gun.aim(view, p, q, type, zombies, pose, now, dt); my.report(now, gun, type, zombies, pose);
      if (weapon) { // a wreck has no gun any more
        if (!cars.wrecked(net.id)) guns.draw(list, weapon, { id: net.id, car: carInfo(type), p, q, v: car.v, way: gun.way, reload: gun.reloading(net.now() - ZOMBIE_DELAY), empty: !gun.loaded && !gun.spare }, dt);
        friendGuns.draw(list, friends.filter((o) => !cars.wrecked(o.id)).map((o) => ({ ...o, type: net.players.find((x) => x.id === o.id)?.car ?? "", aim: net.remotes.get(o.id)!.aim(net.now()) })), weapon, zombies, pose, view.eye, now, dt); guns.fly(list, dt); crates.draw(list, view.eye);
      }
    }
    if (playing) { ears.frame(view.eye, view.look, dt, phase === "play" ? zombies.filter((z) => !crowd.hidden(z.id, now)) : []); }
    const { eye, look, fov } = camera.shaken(view, now, dt, menu.wants.shake);

    // Smoke gets thinner in front of zombies up to 90 metres away, and in front of the road ahead.
    const keep: Vec3[] = []; for (const z of zombies) if (Math.hypot(z.x - eye[0], z.z - eye[2]) < 90) keep.push([z.x, world.ground(z.x, z.z).h + 0.9, z.z]);
    const near = keep.length; if (playing) { const x = look[0] - eye[0], z = look[2] - eye[2], l = 26 / Math.hypot(x, z), at: Vec3 = [eye[0] + x * l, 0, eye[2] + z * l]; at[1] = world.ground(at[0], at[2]).h + 1.2; keep.push(at); }
    dust.rich = R.detailed; dust.step(dt, eye, keep, near);
    R.flashes = playing && gun.weapon ? [...guns.lights, ...cars.fires].slice(0, 24) : []; // at most 6 lights, guns first
    const draw = () => R.render(eye, look, fov, playing ? p : parked.p, ground, list, dust.data, dust.count, now / 1000, crowd.data, crowd.count, crowd, playing && menu.wants.blur ? { v: car.v, car: p } : undefined);
    quality.draw(draw, now, raw, playing && (phase === "countdown" || phase === "play"));

    // What is written on the screen. Names move with every picture, the rest changes 15 times a second.
    if (!playing) return;
    for (const o of friends) { const pl = net.players.find((x) => x.id === o.id); if (pl) tags.draw(pl, o.p, o.left); }
    body.draw(now, dt);
    const aimed = gun.aimed(now); bars.draw(modeInfo(net.round.mode).health ? zombies.filter((z) => (z.kind.tough || z.id === aimed) && !crowd.hidden(z.id, now)) : [], eye);
    aimHud.draw(now, net.now() - ZOMBIE_DELAY, fov);
    if (now <= hud) return; hud = now + 66;
    tags.leaders = ui.leaders(); ui.tick(net.now());
    $("grab").hidden = !load;
    if (load) $("grab").textContent = my.escapeAt ? `Back to the road in ${Math.ceil((my.escapeAt - now) / 1000)}…` : load > 2 ? "Swarmed! Swerve hard to shake them off" : "Grabbed! Drive fast or swerve";
    $("kmh").textContent = String(Math.round(Math.abs(forwardSpeed(car)) * 3.6));
    $("ping").textContent = net.ping ? `${net.ping} ms` : "";
    map.draw({ id: net.id, p: car.p, q: car.q, color }, friends.map((o) => ({ id: o.id, p: o.p, color: net.players.find((x) => x.id === o.id)?.color ?? 0 })), tags.leaders, crates.list);
  }
  requestAnimationFrame(frame);
}
