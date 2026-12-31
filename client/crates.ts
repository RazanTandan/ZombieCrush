// The ammo crates on the island, in modes with a gun. The server says where they are, and which ones are there.
import { fromYaw, type Vec3 } from "../shared/math";
import type { World } from "../shared/world";
import { model, type Draw, type Geo, type Renderer } from "./graphics/gl";
import { PIECES } from "./graphics/pieces";

export class Crates {
  list: [number, number, 0 | 1][] = []; private geo: Geo;
  constructor(private world: World, R: Renderer) { this.geo = R.fromMesh(PIECES.crate.plain()); }
  /** The ones that are there. */
  draw(list: Draw[], eye: Vec3) {
    this.list.forEach(([x, z, there], i) => { if (there && Math.hypot(x - eye[0], z - eye[2]) < 260) list.push({ geo: this.geo, m: model([x, this.world.ground(x, z).h - 0.04, z], fromYaw(i * 1.3)), car: { type: "", piece: "crate", loose: true, wheel: false, flip: false, dirt: 0.3, brake: 0 } }); });
  }
}
