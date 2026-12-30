# Zombie Crush: project guide for Claude

A multiplayer browser game for the owner and 4 to 5 classmates. They play on laptops, from different homes in the same city.
This file carries over the decisions from the planning chat on claude.ai (30 December 2026).

## How to work with the owner
- Show a plan and get approval before building a stage or any other big change.
- Finish and test one stage before starting the next.

## The game (agreed)
- A big deserted island with bumpy roads and small hills. Everyone drives a beat-up car.
- Crush the most zombies before the timer ends. The host picks 5 or 10 minutes. Then a winner screen and a rematch button.
- Up to 6 players, joining with a link or a 4-letter room code.
- **Zombies** appear away from players and off the main roads (behind hills, in forests, in the village), never in easy places. It should feel like a hunt. They attack: they grab a car that is slow or stopped, and driving fast or swerving shakes them off.
- **Attacking friends:** ramming, a mounted gun on every car, and weapon pickups.
- **Wrecked by a friend:** you respawn and lose only time, never kills.

## Approved and built in stage 2
- Slow hits knock a zombie over; fast hits (36 km/h) crush it.
- The leader gets a crown that everyone can see on the map, the player list and the name tag.
- Runner zombies (red shirt) that dodge. A rare giant worth 5 kills that needs 60 km/h, or 36 km/h once it is down.
- Final minute: more zombies, and faster ones.

## Cars (asked for by the owner)
- Three to choose from in the menu: Old Buggy, **Sanku ko Gadi** (modelled on a Maxus eTerron 9) and **Dusti** (armoured wasteland car). The names are the owner's: keep the spelling.
- They drive and hit exactly the same. The gun on Dusti's roof is only decoration until stage 3.
- To add one: a line in `CARS` (`shared/protocol.ts`) and a model at the same place in `MODELS` (`client/cars.ts`).

## Graphics (being made more realistic, one step at a time)
Rules from the owner for every step:
- Change only how the game looks. Driving, zombies, scoring, networking, controls and the camera stay the same. Don't edit `server/` or `shared/`.
- Keep our own WebGL2 renderer. Make all textures in code, with no downloads.
- Zombies and cars must stay easy to see.
- Before and after each step: pictures from the same 4 places (road, forest, village, beach), look at them, fix what looks wrong, and measure the frame time. Run `npm test` and `npm run check`.
- Commit only after the owner approves the step.

The menu has Low, Medium and High (`LEVELS` in `client/gl.ts`, saved per browser, Medium at first). **Low must keep the stage 2 look.** So far Medium and High only change shadows, and High also allows a sharper picture on high-resolution screens.
`npx tsx test/shots.ts <folder> <label> low,medium,high fast|slow` takes the pictures and times, after `npm run build`. "slow" is the laptop's built-in graphics chip.

## Proposed details (suggested to the owner, not individually confirmed: check before building)
- Guns only slow zombies down. Only crushing them with the car scores a kill.
- Respawn after 5 seconds, away from other players, with a short shield.
- Side hits do more ramming damage than head-on hits. The gun is weak and overheats.
- Pickups: rockets, mines and oil slicks, in risky spots.
- Extra idea: growl or rough radar hints (sounds belong to stage 4).

## Stages
1. **Built:** island, one drivable car, rooms, multiplayer, minimap. It opens and runs on the owner's PC, but the owner has not said how the driving feels.
2. **Built:** zombies, kill counting, round timer, winner screen, rematch. The owner has not played it yet.
3. **Next, after testing with friends on Render:** car combat: damage, wrecks and respawning, mounted gun, pickups.
4. Sound and polish.

Put it on Render and test with friends after stage 2, before weapons.

## Commands
- `npm run play` builds and starts the game. Open the link it prints (normally http://localhost:5757).
- `npm test` builds, then runs the physics, zombie, server and full-round tests (about 40 seconds: simulated players play a 25-second round). `npm run check` checks types.

## How the code works
- `shared/world.ts`: the island, made from a fixed seed, so server and players all get the same map. Ground height for physics and drawing comes from the same grid. Changing it moves roads, props and spawn points for everyone.
- `shared/car.ts`: car physics at a fixed 120 steps a second. Tuning numbers are at the top.
- `shared/protocol.ts`: every message between browser and server.
- `shared/zombies.ts`: zombie numbers (speeds, sizes, scores) and the hit rules that server and browser share.
- `server/index.ts`: serves the page, runs rooms and rounds, checks positions, sends all cars 20 times a second and nearby zombies 10 times.
- `server/horde.ts`: zombie behaviour: hiding places, chasing, grabbing, dodging, hits.
- `client/main.ts`: menu, controls, camera, HUD and main loop. `client/net.ts`: connection and smoothing. `client/gl.ts`: WebGL2 renderer. `client/mesh.ts`: all models except the newer cars, built in code. `client/cars.ts`: the choice of cars. `client/crowd.ts`: zombies on screen. `client/round.ts`: start panel, timer, scores, winner screen.
- `test/bot.ts`: a simulated player that drives and hunts. `ZC_ROUND_SECONDS=25` makes rounds short and `ZC_ZOMBIES=3` makes them crowded, for tests only.

## Decisions to know about
- **Each browser simulates its own car** and the server checks that it is plausible. This keeps steering instant and the free server light. Zombies and scores are decided by the server, so nobody can fake kills. Damage should be too.
- **Other cars are shown 110 ms in the past** so they move smoothly.
- **Hits are judged as the player saw them.** Zombies are shown 180 ms in the past; each position message says which moment was on screen (`seen`), and the server checks the hit against that moment, up to 700 ms back. The browser shows the crush at once and the server confirms the kill. Use the same idea for the gun.
- **Players only hear about zombies within 150 m.** Saves data and stops cheating with a zombie map.
- **Dropping out keeps your kills** until the round ends, through a random key per browser tab.
- **Crashes use the other car's fastest recent speed** (`hitV`). Without it, the car being hit barely moves. Keep this when adding ramming damage.
- **Graphics and physics are our own code.** The plan was Three.js and Rapier, but packages could not be installed where stage 1 was built. If the owner wants those libraries, switch before adding zombies.
- **Port 5757, not 3000.** On the owner's PC localhost:3000 gave an empty response. The suspected cause, not confirmed, is Docker or WSL using that port. The game skips to the next free port.

## Hosting
Try Render first: free plan, Singapore, already set in `render.yaml`. It sleeps after 15 quiet minutes and takes about a minute to wake. If it lags too much, use the owner's PC with a Cloudflare Quick Tunnel. Steps are in `README.md`.

## Not tested yet
Real internet delay (only simulated, up to 150 ms each way), Render, and a round with real people.
