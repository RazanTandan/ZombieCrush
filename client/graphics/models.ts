// The drawing code of every car and every type of zombie, found by the name of its folder. So a new one needs no line here.
// Only the browser uses this file: the build puts every model.ts into the game where it reads require(). Tests load a model.ts directly.
import { CARS } from "../../cars/list";
import type { CarModel } from "../../cars/parts";
import { ZOMBIES } from "../../zombies/list";
import type { ZombieModel } from "./undead";

export const CAR_MODELS: Record<string, CarModel> = Object.fromEntries(CARS.map(({ id }) => [id, require(`../../cars/${id}/model.ts`).default]));
export const ZOMBIE_MODELS: Record<string, ZombieModel> = Object.fromEntries(ZOMBIES.map(({ id }) => [id, require(`../../zombies/${id}/model.ts`).default]));
