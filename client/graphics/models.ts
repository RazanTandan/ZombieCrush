// The drawing code of every car, every type of zombie and every object, found by the name of its folder. So a new one needs no line here.
// Only the browser uses this file: the build puts every model.ts into the game where it reads require(). Tests load a model.ts directly.
import { CARS } from "../../cars/list";
import type { CarModel } from "../../cars/parts";
import { OBJECTS } from "../../objects/list";
import type { ObjectModel } from "../../objects/parts";
import { ZOMBIES } from "../../zombies/list";
import type { ZombieModel } from "./undead";

export const CAR_MODELS: Record<string, CarModel> = Object.fromEntries(CARS.map(({ id }) => [id, require(`../../cars/${id}/model.ts`).default]));
export const ZOMBIE_MODELS: Record<string, ZombieModel> = Object.fromEntries(ZOMBIES.map(({ id }) => [id, require(`../../zombies/${id}/model.ts`).default]));
export const OBJECT_MODELS: Record<string, ObjectModel> = Object.fromEntries(OBJECTS.map(({ id }) => [id, require(`../../objects/${id}/model.ts`).default]));
