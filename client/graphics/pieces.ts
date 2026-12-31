// Everything that is drawn like a part of a car but is none: guns, ammo crates, the light of a bullet, and cars without the gun that is only decoration.
import { CARS } from "../../cars/list";
import { LAMP, use } from "../../cars/parts";
import { WEAPONS } from "../../weapons/list";
import { CRATE } from "../../weapons/parts";
import { Mesh } from "./mesh";
import { CAR_MODELS, WEAPON_MODELS } from "./models";
import type { Shape } from "./shape";

/** plain: for Low and for shadows far away. fine: for Medium and High. */
export interface Piece { plain(): Mesh; fine(m: Shape): void }
export const PIECES: Record<string, Piece> = {
  crate: CRATE,
  /** One metre of light, along z. */
  tracer: { plain() { const m = new Mesh(); m.box(0, 0, 0, 0.022, 0.022, 0.5, [2.6, 2.1, 1.1]); return m; }, fine(m) { use(m, LAMP); m.box(0, 0, 0, 0.018, 0.018, 0.5, 0.004); } },
  ...Object.fromEntries(WEAPONS.flatMap(({ id }) => { const w = WEAPON_MODELS[id]; return [[`${id} mount`, { plain: w.plainMount, fine: w.mount }], [`${id} gun`, { plain: w.plainGun, fine: w.gun }], [`${id} box`, { plain: w.plainBox, fine: w.box }], ...(w.belt ? [[`${id} belt`, w.belt]] : [])]; })),
  ...Object.fromEntries(CARS.flatMap(({ id }) => { const { bare } = CAR_MODELS[id]; return bare ? [[`${id} bare`, { plain: bare.plainBody, fine: bare.body }]] : []; })),
};
