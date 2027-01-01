# Zombie Crush

A multiplayer car game for 2 to 6 friends, played in the browser.
Get the most zombies before the timer ends. The player who made the room picks the mode and 5 or 10 minutes, and starts the round.

- **Normal:** no weapons. Hunt the zombies and crush them with your car.
- **Battlefield:** a gun on every car, and three times as many zombies that attack from all sides.

## Play on this computer
You need [Node.js](https://nodejs.org) 22 or newer. In this folder, run:

    npm install
    npm run play

Open the link it prints, normally http://localhost:5757. To test multiplayer alone, use "Copy invite link" and open it in a second window.
Keep both windows visible: browsers pause a game that is hidden.

## Controls
W A S D or arrows: drive. Space: handbrake. C: look back. R: back to the road. M: sound on or off.
In Battlefield also: the mouse aims, left button fires, right button zooms, R reloads, and T brings you back to the road. Click once into the game to aim, press Esc to get the mouse back.
To drift: go faster than about 35 km/h, steer and tap Space, then keep W pressed. Steer the other way to swing into the opposite drift. Let go of W and the steering to end it.

## Sound
It starts when you create or join a room. Sliders set how loud the cars, the zombies and the guns are: in the menu behind the gear at the top right, and during the game behind the "Sound" button at the top left. Headphones are best: you hear which side a zombie is on. The recordings are free to use; `CREDITS.md` says who made them.

## Cars
Pick Old Buggy, Sanku ko Gadi, Dusti, Toyota Hilux or Ghost in the menu. They look different but drive the same. Everyone in a room gets their own colour.

The Toyota Hilux is based on the 3D model ["TOYOTA HILUX 2026"](https://sketchfab.com/3d-models/toyota-hilux-2026-61916ef235504a2c8945ed1c2bf8c12b) by GARAGISTA on Sketchfab, licence [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Changes: rebuilt by hand in code, much simpler, and shorter.

## Graphics
The game picks the best level for your computer by itself. You can choose Low, Medium or High in the menu instead, behind the gear at the top right. If the game stutters, pick Low. Laptops with two graphics chips: in Windows Settings > System > Display > Graphics, set your browser to High performance.

## Rules of Normal
- Hit a zombie at 36 km/h or more to crush it. Slower hits only knock it over.
- Zombies hide in woods, in the village and behind hills. Slow or stopped cars get grabbed: drive fast or swerve to shake them off.
- Red shirts are runners: fast, and they dodge. A giant is worth 20 kills but needs 60 km/h.
- In the final minute there are more zombies, and they are faster.

## Rules of Battlefield
- Zombies have health. A walker needs 8 bullets, or 4 in the head. A runner needs 6 or 3. A giant needs more than a whole magazine and is worth 20 kills.
- Your car hurts them too: at 36 km/h a walker needs two hits, at 70 km/h one.
- The kill goes to the player who did the most damage. Everybody else who helped gets an assist.
- You have 100 bullets in the gun and 400 more. Five ammo crates stand in dangerous places, the yellow boxes on the map. A crate you take is back after 45 seconds.
- You can't shoot zombies that hang on your own car. Swerve, drive fast, or let a friend shoot them.
- Friends can't be hurt by bullets. Hills, houses, trees and rocks stop them.
- Your car has health: the bar below the bullets. Zombies that hang on it or stand next to it take it away, and a stopped car in a crowd lasts about 25 seconds. A giant lifts its arm before it punches: drive away in time.
- A damaged car gets weaker: a little less engine below 60%, and below 30% clearly less and it pulls to the side that was hit most. You can still drift and get away with it.
- You see the damage on every car: scratches, dents, cracked windows, a broken headlight, a loose bumper. It smokes below 60%, smokes black below 30%, and burns below 12%. The electric Sanku ko Gadi throws blue sparks instead.
- After 10 seconds without damage the car repairs itself, but only up to half. An ammo crate also gives back 300 of its 1000 health.
- When your car is destroyed, you get a new one on a road after 5 seconds. You lose only time, never kills. For 4 seconds nothing can hurt the new one.
- Quiet moments and big attacks take turns. The final minute is one big attack.

## Option 1: put it online with Render
1. Put this folder in a GitHub repository.
2. On render.com choose New > Blueprint and pick the repository. `render.yaml` already sets the free plan and Singapore.
3. Send your friends the link Render gives you. After 15 quiet minutes the first visit takes about a minute.

## Option 2: host it from your own PC
1. Install `cloudflared` from Cloudflare and run `npm run play`.
2. In a second terminal run `cloudflared tunnel --url http://localhost:5757` (use the port the game printed)
3. Send your friends the trycloudflare.com link it prints. It changes every time you start it.

## Add something yourself
[CONTRIBUTING.md](CONTRIBUTING.md) shows step by step how to add a car, a type of zombie, a weapon or something that stands on the island, and how to send it.

## Where things are
- `cars/`, `zombies/`, `objects/` and `weapons/`: one folder for each car, each type of zombie, each thing on the island and each weapon
- `modes/`: one file for each mode with its rules
- `zombies/giant/info.ts` and the others: how fast each type is and how many kills it counts as. `server/horde.ts`: what zombies do
- `shared/world.ts` the island, `shared/car.ts` how the car drives (tuning numbers at the top)
- `client/` graphics, sounds, controls and screens, `server/` rooms, rounds and position checks
- `npm test` runs the tests, `npm run check` checks the types
- http://localhost:5757/?sounds lets you try every engine, every zombie voice and the gun (only on the computer that runs the game)
