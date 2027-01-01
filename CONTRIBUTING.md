# Add something to Zombie Crush

You want to add a car, a type of zombie, a weapon, or something that stands on the island? You don't have to understand the whole game. What you add gets a folder of its own, so we can all work at the same time without breaking each other's work.

1. [Run the game](#1-run-the-game)
2. [What each folder does](#2-what-each-folder-does)
3. [Add a car](#3-add-a-car)
4. [Add a zombie type](#4-add-a-zombie-type)
5. [Add an object to the island](#5-add-an-object-to-the-island)
6. [Sounds](#6-sounds)
7. [Add a weapon](#7-add-a-weapon)
8. [Send your change](#8-send-your-change)
9. [Rules](#9-rules)

"The owner" in this guide is the person who runs this project on GitHub. If you use Claude Code or another AI helper, let it read `CLAUDE.md` first: the owner's decisions are in there.

## 1. Run the game

You need [Node.js](https://nodejs.org) 22 or newer, [Git](https://git-scm.com) and a GitHub account. A good editor, such as [VS Code](https://code.visualstudio.com), underlines mistakes while you type.

    git clone https://github.com/RazanTandan/ZombieCrush.git
    cd ZombieCrush
    npm install
    npm run play

Open the link it prints, normally http://localhost:5757.

To see a change: press Ctrl+C in the terminal, run `npm run play` again, and reload the page.

Two commands check your work:

- `npm test` checks that every car, zombie, object and weapon is complete. Then it tests the game and plays a short round. It takes about a minute. `test/normal.test.ts` plays Normal mode and compares it with a recording: if it fails, your change does more than you wanted.
- `npm run check` finds typing mistakes, such as a wrong name.

## 2. What each folder does

| Folder | What is in it |
|---|---|
| `cars/` | One folder for each car. `list.ts` is the list of all cars. `parts.ts` has the drawing tools they share. |
| `zombies/` | One folder for each type of zombie, and their `list.ts`. |
| `objects/` | One folder for each thing that stands on the island: trees, rocks, houses and wrecks. Also a `list.ts` and a `parts.ts`. |
| `weapons/` | One folder for each gun, also with a `list.ts` and a `parts.ts`. |
| `modes/` | One file for each mode of the game with its rules, and their `list.ts`. Ask the owner before you change one: Normal has to stay as it is. |
| `client/` | What runs in the browser: menu, controls, camera, minimap, name tags, your own car. `main.ts` only connects them. |
| `client/graphics/` | Everything that draws: ground, sky, sea, light, cars, zombies, dust. |
| `client/sound/` | Everything you hear. |
| `server/` | What runs on the server: the web page, rooms, rounds, what zombies do (`horde.ts`) and when they attack together (`attacks.ts`), guns and ammo crates (`guns.ts`, `crates.ts`), the health of the cars (`damage.ts`), and checks that nobody cheats. |
| `shared/` | What the browser and the server both need: the island, how cars drive, how guns fire (`gun.ts`), what bullets hit (`bullets.ts`), and the messages between them. |
| `test/`, `scripts/` | The tests, and the program that builds the game. |

Every car, zombie type, object and weapon has two files:

- `info.ts` has the facts, such as the name or the speed. The server reads it too, so **no drawing code goes in here**.
- `model.ts` is how it looks. Only the browser uses it.

## 3. Add a car

This example adds a van. Use your own id, name and shapes.

**Step 1.** Make a folder in `cars/`. Its name is the id of your car: `cars/van`. Use only small letters and digits: Windows forgives a wrong capital letter, but the server online does not.

**Step 2.** Make the file `cars/van/info.ts`:

```ts
import type { CarInfo } from "../list";

export default {
  id: "van",
  name: "Old Van",
  color: "Green",
  roof: [0, 1.2, -0.3],
  engine: { sound: "buggy", gears: [8.5, 15, 23.5, 36], idle: 28, max: 178, shift: 0.22, quick: 9, pipes: [[-0.45, -0.31, -2.3]], smoke: [0, 0.42, 1.5] },
} satisfies CarInfo;
```

- `id` is the name of the folder. Never change it later, because browsers remember it.
- `name` is what players see in the menu.
- `color` is Red, Blue, Yellow, Green, Purple, White or Black, until the player picks another one.
- `roof` is the place where the gun stands in Battlefield mode: the middle of the roof. The three numbers are to the left, up and to the front, in metres from the middle of the car.
- `engine` only decides how the car sounds and smokes. `sound` is one of our four engines: `"buggy"` (an old petrol engine), `"hilux"` (a pickup diesel), `"truck"` (a heavy diesel) or `"v8"` (a big, uneven petrol engine). Copy the whole line from the car that has it, because the other numbers belong to it. For an electric car write `engine: null`: it whines, and it never smokes.

There is no speed in this file. All cars drive and hit exactly the same, so nobody has an advantage.

**Step 3.** Make the file `cars/van/model.ts`. This is a whole car, made of boxes:

```ts
// Old Van: boxes on wheels.
import { hex, Mesh } from "../../client/graphics/mesh";
import type { Shape } from "../../client/graphics/shape";
import { BLACK, exhaust, GLASS, LAMP, PAINT, SIDES, STEEL, TAIL, tyre, use, type CarModel } from "../parts";

// ---------- the simple model: for Low ----------
function plainBody() {
  const m = new Mesh(), WHITE = hex("#ffffff"), DARK = hex("#3a3634"), WINDOW = hex("#2b3a40"), LIGHT = hex("#fff0b8"), RED = hex("#c92a1c");
  m.box(0, -0.15, 0, 0.7, 0.2, 2, DARK);                                // frame between the wheels
  m.box(0, 0.65, -0.5, 0.92, 0.55, 1.5, WHITE, 1);                      // the big box. The 1 gives it the player's colour
  m.box(0, 0.35, 1.5, 0.92, 0.25, 0.55, WHITE, 1, [0.85, 0.5, -0.05]);  // bonnet
  m.box(0, 0.85, 1.1, 0.86, 0.25, 0.4, WINDOW, 0, [0.8, 0.2, -0.2]);    // windscreen
  for (const s of SIDES) {                                              // once for the right side, once for the left
    m.box(s * 0.6, 0.35, 2.05, 0.14, 0.1, 0.03, LIGHT);                 // headlight
    m.box(s * 0.75, 0.3, -2.02, 0.08, 0.14, 0.03, RED);                 // brake light
  }
  m.bar([-0.45, -0.33, -1.6], [-0.45, -0.31, -2.26], 0.05, DARK);       // exhaust, under the rear bumper
  return m;
}
function plainWheel() {
  const m = new Mesh(); m.tubeX(-0.17, 0.17, 0, 0, 0.45, 12, hex("#262322"), hex("#a39a8c")); return m;
}

// ---------- the detailed model: for Medium and High ----------
function body(m: Shape) {
  use(m, BLACK); m.box(0, -0.15, 0, 0.7, 0.2, 2, 0.03);
  use(m, PAINT); m.box(0, 0.65, -0.5, 0.92, 0.55, 1.5, 0.08); m.box(0, 0.35, 1.5, 0.92, 0.25, 0.55, 0.06, [0.85, 0.5, -0.05]);
  use(m, GLASS); m.box(0, 0.85, 1.1, 0.86, 0.25, 0.4, 0.04, [0.8, 0.2, -0.2]);
  for (const s of SIDES) {
    use(m, LAMP); m.box(s * 0.6, 0.35, 2.05, 0.14, 0.1, 0.03, 0.02);
    use(m, TAIL); m.box(s * 0.75, 0.3, -2.02, 0.08, 0.14, 0.03, 0.02);
  }
  exhaust(m, -0.45, -0.33, -1.42);
}
function wheel(m: Shape) {
  tyre(m, 0.45, 0.17, 0.25, 15, 0.03);
  use(m, STEEL); m.lathe([[-0.14, 0.255], [0.15, 0.26], [0.1, 0.2], [0.12, 0]], 24);
}

export default { wheelRadius: 0.45, plainBody, plainWheel, body, wheel } satisfies CarModel;
```

**Step 4.** Add one line at the end of the list in `cars/list.ts`:

```ts
import van from "./van/info"; CARS.push(van);
```

**Step 5.** Run `npm test`. If something is missing, it tells you what and where. Then run `npm run play` and choose your car in the menu.

**Step 6.** Make it your own. Change one number in `model.ts`, look at the car, change the next one.

- All numbers are metres, measured from the middle of the car. The first (x) goes to the left, the second (y) up, the third (z) forward. A minus means right, down or back. The ground is at about y = -0.9.
- `m.box(x, y, z, a, b, c, ...)` is a box. x, y and z are its middle. a, b and c are **half** its width, height and length.
- In the simple model, the colour comes next, and then `1` if the box takes the player's colour.
- In the detailed model, `use(m, ...)` chooses the material first. The number after the size says how round the edges are.
- `[0.85, 0.5, -0.05]` at the end makes the top smaller than the bottom: half its width, half its length, and how far it moves forward.
- Materials: `PAINT` (the player's colour), `STEEL`, `RUSTY`, `CHROME`, `PLASTIC`, `RUBBER`, `GLASS`, `FLAT` (cloth and dull paint), `BLACK`, `LAMP` (headlight) and `TAIL` (brake light).
- `cars/parts.ts` has more tools: tubes, round lamps, mudguards, letters, and a smooth body with wheel openings. The other cars show how to use them.
- Do you want different wheels at the back? Add `rear` with its own `wheelRadius`, `plainWheel` and `wheel`, as in `cars/ghost/model.ts`. It only changes the picture, not how the car drives.

Before you send it:

- The simple and the detailed model have the same size and shape. Look at your car on Low, Medium and High.
- Look at it from all sides. To do that, join your room in a second window and drive around it.
- Every car is solid in the same size: 1.9 m wide and 4.1 m long. Stay close to that, or your car will reach into walls.
- Stay below about y = 1.3, or you can't see the zombies in front of you.
- Play a round of Battlefield too. The gun stands on the roof, not above it, and turns all the way round without going through anything.
- Your car gets scratches, dents, cracked windows and a broken headlight by itself when zombies damage it in Battlefield, and it turns black when it is destroyed. Use `GLASS` for the windows and `LAMP` for the headlights, then it works. A bumper, a plough or a step below the doors comes loose, if your car has one. To see it all, stop in the middle of a crowd.
- The player's colour is easy to see.
- Exhaust pipes are under the rear bumper, never on top.

## 4. Add a zombie type

All zombies have the same body and the same movements. A new type gets its own size, colours, strength and voice. This example adds a brute: big, slow and worth 3 kills.

**Ask the owner first.** A new zombie changes how hard the game is.

**Step 1.** Make the folder `zombies/brute`. Again, only small letters and digits.

**Step 2.** Make the file `zombies/brute/info.ts`:

```ts
import type { ZombieInfo } from "../list";

export default {
  id: "brute",
  name: "Brute",
  share: 0.08,
  r: 0.6, scale: 1.35, speed: 3.6,
  crush: 14, knock: 5, health: 180, hurts: 15, worth: 3, weight: 2, grip: 1.4,
  voice: { call: ["groan", 0, 0.8], death: ["walker", 0, 0.8] },
} satisfies ZombieInfo;
```

- `share` says how many there are: 0.08 is 8 of 100 zombies. All shares together have to stay below 1. Walkers are all the rest.
- `r` is half its width in metres, `scale` its size (1 is a grown-up), and `speed` how fast it chases a car.
- `crush` is the speed a car needs to crush it. `knock` is the speed that only knocks it over.
- `health` is only for Battlefield mode, where one hit is not enough. A walker has 100. Battlefield doubles it, and a car does 100 damage at 36 km/h and 200 at 70 km/h. A bullet does 25, and 50 in the head.
- `hurts` is also only for Battlefield: how much health it takes from a car each second. A car has 1000, a walker takes 10. All zombies together never take more than 40 a second.
- `worth` is how many kills it counts as. `weight` is how much it drags on a car, and `grip` how hard it is to shake off.
- Speeds are in metres per second. Multiply by 3.6 to get km/h: 10 is 36 km/h, 14 is 50 km/h.
- `voice` uses voices we already have: `call` while it lives (`groan`, `screech` or `roar`), and `death` when it is crushed (`walker`, `runner` or `giant`). The first number makes a sound louder or quieter (0 changes nothing). The second makes it higher or lower (1 changes nothing, 0.8 is deeper).

`zombies/list.ts` explains every line and has a few more, such as `dodges` (it jumps out of the way) `rare` (it comes alone, like the giant), `tough` (cars hardly hurt it) and `punch` (instead of `hurts`: it lifts its arm and hits hard, like the giant).

**Step 3.** Make the file `zombies/brute/model.ts`:

```ts
import type { ZombieModel } from "../../client/graphics/undead";

export default {
  shirts: [[0.85, 0.66, 0.16]], plainShirts: [[0.8, 0.6, 0.12]], // yellow
  tall: [1, 0.1], broad: [1.1, 0.15],
  grow: { chest: [1.2, 1.05, 1.2], arms: [1.25, 1, 1.25] },
} satisfies ZombieModel;
```

- Colours are red, green and blue, from 0 to 1. `shirts` is for Medium and High, `plainShirts` for Low. If you give more than one colour, each zombie gets one of them.
- Don't use red (that means runner), purple (giant), green (looks like skin) or brown (you can't see it on this island).
- `tall` and `broad`: the least, and how much more at most. So no two look the same.
- `grow` makes parts of the body bigger: width, height, depth. You can leave it out.

**Step 4.** Add one line at the **end** of the list in `zombies/list.ts`:

```ts
import brute from "./brute/info"; ZOMBIES.push(brute);
```

**Step 5.** Run `npm test`. Then play a round. To meet your zombie sooner, start the game with 4 times as many zombies:

- Windows (PowerShell): `$env:ZC_ZOMBIES=4; npm run play`
- Mac or Linux: `ZC_ZOMBIES=4 npm run play`

Close that terminal window afterwards, so that the next game is normal again.

What zombies do (hide, chase, grab, dodge) is in `server/horde.ts`. All types share that code, so ask before you change it.

## 5. Add an object to the island

This example adds rusty barrels.

**Step 1.** Make the folder `objects/barrel` with two files. `objects/barrel/info.ts`:

```ts
import type { ObjectInfo } from "../list";

export default {
  id: "barrel",
  made: "metal",
  solid: (s) => ({ r: 0.35 * s, top: s }),
} satisfies ObjectInfo;
```

`made` is what a bullet throws up there: splinters from `"wood"`, chips from `"stone"` and sparks from `"metal"`. `solid` is what cars bump into: here a round thing of 0.35 m from the middle to the edge, 1 m high. A long thing gets `box: [half its width, half its length]` instead of `r`. `s` is the size: 1 is normal, 2 is twice as big.

`objects/barrel/model.ts`:

```ts
import { hex, type Mesh } from "../../client/graphics/mesh";
import type { Shape } from "../../client/graphics/shape";
import { RUSTED, V, type ObjectModel } from "../parts";

export default {
  plain(m: Mesh) { m.cone(0, -0.4, 0, 0.32, 1, 0.32, 9, hex("#7a4a2c")); },
  detailed(m: Shape) { m.mat = RUSTED; m.tint = V(1, 0.9, 0.85); m.tube([V(0, -0.4, 0), V(0, 1, 0)], [0.32, 0.32], 16, () => 0, true); },
  dark: (s, round) => round(0.3 * s, 0.9 * s, 0.5), // the shade on the ground around it
} satisfies ObjectModel;
```

Here y = 0 is the ground. Let your object reach about 0.4 m into it, because the ground is not flat.

**Step 2.** Add one line at the end of the list in `objects/list.ts`:

```ts
import barrel from "./barrel/info"; OBJECTS.push(barrel);
```

**Step 3.** Say where it stands. Open `shared/world.ts` and find `scatter()`. Put this at its **very end**, after the last loop:

```ts
    for (let t = 0, n = 0, q = rng(77); t < 500 && n < 20; t++) { // 20 barrels
      const x = (q() * 2 - 1) * ISLAND_R, z = (q() * 2 - 1) * ISLAND_R;
      if (this.ground(x, z).h < 1.5 || this.roadDist(x, z) < 8 || !free(x, z, 5)) continue; // not in the sea, on a road, or next to something else
      put("barrel", x, z, q() * TAU, 1); n++;
    }
```

Take another number than 77 for your own object: it decides where the things stand. Everything has to go at the end, because a change further up moves all trees and houses of the island.

**Step 4.** Run `npm test`, then drive around and look for it.

## 6. Sounds

There are only three: the engine of the car, the voices of the zombies, and the gun in Battlefield. Please don't add effects such as crashes, beeps, skids, wind or birds: the owner took them out.

For a new car, zombie or weapon you choose an engine, a voice or a gun we already have, in `info.ts`. Listen to all of them at http://localhost:5757/?sounds.

If you want a new one, send the owner a link to a recording. It must be free to use in a game (CC0 is best), and never from YouTube or another game. The owner cuts it with `scripts/sounds.mjs` and writes the author, link and licence into `CREDITS.md`. You can't run that script for the sounds we have, because the big original recordings are not on GitHub.

## 7. Add a weapon

In Battlefield mode every car has the same gun on its roof. This example adds a rifle: it fires slowly, but it hits hard and far.

**Ask the owner first.** Everyone gets the new gun, so it changes how hard the game is.

**Step 1.** Make the folder `weapons/rifle`. Only small letters and digits.

**Step 2.** Make the file `weapons/rifle/info.ts`. It has all the numbers:

```ts
import type { WeaponInfo } from "../list";

export default {
  id: "rifle",
  name: "Rifle",
  rate: 2, damage: 110,
  range: 140, near: 100, far: 0.6,
  magazine: 12, spare: 60, reload: 3,
  spread: [0.05, 0.8], burst: { calm: 2, wild: 6, rest: 1 },
  shake: { bump: 0.25, drift: 0.7, most: 1.2 },
  tilt: [-38, 60], height: 0.42, barrel: 1.3,
  sound: "heavy",
} satisfies WeaponInfo;
```

- `rate` is shots a second, 20 at most. `damage` is what one bullet takes away. In Battlefield a runner has 140 health, a walker 200 and a giant 3000. A hit in the head counts double, but not on the giant.
- A bullet flies `range` metres. Up to `near` it does all its damage, then less and less, and at the end only `far` of it (0.6 is a bit more than half). Stay below 150 metres: further away players don't see any zombies.
- `magazine` is how many bullets are in the gun, `spare` how many more there are, and `reload` how many seconds it takes to change the magazine.
- `spread` is how far a bullet can miss, in degrees: in a short burst, and in a very long one. In `burst`, `calm` shots stay accurate, after `wild` shots it is at its worst, and `rest` seconds later it is calm again.
- `shake` is how much bumps and drifting disturb the aim.
- `tilt` is how far the gun looks down and up, in degrees. `height` is how high it stands above the roof, and `barrel` how long it is to the front, in metres.
- `sound` says which recordings it uses. For now there is only `"heavy"`.

**Step 3.** Make the file `weapons/rifle/model.ts`:

```ts
// Rifle: a long barrel on a post.
import { hex, Mesh } from "../../client/graphics/mesh";
import type { Shape } from "../../client/graphics/shape";
import { BLACK, STEEL, tube, use, V } from "../../cars/parts";
import type { WeaponModel } from "../parts";

const DARK = hex("#2b2c2f"), METAL = hex("#6d6e70");

export default {
  // ---------- what stands on the roof: it only turns to the left and right ----------
  plainMount() { const m = new Mesh(); m.box(0, -0.4, 0, 0.2, 0.03, 0.2, DARK); m.box(0, -0.2, 0, 0.05, 0.2, 0.05, METAL); return m; },
  mount(m: Shape) { use(m, BLACK); m.box(0, -0.4, 0, 0.2, 0.03, 0.2, 0.01); use(m, STEEL); m.box(0, -0.2, 0, 0.05, 0.2, 0.05, 0.01); },
  // ---------- the gun: it also looks up and down ----------
  plainGun() { const m = new Mesh(); m.box(0, 0.05, -0.1, 0.06, 0.08, 0.35, DARK); m.bar([0, 0.06, 0.2], [0, 0.06, 0.8], 0.025, METAL); m.bar([0, 0.06, 0.8], [0, 0.06, 1.3], 0.025, METAL, 1); return m; },
  gun(m: Shape) { use(m, BLACK); m.box(0, 0.05, -0.1, 0.06, 0.08, 0.35, 0.015); use(m, STEEL); tube(m, [V(0, 0.06, 0.2), V(0, 0.06, 1.3)], 0.025); },
  // ---------- the box with the bullets, in its place under the gun ----------
  plainBox() { const m = new Mesh(); m.box(0, -0.1, 0.12, 0.04, 0.09, 0.07, DARK); return m; },
  box(m: Shape) { use(m, STEEL); m.box(0, -0.1, 0.12, 0.04, 0.09, 0.07, 0.01); },
  // ---------- where empty shells fly out: to the right ----------
  shells: [-0.07, 0.07, 0],
} satisfies WeaponModel;
```

- The middle (0, 0, 0) is the joint, where the gun turns up and down. Forward is z, up is y. The roof is `height` below it, and the barrel has to end `barrel` in front of it: that is where the flash comes out.
- `plainMount` and `plainGun` are for Low, `mount` and `gun` for Medium and High. The boxes and materials are the same as for cars.
- The last number in `m.bar(..., 1)` is paint 1: that part gets red-hot on Low after a long burst. On Medium and High the end of the barrel does it by itself.
- `plainBox` and `box` are the magazine. When you reload it drops off, and a new one comes up through the roof. That works by itself for every weapon.
- Without `shells` no empty shells fly out. A gun with a moving belt of bullets also needs `belt`: look at `weapons/machinegun/model.ts`.

**Step 4.** Add one line at the end of the list in `weapons/list.ts`:

```ts
import rifle from "./rifle/info"; WEAPONS.push(rifle);
```

**Step 5.** Try it. The gun of a mode is one line in its file. In `modes/battlefield.ts`, change `weapon: "machinegun"` to `weapon: "rifle"`. Then run `npm test` and `npm run play`, and play a round of Battlefield.

Some tests are about the machine gun in Battlefield, so they may fail while you try your own. Change the line back before you send your weapon: the owner decides which gun is on the cars.

Firing, reloading, hits, spread, flashes and tracers work for every weapon. That is in `shared/gun.ts` and `server/guns.ts`: ask before you change it. The sounds do too: all weapons use the same recordings for now. For other ones see part 6.

## 8. Send your change

**Only once:** ask the owner to invite you on GitHub (Settings > Collaborators). You can also hide your email address, because everyone can see the one in your commits. On GitHub, go to Settings > Emails and switch on "Keep my email addresses private". It shows you an address that ends in `users.noreply.github.com`. Use that one:

    git config user.email "the address GitHub shows you"

**Before you start,** get the newest version and make a branch of your own:

    git switch main
    git pull
    npm install
    git switch -c my-van

**When you are done,** check it and send it:

    npm test
    npm run check
    git add -A
    git commit -m "Add a car: Old Van"
    git push -u origin my-van

Then open the project on GitHub and click "Compare & pull request". Write what you added, and add a picture of it on Low and on High. The owner looks at it and puts it into the game.

**If GitHub says that your branch has conflicts,** someone else has added a line in the same place. That is normal and easy to fix:

    git fetch
    git merge origin/main

Open the file that Git names. It looks like this:

```
<<<<<<< HEAD
import van from "./van/info"; CARS.push(van);
=======
import tank from "./tank/info"; CARS.push(tank);
>>>>>>> origin/main
```

Keep both cars. Delete only the three lines with `<<<<<<<`, `=======` and `>>>>>>>`. Then run `npm test`, and send it:

    git add -A
    git commit -m "Keep both cars"
    git push

## 9. Rules

- **Stay in your own folder,** plus one line in the list. Files that everybody shares (`parts.ts`, `client/`, `server/`, `shared/`) change the game for all of us, so ask first.
- **One thing for each pull request.** A small one is quick to check.
- **`npm test` and `npm run check` have to pass.** Never delete or weaken a test to make it pass.
- **Nobody gets an advantage.** Don't change how cars drive, what zombies are worth, or how far you can see, unless the owner agrees.
- **No downloads for the picture.** All models and textures are made in code. Only sounds may come from recordings (see part 6). Don't add packages without asking.
- **No blood and gore.** Dust and dark spots are enough.
- **Never change an id** or the name of a folder once it is in the game.
- **No passwords, keys or private things** in the code. Everyone on the internet can read it.
- **Only the owner merges into `main`,** and not while people play: the game online restarts then, and every round that is running ends.
