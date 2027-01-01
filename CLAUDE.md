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
- Runner zombies (red shirt) that dodge. A rare giant worth 20 kills (5 at first, the owner changed it on 31 December 2026; the number is `worth` in `zombies/giant/info.ts`) that needs 60 km/h, or 36 km/h once it is down.
- Final minute: more zombies, and faster ones.

## Battlefield mode (asked for by the owner on 31 December 2026, all 8 parts built and approved the same day, online since then)
A second mode: a gun on every car against a huge horde. Most kills wins. The game from before is **Normal mode and must stay exactly the same**: `test/normal.test.ts` compares two minutes of it with a recording from before, and checks that the smaller messages say exactly what the text said. Never change those values unless the owner wants Normal changed.

**How we worked on it, and do for changes:** one part at a time. After each part run `npm test` and `npm run check`, show the owner, and wait for the OK. Commit only what the owner has approved. Don't push without asking.
1. **Built and approved:** modes folder and mode choice
2. **Built and approved:** three times the zombies, plain, with measurements
3. **Built and approved:** health, ramming damage and headshots
4. **Built and approved:** gun: aiming, firing, magazine, reload and ammo crates
5. **Built and approved:** friends' guns, kills, assists and winner screen
6. **Built and approved:** realistic look and zombie reactions
7. **Built and approved:** gun sound (see "How the gun sounds" under "Sounds")
8. **Built and approved:** final balance and speed, and the guides (see "Balance and speed" below)

**What the owner wants:**
- **Rules** of each mode in its own file in `modes/`. The code asks the mode for its rules (`modeInfo(round.mode)`) and never which mode it is.
- **Zombies:** 3 times Normal: up to 210 with 6 players, 315 in the final minute. In groups from several directions, from hiding places, never right beside a player. Quiet moments and big attacks. If Render can't do 315, say which number works, never lower it silently.
- **Health** is double the base value, which goes into each zombie's `info.ts`: runner 70, walker 100, giant 1500. Headshots do double damage, but not on the giant (approved on 31 December 2026: otherwise 60 headshots, less than one magazine, would kill it). A leg hit slows a walker or runner for 2 seconds. Damage shows on the body (stagger, limp, dark stains). The giant slows down below half and charges below a quarter. A small health bar only above giants and the zombie I aim at.
- **Ramming:** a small bump knocks down, 36 km/h does about 100, 70 km/h or more about 200. A giant takes little of it and stops much of the car.
- **Gun:** `weapons/machinegun/` with `info.ts` and `model.ts`. 10 shots a second, 25 damage, 120 metres, less damage beyond 70. Magazine 100, reload 4 seconds, 400 spare. 5 ammo crates in risky places, back after 45 seconds, on the minimap. Long bursts spread more, bumps and drifting shake the aim a little. Hills, houses, trees and rocks stop bullets. Friends are not hurt.
- **Keys here only:** mouse aims, left fires, right zooms, R reloads, T is respawn. A click locks the mouse, Esc frees it.
- **Look:** a real gun on every car (Dusti's too, but in Normal its decorative one stays), tracers, shells, belt, flash, visible reload. Dark splatter only, no gore. Clean screen.
- **Sound:** its own group, GUN, with its own slider: only firing, reloading and an empty click. Free recordings, first on the `?sounds` page, in the game only after the owner's OK.
- **Fair:** the server decides fire rate, ammo, reload, hits, damage and kills, and judges shots as the player saw them. Most damage gets the kill, other helpers an assist. Shots travel with the position messages.

**Decided by the owner on 31 December 2026:** your own gun can't hit zombies that hang on your car, only a friend's can. So you still have to swerve, and friends have a reason to help.

**Limits found before starting:**
- Render's free plan gives a tenth of a processor: about 5 ms for each of the 20 ticks a second, for everything. So aim for under 2 ms on the owner's PC.
- Render's free plan includes 5 GB of data a month, then it stops the game. The owner wants to save data. Since part 8 that is enough for about 150 full 10-minute rounds with 6 players.
- At most 400 zombies are drawn (`MAX_CROWD` in `client/crowd.ts` for Low, `MAX` in `client/graphics/undead.ts` for Medium and High). More would be invisible, but could still grab.

**How the big horde works (part 2).** The numbers are in `modes/battlefield.ts`, `modes/list.ts` explains them.
- `server/attacks.ts`: quiet moments (18 to 26 seconds, about half the zombies) and attacks (30 to 38 seconds, all of them). The final minute is one long attack. In an attack everyone within 115 metres of a car goes for it, and new groups of 4 to 9 appear 65 to 115 metres away, on the side where the fewest are, behind a hill if possible. Zombies that nobody knows about make room for them.
- `huge` in the mode: the server moves the zombies 10 times a second instead of 20, as often as players hear about them. Normal keeps 20 steps a second and its old way of adding zombies.
- **Cars and zombies travel together as bytes, in every mode** (`packSnap` in `shared/protocol.ts`; Normal since 31 December 2026, asked for by the owner): 24 for each car and 6 more for its gun, instead of about 110 as text, 6 for each zombie instead of 22, and nobody gets their own car. The browser turns them back into the same message with exactly the same numbers (`unpackSnap`), so nothing else has to know about it. The zombies must stay in the order of their ids. Everything else is still text.
- **`VERSION`** in `shared/protocol.ts`: count it up whenever a page from before can't understand the messages any more. Whoever still has the old page open then reads "The game has been updated. Please reload the page."
- `separate()` in `server/horde.ts` uses a grid, in every mode, with exactly the same result as before. With attacks, zombies also slow down when somebody is in the way: without that they melted into each other around a car that stands still.

**How health works (part 3).** All numbers for everyone are in `health` in `modes/battlefield.ts`, those of one type in its `info.ts` (`health`, and `tough` for the giant). A mode without `health` has none: one fast hit kills, as in Normal.
- `ram()` in `shared/zombies.ts`: the damage of a car. The browser uses the same one to show a kill at once, and only when it is sure. `wound()` in `server/horde.ts` takes health away, also for bullets, with "head", "leg" or "body".
- One pass of a car is one hit: the same car can hurt the same zombie again after 0.9 seconds (`RAM_AGAIN`), another car at once.
- The server uses the speed just before the hit (`before`), because the browser slows the car down at once. Without that, a kill shown on the screen could come back to life.
- The giant feels a quarter of a car's damage, falls over only at 61 km/h, walks at 60% below half of its health, and charges at 30 km/h below a quarter.
- Players get the health with the zombie's position: one more byte, only for hurt ones. `crowd.ts` turns it into `hurt`, `limp` and `angry` for all levels. The bars are in `client/healthbars.ts`: above giants and the zombie you aim at, up to 100 metres and not through hills.
- Health costs nothing you can measure: the server 1.65 ms per tick with everyone standing still (owner's PC, without a limit), at most 28 KB a second, High 225 pictures a second and Low 931 with 316 zombies, half of them hurt.

**How the gun works (part 4).** The mode says which weapon, how many crates and when they are back (`gun` in `modes/battlefield.ts`), `weapons/machinegun/info.ts` has all numbers of the gun. A mode without `gun` has none, and keeps its keys: `client/controls.ts` asks the mode.
- **Both sides run the same gun.** `Gun` in `shared/gun.ts` does exactly one step for every position message, on the server and in the browser, with the time that message gives (`seen`). So everything shows at once and both count the same bullets. Never add randomness or a clock to it: the spread comes from the number of the shot.
- The message carries `gun: [aim left and right, aim up and down, fires, wants to reload, bullets shown, spare ones shown]`. If the server counts differently, or after a crate, it answers with `gun`, and the browser repeats the steps since then (`fix()` in `client/gun.ts`). In all test rounds that was never needed, except after coming back into a round.
- The first shot after a click doesn't wait for the next message (`eager()`), so the gun reacts at once.
- `server/guns.ts` decides about shots: from the car's position on the server, stopped by `stop()` (`shared/bullets.ts`: hills and everything solid; leaves let bullets through), then `target()` in `server/horde.ts` finds the first zombie where the player saw it. Zombies on friends' cars are judged 110 ms ago (`CAR_DELAY`), as they are shown.
- A bullet hits a little wider than the zombie looks (`WIDE` and `HEAD` in `shared/bullets.ts`), so that a good shot counts.
- Whoever is shot at comes to the shooter. That was Claude's idea. The owner was told and approved part 4 with it.
- Dropping out keeps the bullets you had, like the kills.
- **Crates** (`server/crates.ts`): always the same five places, 30 to 61 metres off the roads, where the most hiding places are around, and at least 105 metres apart. They only fill up the spare bullets, and stay if yours are full.
- **Mouse** (`client/mouse.ts`): the host's click on Start locks it, the others click once. Until then, and after Esc, the camera follows the car as in Normal.
- **Pictures:** `client/drawgun.ts` draws gun, flash, kick and tracers, `client/gunhud.ts` what is on the screen. It only writes to the page when something changes: writing for every picture cost a quarter of the pictures on Low. `client/graphics/pieces.ts` lists what is drawn like a part of a car but is none. `roof` in a car's `info.ts` says where the gun stands, `bare` in Dusti's `model.ts` is its body without the decorative gun.
- Shells, belt, smoke, reloading and falling zombies: see part 6. No sound before part 7.

**How friends' guns, kills and assists work (part 5).**
- **Who gets the kill:** `wound()` in `server/horde.ts` remembers how much health each player took from each zombie (`hurt`), with bullets and with the car. `kill()` in `server/rounds.ts` gives the kill to the one with the most, and an assist to everybody else who hurt it and is still in the room. If two did the same, the last hit decides. Damage above the health that was left doesn't count.
- **Assists** only exist in a mode with `assists: true`. They stand under the timer and on the winner screen, and decide the order between two with the same kills. The winner still has the most kills: with the same number it is a tie. Dropping out keeps them, and the damage already done.
- The words "crushed" or "kills", and what stands on the screen at the start, are `words` in the mode's file.
- **Friends' guns:** the positions of the cars carry `[aim left and right, aim up and down, shots so far, reloading]` for each car with a gun (`GunView` in `shared/protocol.ts`), but only during a round. There is no message for each shot. `client/friendguns.ts` sees that the number went up and shows those shots itself, 110 ms late like the cars, at most 3 after a gap and none beyond 170 metres. The number also gives the spread, so a friend's bullet flies almost where it did for them.
- What friends' shots show on this screen is only the picture. The server has already decided who was hit.
- While a gun reloads it looks up, everybody's.
- "+1" shows for the one who gets the kill, even when a friend had the last hit, and a small "Assist" for the others.
- **Measured (31 December 2026):** pictures a second with 316 zombies on the RTX 4050, nobody firing and all six firing all the time: Low 749 and 707, High 194 and 213 (the same measurement varies by about 10%). Six simulated players who stand still in the wild part: at most 24 KB a second for each of them, 1.1 ms per tick on the owner's PC, slowest 1 in 100 3.8 ms. No round needed a correction of the gun.

**How the look works (part 6).** Only the picture: nothing new is sent, and `server/` and `shared/` were not touched. All of it works for every weapon and every car, and for friends' guns the same as for my own.
- **The gun:** `client/drawgun.ts` moves everything. `client/reload.ts` says where gun, box and belt are at every moment of the reloading (`handling()`): it looks up, the old box falls off and lies on the ground for 10 seconds, a new one comes up through the roof. The barrel gets dull red after about 45 shots in a row and cools in about 6 seconds. Box, belt and the place where shells fly out belong to the weapon (`WeaponModel` in `weapons/parts.ts`).
- **The light of a shot** (`R.flashes`: place and strength for each gun, 6 at most) shines on cars, ground and zombies on every level. It never goes out completely between two shots of a burst, because hard flickering at 10 times a second is bad for some people. Keep that.
- **Small stiff things** (shells, sparks, splinters, flames) are `Rod` in `client/graphics/dust.ts`, at most 260, and 90 on Low, where they are only dots.
- **What a bullet hits:** `made` in an object's `info.ts` ("wood", "stone" or "metal") decides about splinters, chips or sparks. The ground gives dust in its own colour, the sea splashes.
- **Zombies:** `client/hits.ts` has both the jerk of a hit (`push()`: where it went in and from which side) and the falling. Shot dead they fall with the bullet, but hit in the leg they go over the other way. A giant hardly feels a bullet. On Low they fall like a tree. Being crushed by a car looks as before.
- A kill with a bullet makes much less splatter and dust than a crush, because there are many more of them. The dust would hide the next zombies.
- **Measured (31 December 2026)** with 316 zombies and all six guns firing on the RTX 4050, before and after part 6: High 176 and 176 pictures a second, Medium 116 and 99, Low 679 and 610. After that the jerk and the flying things were made cheaper; only High was measured again (105 and 106: by then the whole PC ran slower). The speed of this processor changes a lot in power saver mode, up to double, so always measure old and new right after each other, and don't use the PC meanwhile. Not measured: the built-in chip and a weak laptop. The server didn't change.
- Normal looks the same: `test/shots.ts` with the old and the new version differs less than two runs of the old one.

**Balance and speed (part 8, 31 December 2026).** No rule and no number of the game was changed.
- **Balance:** simulated players in full 5-minute rounds. Gun and driving: 110 to 250 kills, 170 on average with six players, and the best one also drove over many. Only ramming: 30 to 40. Standing still and shooting: 60 to 85, and out of bullets half of the time. So moving, shooting and getting crates pays off, and nothing else does. They needed 8.5 bullets for a kill (they never aim at the head), and up to 4 crates each. In rounds of 90 seconds zombies hung on their cars as often as in Normal, about a quarter of the time. Only one giant was killed, because they always shoot at the nearest zombie. **Real people have not judged it yet.**
- **Faster server:** `separate()` needs a quarter of the time and gives exactly the same result, also in Normal. The places of the ammo crates are found when the server starts: before, the first round stood still for 0.1 to 0.2 seconds.
- **The worst case** (all six stand still, Linux on the owner's PC, wild part of a 40-second round, old and new at the same time):

| | Before part 8 | After, 10% of a processor | After, only 7% |
|---|---|---|---|
| ms per tick, average | 2.6 | 1.7 to 1.9 | 2.7 |
| Ticks late, slowest 1 in 100, ms | 50 | 50 | 97 |
| Of a processor, used | 7.3% | 6.3% | 5.8% |
| KB a second for each player, average | 24.2 | 13.8 | 12.7 |

- With only 5% it no longer works (ticks 0.45 seconds late).
- **Measured on Render itself (31 December 2026, 6 simulated players from the owner's PC, two rounds of 5 minutes): 315 zombies work.** Six who drive: 99 of 100 ticks at most 2 ms late, 1 in 600 late enough to see in the final minute, 8.7 KB a second for each player, 12.2 in the final minute. All six standing together with 310 zombies around each: also at most 2 ms late, 12.2 and 22.1 KB a second. So Render gives more than the tenth of a processor it promises, at least for this long. To measure again while nobody plays: `AT=https://zombie-crush.onrender.com npx tsx test/load.ts battlefield` (5 minutes, about 20 MB of the month's data).
- **A real 5-minute round** with six who drive: 7.5 KB a second for each player, 15 in the final minute, 22 at most: 2.7 MB each. Normal with six players: 3.5 KB a second, 4.5 in the final minute (12.2 and 14.4 as text), and the same work for the server.
- **Pictures** with 316 zombies and all six guns firing, 1920x1080: RTX 4050 High 218 a second and Low 736. Built-in Radeon 760M Low 523 and Medium 76. The same chip with a processor made 4 times slower (`WEAK=4`), Low: 132. That is only a guess at a weak laptop: none was measured.

### Car health (asked for by the owner on 1 January 2027, all 4 parts built and approved the same day, online since then)
Only in Battlefield: the rules are `car` in `modes/battlefield.ts`, and how much each zombie does is `hurts` or `punch` in its `info.ts`. A mode without `car` has none of it. Same way of working as before: one part, show it, wait for the OK.
1. **Built and approved (1 January 2027):** health, damage, repair, wrecks, new cars, deaths, simple bars
2. **Built and approved (1 January 2027):** weaker driving when damaged
3. **Built and approved (1 January 2027):** damage on the car, zombies pounding on it, smoke, fire, wrecks that stay for 20 seconds
4. **Built and approved (1 January 2027):** balance: bots play 5 full rounds. Aim: 1 to 3 deaths for each player in 5 minutes, 2 to 3 minutes for a car that moves and fights well

**What the owner wants:** 1000 health. Walker 10 and runner 8 a second, all of them together at most 40, so a stopped car in a crowd lasts 25 seconds. Giant: punch 120, at most every 2.5 seconds, arm up for 0.8 seconds before; charge 150 and a shove. Ramming a giant costs 60, walkers and runners nothing. Crashes, jumps and friends do no damage. After 10 seconds without damage repair up to 50%, a crate 300. At 0 a wreck, and after 5 seconds a new car on a road, full magazine, 4 seconds of protection. Kills and assists stay, deaths are only counted. No new sounds.
**Approved with the plan:** the giant no longer hangs on in this mode, its damage comes on top of the 40, ramming it costs 60 from its crush speed (61 km/h), repair gives 10 a second, spare bullets stay as they were, T does nothing for a wreck, and leaving doesn't make the wait shorter.

**How it works (part 1).** `server/damage.ts` decides everything about the cars, `server/horde.ts` only says who hits which car (`taken()`).
- A zombie hits a car while it hangs on, or stands within 0.6 metres of one that is slower than 20 km/h. That is the speed at which they can grab.
- `LIFT` is a new state for the giant's raised arm. It fits into the bits that were there, so it costs no data.
- The moment after T in which nobody can grab (`safeUntil`) is no protection from damage. That is `shield`: 3 seconds when a round starts, 4 for a new car and for somebody who joins for the first time. Otherwise T every 2 seconds would make a car invulnerable.
- A new car: the server sends `born` with a place (`place()`: a road, 55 metres from every zombie and 45 from every player if there is such a place). The player stays a wreck until their browser says with `reset` that the car stands there.
- **Messages** (`VERSION` 3): one byte of health for each car and one for the own car, because nobody gets their own car otherwise. 0 is a wreck, 1 to 255 is the rest. Plus `wreck` to everybody, `born` and `shove` to one player. Normal's messages are the same bytes as before.
- On the screen: `client/carhealth.ts` (bar, red edges, countdown), the thin bar in `client/nametags.ts`, the columns in `client/round.ts`. Nobody crashes into a wreck.
- `ZC_DAMAGE=15` makes cars break 15 times as fast, for tests only. `test/damage.test.ts` tests the rules, `test/wreck.test.ts` one wreck on the real server.
- **Measured (1 January 2027)**, old and new version together or right after each other: server in the worst case with a tenth of a processor 1.47 and 1.45 ms per tick in the wild part, 14.0 and 13.8 KB a second for each player. Pictures with 316 zombies and six guns firing, RTX 4050: High 210 and 214, Low 522 and 671 (Low varies a lot).

**How weaker driving works (part 2).** The numbers are `weak` in `modes/battlefield.ts`: 90% of the engine below 60% health, 75% and a pull of 0.04 (4% of a full turn of the wheel) below 30%.
- `shared/weak.ts` turns health into `power` and `pull`, slowly: 10% less engine takes a second. `stepCar` gets both with the pedals. Without them, and in Normal, the car drives exactly as before (`test/weak.test.ts`).
- **The more zombies hang on, the less the damage counts**, and with four of them not at all: a badly damaged car gets rid of them exactly as fast as a whole one. Without that it needed 3.7 instead of 2.4 seconds to get fast enough on flat ground, and hardly moved uphill. That was Claude's idea, and the owner was told.
- The pull only turns the front wheels a little and never counts as steering, so it starts, holds and ends no drift, and is gone in one. All drift tests in `test/drift.test.ts` run with a whole car and with a badly damaged one that pulls to the left and to the right.
- **The side:** the server adds up how much each side lost (`sides` in `server/damage.ts`). The car only changes to the other side once that one has lost 30 more. It is kept when somebody leaves, and gone with a new car. It travels in two free bits of the position message, so it costs no data. For that the number of cars in it can be 15 at most.
- Every browser works out its own weakness, like all driving, so somebody who changes the code of the page could switch it off. Health, side and deaths can't be faked.
- **Measured:** 0 to 100 km/h in 3.4, 3.8 and 4.5 seconds, top speed 117, 117 and 116 km/h. The pull moves the car about 2.5 metres to the side in 2 seconds at 54 km/h if nobody steers, and a short tap now and then is enough against it. In the real page 54, 48 and 39 km/h after 1.5 seconds of full gas.

**How the look of damage works (part 3).** Only the picture: `server/` and `shared/` were not touched and nothing new is sent. Every browser works it out from the health it already knows. In a mode without `car` nothing of it happens.
- **`client/graphics/harm.ts` has all of it**, and no car needs anything of its own: everything goes by the place on the car. `STEPS`: scratches from 8% lost health, dents from 22%, cracked glass from 40%, a broken headlight from 55%, a loose bumper from 70%, later the other bumper and a side step. `DENTS`: where the eight dents are. Players with an even number have everything on the other side. The look follows the health slowly (`SHOWS` in `client/drawcar.ts`), also back when the car is repaired.
- **Medium and High** do it in the shaders (`BENT` moves the points, `DAMAGE` draws). A damaged car uses a second model with its big panels in smaller pieces (`breakable()`). Without that, letters and number plates sank into the dents. `bent()` is the same formula as `BENT`: change both. **Low** has finished models, one for each step (`battered()`).
- **No stops in a fight:** making these models takes up to 0.1 seconds each, so `ready()` in `client/drawcar.ts` makes them as soon as Battlefield is chosen, one in every picture. The red edges of the screen also show once at the beginning, too weak to be seen, because their first time stops the picture (`client/carhealth.ts`).
- **Loose parts** are found by where a part of the model sits and how big it is (`loosePart()`): low in front, low at the back, low at the sides. `test/harm.test.ts` checks that all five cars have all four.
- **Smoke** is `smokeOf()`: light grey below 60% health, black below 30%, a small fire below 12%. The Sanku throws blue sparks instead, and its lights go up and down softly. Both never flash more than three times a second in the whole picture, because quick flashing is bad for some people. Keep that.
- **Zombies:** `client/pound.ts` decides who pounds, pulls or smashes a window, and when a blow lands. `client/crowd.ts` does it for those that hang on and for those that stand next to a slow car, in a mode with `car` only (`fierce`). Every blow throws a few splinters and shakes the body of the car a little (`knock()`): only the picture, the car itself doesn't move. The giant has its own punch.
- **Wrecks:** `client/wrecks.ts`. Each browser keeps its own list. A wreck burns for about 12 seconds, smokes for about 18, sinks into the ground and is gone after 20, also when its player has long had the new car. Nobody can crash into one. It makes no engine sound.
- `test/harm.test.ts` tests all this without a browser. `HURT=1` with `test/timings.ts` measures it, `WRECKS=1` adds five burning wrecks.
- **Measured (1 January 2027)**, part 2 and part 3 right after each other, 316 zombies, six guns firing and all six cars badly damaged, pictures a second: RTX 4050 High 210 and 193 (168 with five burning wrecks as well), Low 638 and 643 (597). Built-in Radeon 760M Medium 73 and 75, Low 401 and 384. The server and the data didn't change.

**Balance of car health (part 4, 1 January 2027).** No number was changed: the first ones already fit. `npx tsx test/balance.ts` after `npm run build` plays the five rounds again, all at the same time (5 minutes, see the top of the file). Simulated players in full 5-minute rounds:

| | Players | Deaths each | With 1 to 3 deaths | Driven for each death |
|---|---|---|---|---|
| Five rounds with six: five drive and shoot, one only rams | 30 | 1.8 | 24 (4 had none, 2 had 4) | 156 s |
| Drive and shoot, in groups of 2, 4 and 6 with others | 15 | 1.7 | 15 | 163 s |
| Careless: stop near zombies and shoot from there | 7 | 4.7 | 0 | 57 s |

- Smaller groups die as often as six players. Giants hardly matter for these players: one punch in two rounds for each. **Real people have not judged it yet.**
- If it has to change: `most` in `modes/battlefield.ts` (40 a second) changes everything at once, `repair` and `crate` only help those who get away.
- **Server, before car health and now**, at the same time, all six standing still, a tenth of a processor in Linux, wild part: 4.9 and 4.8 ms per tick, 7.6% and 7.2% of a processor, 14.1 and 14.2 KB a second for each player. The PC was slower than in the tables above, so compare only these numbers with each other.

**Measured for the gun (31 December 2026).** Picture with 316 zombies at 1920x1080 on the RTX 4050, old and new version one after the other, firing all the time on High: High 214 pictures a second before, 211 after. Low 737 before, 730 after. The PC was slower that day than for the table below, so compare only these numbers with each other. One shot costs the server 0.05 ms, six players who fire all the time 0.14 ms per tick. With a tenth of a processor in Linux, everyone standing still in the wild part: 1.6 to 3.4 ms per tick on average in different runs, 6 to 7% of the 10% used, and about 1 tick in 100 comes 40 to 150 ms late. Without shooting it was hardly better (2.9 ms), so that is the horde and not the gun. At most 31 KB a second for each player, 25 on average: less than before, because zombies die.

**Measured on 31 December 2026 (part 2).** Server: 6 simulated players standing next to each other, so the whole horde comes to all of them (the worst case), in Linux on the owner's PC with a tenth of a processor, wild part of the round:

| | Normal | Battlefield |
|---|---|---|
| ms per tick, average | 0.93 | 1.62 |
| ms per tick, slowest 1 in 100 | 1.81 | 4.93 |
| Of the 10% of a processor, used | 3.5% | 5.3% |
| KB a second for each player, average | 14.5 | 29.7 |
| KB a second for each player, most | 15.6 | 33.2 |

These are the numbers from before the guns. For the newest ones see "Balance and speed".

Picture, 1920x1080, 6 cars, High / Medium / Low (`HORDE=316` with `test/timings.ts`):

| | 106 zombies | 316 zombies |
|---|---|---|
| RTX 4050: graphics chip, ms | 4.35 / 3.36 / 0.51 | 4.63 / 3.75 / 0.62 |
| RTX 4050: our code on the processor, ms | 1.8 / 1.7 / 0.8 | 3.3 / 3.3 / 1.0 |
| RTX 4050: pictures a second | 243 / 291 / 812 | 196 / 256 / 693 |
| Built-in Radeon 760M: pictures a second | - / 64 / 400 | - / 58 / 477 |

No weak laptop was measured. On Medium and High most of our own code is working out the poses of the zombies.

## Cars (asked for by the owner)
- Five to choose from in the menu: Old Buggy, **Sanku ko Gadi** (modelled on a Maxus eTerron 9), **Dusti** (armoured wasteland car) **Toyota Hilux** and **Ghost** (both added on 31 December 2026). The names are the owner's: keep the spelling.
- They drive and hit exactly the same. The gun on Dusti's roof is only decoration in Normal. In Battlefield the real one stands there.
- **Sanku ko Gadi is electric: the owner wants no smoke from it.** No exhaust, no engine smoke, and its wheels only throw up dust in the colour of the ground. When it is damaged it throws blue sparks and its lights flicker softly (the owner's choice).
- Old Buggy, Dusti, Toyota Hilux and Ghost have one normal exhaust under the rear bumper. The owner did not like the upright pipes the buggy had before: no pipes on top.
- **Toyota Hilux:** the owner sent the link of a 3D model, "TOYOTA HILUX 2026" by GARAGISTA (https://sketchfab.com/3d-models/toyota-hilux-2026-61916ef235504a2c8945ed1c2bf8c12b). Ours is built by hand in code to look like it, not the file itself: downloading it needs an account, it has 591,644 triangles (ours 24,368), and this game has no downloads. **Keep the credit** in `README.md` and at the top of `cars/hilux/model.ts`: the licence (CC BY 4.0) asks for it. It is shorter than the original, because all cars have their wheels in the same places. Rear bumper, wheel arches and bed are black for every player, the rest takes the player's colour. Less rust than on the others. It takes no more time to draw than the others (measured).
- **Ghost:** an old V8 drift coupe, purple at first. Our own design: never make it look like a real car or give it a real badge. Three round headlights and a broken one, one wide red light bar, a painted ghost with a dark edge on both doors (the edge is there for white cars). Its side and rear windows are open on purpose: glass in this game is dark, so nobody would see the roll cage and the seat. It is the only car with other wheels at the back (`rear` in `CarModel`): only the picture, the physics are the same. It takes less time to draw than the Hilux: six cars 0.54 against 0.62 ms on High. On one test drive over roads and hills its body touched the ground in 2.5% of the moments, the Hilux in 5.2%.
- To add one: a folder in `cars/` with `info.ts` (name, colour, where a gun stands on its roof, how it sounds, where its exhaust and engine smoke come out) and `model.ts` (a plain model for Low and far shadows, a detailed one for Medium and High), and one line in `cars/list.ts`. Every step is in `CONTRIBUTING.md`.
- Dirt and other players' brake lights are only part of the picture: each browser works them out itself, nothing is sent.

## Driving and drifting (asked for by the owner, built on 31 December 2026 on the branch `drift`)
- W drives the rear wheels only. S brakes all four, a bit more in front. Space brakes only the rear wheels: about 11 km/h each second, and a parked car stands still, on hills too.
- **Only Space while steering starts a drift** (above about 31 km/h). W keeps it going at 31 to 36 degrees, steering the other way swings into the opposite drift, and letting go of everything straightens the car in about half a second. W alone never starts one.
- All numbers are in `FEEL` at the top of `shared/car.ts`, each with a comment. The turning weight (`INERTIA`, the middle number) went from 2200 to 1450, so that slides start faster.
- **Never fake it** by turning the car or setting its speed: only the grip of the tyres and the front wheels change. The steering help aims for an angle and gives way when the driver steers against the slide.
- Test changes on the bumpy real roads, not only on flat ground: overswinging and drifts that collapsed showed up only there. `test/drift.test.ts` does both, and prints speed and angle for one full drift.
- Known limits: slopes over about 14 degrees often end a drift, and below about 45 km/h it doesn't swing into the opposite one.
- 0 to 100 km/h still takes 3.4 seconds. The owner had accepted a slower start, and chose to keep the camera as it is.
- `slide` in the messages now comes from the rear wheels only. Friends' brake lights are guessed from the push along the nose of the car, without hills and turning (`push()` in `client/graphics/dust.ts`).

## Front page (asked for by the owner on 31 December 2026: minimal)
Only name, car (one at a time, with arrows), colour, Create and Join are on the page. Everything that is rarely changed (graphics, effects, sound) is behind the gear at the top right: put new settings there. Only one button is red: Join once there is a whole code, otherwise Create.

## Graphics (being made more realistic, one step at a time)
Rules from the owner for every step:
- Change only how the game looks. Driving, zombies, scoring, networking, controls and the camera stay the same. Don't edit `server/` or `shared/`. (The numbers of cars, zombies and objects have moved to their `info.ts` since then: leave those alone too.)
- Keep our own WebGL2 renderer. Make all textures in code, with no downloads.
- Zombies and cars must stay easy to see.
- Before and after each step: pictures from the same 4 places (road, forest, village, beach), look at them, fix what looks wrong, and measure the frame time. Run `npm test` and `npm run check`.
- Commit each step separately.

The menu has Low, Medium and High (`LEVELS` in `client/graphics/gl.ts`, saved per browser; chosen automatically until the player picks one), and switches for motion blur (Medium and High only) and camera shake (every level). Both are on at first, except for people whose computer is set to show less movement. **Low must keep the stage 2 look**, except for the haze: every level, Low too, uses the same haze from `client/graphics/air.ts`, because it decides how far you see zombies. Zombies get half as much haze as the ground, so they stay clear at 80 metres. Medium and High have their own lighting (`client/graphics/light.ts`); High uses more shadow and shade samples, and allows a sharper picture on high-resolution screens.
On a computer that can't draw HDR, the game stays on Low.
**Automatic choice** (`client/graphics/tune.ts`, tested in `test/tune.test.ts`): the menu starts on Low, reads how long the graphics chip needs, and climbs to Medium and High while a crowded final minute would still fit in 12 ms. It never climbs during a round, and goes one level down after about 10 slow seconds. The label then says "Graphics (auto)". A choice by the player always wins. The owner's graphics card gets High, the built-in chip Medium. The shaders of Medium and High are prepared in the background (`prepare()` in `client/graphics/gl.ts`): the page stands still for 0.5 instead of 3.7 seconds.
`npx tsx test/shots.ts <folder> <label> low,medium,high fast|slow` takes the pictures and times, after `npm run build`. "slow" is the laptop's built-in graphics chip. Measure there only while nobody plays on this PC: a game in another window uses the same chip and makes the times 4 times too high. It needs about 40 seconds per level there: a time limit that stops it early looks like a Chrome crash ("PAGE ERROR {}").
`npx tsx test/timings.ts <label> low,medium,high fast|slow` measures every part of the picture in the crowded final minute (6 cars, 105 zombies and a giant, 1920x1080). `HORDE=316` takes as many zombies as Battlefield has and half of them hurt, `FIRE=1` with it fires all six guns all the time, `WEAK=4` makes the processor look 4 times slower, `PROFILE=1` shows which functions of our own code need the time, `ONLY_PARTS=1` makes it shorter, `SLIDE=1` lets all cars slide in a ring (the most smoke). Never run two measurements at once.
**Which chip the browser uses matters most.** On the owner's PC, Chrome used the built-in Radeon 760M and not the RTX 4050. To change it: Windows Settings > System > Display > Graphics > Chrome > High performance, then restart Chrome.

The steps, in the owner's words, each committed separately. The first eight were built on 30 December 2026, steps 9 and 10 on 31 December. The owner approved step 1, asked for 6 to 8 after seeing the game live, and has not said anything else about the others:
1. **Lights and shadows** (built). "Improve the lighting. Render the scene to an HDR buffer, then apply filmic tone mapping. Keep the edges smooth. Add a warm, low sunset sun, cool light from the sky in the shadows, soft shadows that are sharp near the car and blurrier far away, and ambient occlusion under cars, trees and houses. Bloom only on the sun and very bright spots. Dark areas must stay readable."
2. **Ground and roads** (built). "Make the ground look real instead of flat triangles. Use smooth normals and blend dry grass, dirt, sand and rock by slope, height and the road mask. Give each its own procedural colour variation, roughness and fine bumps. Roads need tyre tracks, loose stones and cracked dry mud. Hide repeating patterns and fade fine detail with distance so it doesn't shimmer. Don't change the real ground height: physics uses it."
3. **Plants, rocks and houses** (built). "Make nature and the village more realistic. Add instanced dry grass and small bushes near the camera that sway in the wind and fade out with distance. Keep grass off the roads and short enough that it never hides a zombie. Give trees fuller branches and several shapes, rocks cracks and dust, and houses peeling paint, stained walls, broken wood and rusty roofs. Keep every solid object the same size and in the same place, because collisions depend on it."
4. **Cars** (built). "Make all three cars look real: Old Buggy, Sanku ko Gadi and Dusti. Use physically based materials: worn paint with clear coat and sky reflections, scratched metal, rust at the edges, dusty glass, rubber tyres with tread, and working headlights and brake lights. Add dirt low on the body that builds up during a round. Round off the hard box edges. Each player's colour must stay easy to recognise. Don't change the size or handling."
5. **Zombies** (built). "Make the zombies more realistic and creepy: better body shapes, torn clothes, grey-green skin with dirt, and varied height, clothes and posture. Give walking, running, grabbing and being knocked down their own natural animation, plus a heavy tumble when crushed. Use dust and dark splatter, no gore. Runners must keep the red shirt and the giant must stay obvious. Draw them instanced so the crowded final minute stays smooth."
6. **Sunset air and sea** (built). "Add atmosphere: a realistic sunset sky with soft clouds, light haze that is thicker in low areas, and sun rays through the trees, calculated at half resolution without visible bands. Then improve the sea: moving waves, sky and sun reflections, clear shallow water and foam at the beach. Haze must not hide zombies within 80 metres, and it must look the same on every quality setting so nobody gets an advantage."
7. **Speed and film look** (built). "Make driving feel fast and cinematic: soft dust trails lit by the sun, flying dirt when sliding, tyre marks that fade, light motion blur only at the edges of the screen at high speed, a small camera shake on hard landings and crushes, warm colour grading and a very light vignette. My car and the centre of the screen stay sharp. Add a menu switch for motion blur and camera shake."
8. **Make it smooth** (built). "Measure how long each effect takes in the crowded final minute with 6 cars. Fix the slowest ones first. Targets at 1080p: 60 fps on High on my PC (Ryzen 5, 6 GB graphics card), and 60 fps on Low on a laptop without a graphics card. If you can't measure a laptop, say so instead of guessing. Choose the quality automatically on first start. Show me the timings before and after, then update CLAUDE.md."
9. **Car smoke** (built). "Add realistic smoke to all three cars. Change only how the game looks. Exhaust: thin grey puffs when idling, a darker burst when accelerating hard, coming from each car's real exhaust pipes. Tyres: thick, pale, dusty smoke from the rear wheels during handbrake slides and hard braking. More sliding makes more smoke. Landings and crashes: a short dust burst that matches how hard the hit was. Engine smoke: prepare light grey, heavy black and small fire levels for damaged cars, but keep them switched off until stage 3 adds damage. Smoke should grow, swirl, drift with the wind, catch the warm sunset light and fade softly where it touches the ground. Build on the dust system we already have instead of making a second one. Show it on other players' cars too, worked out from the speed and slide data we already receive. Don't add network messages. Smoke must never hide a zombie or block the driver's view for more than a moment. Limit the number of particles, use fewer on Low, and measure the frame time with 6 cars sliding at once." Changed later by the owner: the Sanku doesn't smoke, and exhausts sit in the usual place (see Cars).
10. **Sounds** (built in code on 31 December 2026, then made new from recordings the same day). See "Sounds" below.

Times of step 8, in milliseconds per picture of the graphics chip, 1920x1080, crowded final minute with 6 cars (RTX 4050, PC in power saver mode):

| Part | High before | High after | Medium before | Medium after | Low before | Low after |
|---|---|---|---|---|---|---|
| Trees, rocks, houses | 1.39 | 0.60 | 1.07 | 0.55 | 0.14 (with cars) | 0.12 (with cars) |
| Cars | 0.79 | 0.54 | 0.62 | 0.46 | | |
| Ground | 0.78 | 0.79 | 0.58 | 0.62 | 0.16 | 0.13 |
| Shadow maps | 0.52 | 0.49 | 0.37 | 0.32 | 0.13 | 0.14 |
| Zombies | 0.43 | 0.40 | 0.41 | 0.32 | 0.04 | 0.04 |
| Shade and sun rays | 0.33 | 0.34 | 0.21 | 0.24 | | |
| Depth picture | 0.19 | 0.10 | 0.19 | 0.10 | | |
| Everything else | 0.63 | 0.73 | 0.66 | 0.68 | 0.06 | 0.06 |
| **All parts** | **5.06** | **4.00** | **4.11** | **3.29** | **0.53** | **0.49** |
| Pictures a second | 170 | 242 | 199 | 279 | 1581 | 1554 |

- What helped most: leaves have their own shader, so hidden pixels of trunks, rocks and houses are skipped. Also: only what is in view is drawn, the nearest first (`client/graphics/cull.ts`), no shadow samples where everything around is in shadow, half as many beyond 45 m, and the wide shadow map only every second picture.
- Tried without a real gain, so left out: simpler models for far cars, drawing leaves twice (depth first), fewer shadow samples on High.
- Built-in Radeon 760M, before: High 17.7 ms (66 pictures a second), Medium 10.9 ms (76), Low 1.9 ms (387). **A clean measurement after step 8 is missing**, because other programs kept using that chip. A shorter run showed about a quarter less work on High, but that chip changes its own speed, so don't rely on it.
- **No laptop without a graphics card was measured.** The Radeon 760M is one of the faster built-in chips, so Low at 60 on a weaker laptop is likely but not proven. Ask the friends.

**Smoke (step 9).** `dust.car()` in `client/graphics/dust.ts` works everything out from position, speed and slide, the same way for the own car and for friends' cars (tested in `test/smoke.test.ts`). Engine smoke is `hurt`: 0 none, 1 light grey, 2 heavy black, 3 black with a small fire. It is on since cars have health, in Battlefield only (`smokeOf()` in `client/graphics/harm.ts`). At most 300 puffs at once, 110 on Low.
`thin()` adds up all dust and smoke between the eye and every zombie within 90 metres, and thins it out when together it would hide one. With 6 cars sliding in a ring right in front of 9 zombies, each keeps at least 56% of its contrast on High and 66% on Low. Without it, the old wheel dust and the smoke hid some completely.
Milliseconds of the graphics chip with 6 cars sliding all the time (`SLIDE=1` with `test/timings.ts`, RTX 4050, 1920x1080, 105 zombies):

| | High before | High after | Medium before | Medium after | Low before | Low after |
|---|---|---|---|---|---|---|
| Dust and smoke | 0.07 | 0.24 | 0.07 | 0.23 | 0.01 | 0.03 |
| All parts | 3.95 | 3.99 | 3.26 | 3.38 | 0.48 | 0.49 |

In the normal crowded final minute all parts together now take 4.10 ms on High, 3.38 on Medium and 0.50 on Low. Our own code on the processor went from 1.7 to 1.9 ms on High. The built-in chip was not measured again.

## Sounds (step 10)
**Two sounds only, and a third in Battlefield (the owner's rule):** the engine of the car, the voices of the zombies, and in modes with a gun the gun (see below). No crashes, thuds, crunches, skids, landings, beeps, kill sounds, tension or winner sounds. **No island either:** wind, sea and birds were there until 31 December 2026, then the owner had them removed. Ask before adding any other sound. An earlier version had effects made in code; the owner called them too loud and disturbing.

The owner listened to the Hilux ("perfect"), and approved the other cars, the zombies and the gun. **Don't change any of them without asking.** Claude can't hear, only measure. The owner judges at http://localhost:5757/?sounds: sliders for speed and gas, every zombie voice with a number, and short scenes. That page is only in builds made on the owner's PC (`DEV` in `scripts/build.mjs`; Render sets `RENDER`) and only opens on localhost.

**Rules that must stay:**
- Recordings are allowed for sounds only, from free sources with a clear licence (Freesound CC0, Pixabay, OpenGameArt CC0 or CC-BY, Engine Sound Synth MIT). Never from YouTube or other games. If a site blocks or needs a login, give the owner the link. Author, link and licence go into `CREDITS.md`. All recordings so far are CC0, and Ghost's engine is made with an MIT program, so the menu needs no credit.
- The big originals are in `sounds-raw/`, on the owner's PC only (in `.gitignore`: don't delete them). `node scripts/sounds.mjs [name]` makes the small files in `sounds/` from them: mono MP3, 2 MB together, limit 4.5 MB in the tests. It needs ffmpeg.
- The sound starts after Create or Join. A hidden tab is silent. M mutes. Sliders: Car, Zombie and Gun, remembered in `zc-volume` as car|zombie|nothing|on or off|gun (only what the player has changed). The nothing was the island: people still have it in their browser, so it stays empty and nothing else ever goes there. The start values are `START` in `client/sound/mixer.ts`: Car 62%, Zombie 37%, chosen by the owner on 31 December 2026, and Gun 40%.
- The own car is clear, zombies are quieter, friends' cars about 11 to 14 dB quieter.
- At most 6 zombie voices at once and 4 deaths in half a second, with pauses. Never the same voice twice in a row. Dying takes less than a second. Growls only come from zombies this browser already knows, and not from the exact place: `vague()` in `client/sound/ears.ts` puts them up to 25 metres beside it, always the same way for the same zombie.
- The Sanku is electric: no gears, quieter than the others, silent when it stands.

**How the engines are made.** No recording covers all engine speeds. The script finds every single explosion in the recording, lines them up, and sets them closer together or further apart. So the engine keeps its own voice at every speed, instead of sounding like a tape that runs faster. Each engine has a loop for standing still and loops for 3 or 4 speeds, each with gas and without.
- Hilux: real up to 1,800 turns a minute, built above that. Old Buggy (a VW Beetle): real up to 3,100.
- Dusti: the truck recording only idles. For driving, the Hilux is played deeper under it.
- Sanku: the whine of a Tesla, made steady at three pitches.
- Ghost (`v8`): no recording. Engine Sound Synth (MIT) with our own numbers: `npx tsx scripts/v8.ts` plays it into `sounds-raw/v8/`, then `node scripts/sounds.mjs v8`. The strong beats between the explosions belong to a V8: the synth's own calibrated one has even more of them. A real recording (CC0, but Freesound wants a login) could replace the idling: https://freesound.org/people/holderall/sounds/432508/. **The owner has not judged this sound yet.**
- `client/sound/engine.ts` plays all loops of an engine at the same time, driven by one number, and only changes how loud each one is, so nothing clicks. `client/sound/gears.ts` pretends to have gears; the numbers are in each car's `info.ts`.

**How the gun sounds (part 7 of Battlefield).** A group of its own, GUN, only for modes with a gun: firing, reloading, an empty click, and nothing else. All five recordings are CC0; the owner downloaded them, because Freesound wants a login. Don't use Freesound 183656: it comes from a YouTube video.
- `sound` in a weapon's `info.ts` chooses the recordings. For now there is only "heavy" (`heavy()` in `scripts/sounds.mjs`): eight shots, box off, box on, belt, bolt, empty click.
- **The shots** come out of real bursts of a .50 machine gun that fires every 0.11 s, so each is only alone for that long. After that comes the real echo from the end of a burst, quieter, because in the game the echoes of several shots lie over each other. Measured: a shot stands out of a burst as far as in the recording (6 and 8 dB for middle and high tones). A single shot from close by adds the deep part, and tones above 2.8 kHz are 5 dB quieter than recorded.
- **Reloading** isn't a real gun but tools, a chain and real shells; only the bolt is a real Browning M2. The moments are `CLICKS` in `client/reload.ts`, where the picture of the reloading is made too.
- At most 12 gun sounds at once. An old shot makes room for a new one. The own gun comes from the middle, a friend's from its place, 6 dB quieter, up to 180 metres (reloading 45).
- **In the game:** `client/drawgun.ts` plays shots and reloading where it shows them, for every gun. Several shots of one gun in the same picture, after a gap in the connection, make one sound. `client/gun.ts` plays the empty click: once each time the button is pressed with no bullets at all. In two test rounds in a real browser, 221 of 221 and 220 of 221 own shots were heard.
- The Gun slider is behind the gear in the menu, and in a room only in modes with guns (`guns()` in `client/menu.ts`).
- **Loudness:** the start of the Gun slider (40%) is Claude's choice, and the owner approved the sound with it: the own gun alone is -27 dB, quieter than every car but the electric one (-22 to -25, that one -29). Reloading and the empty click are about 3 to 6 dB above an idling engine. With six guns, six cars and 300 zombies the highest value is 0.3 of 1, and the limiter does nothing.

**The other parts.** `client/sound/files.ts` loads the files while the menu is open; the game runs without one that is missing. `sounds/list.json` says where every sound begins. Its `v` changes with the file, so browsers keep a file for a year and still get new ones. `server/web.ts` sends them. `client/sound/tone.ts` measures how loud a sound is. No sound is made in code any more. `client/sound/mixer.ts` is the mixer (left, right, near, far, limiter). `client/sound/ears.ts` looks at the game and decides what is played, also for friends' cars, without new messages.

`npx tsx test/sounds.ts [folder] [part of a scene's name]` after `npm run build` plays every scene silently and measures errors, clipping and loudness (10 seconds). With a folder it also writes WAV files. Measured last: no clipping, highest value about 0.3 of 1 in the crowded final minute, own cars -22 to -29 dB on average, zombies close by about -24.

## Proposed details (suggested to the owner, not individually confirmed: check before building)
- Guns only slow zombies down. Only crushing them with the car scores a kill. (Not in Battlefield mode: there bullets kill.)
- Side hits do more ramming damage than head-on hits. The gun is weak and overheats.
- Pickups: rockets, mines and oil slicks, in risky spots.

## Stages
1. **Built:** island, one drivable car, rooms, multiplayer, minimap. It opens and runs on the owner's PC, but the owner has not said how the driving feels.
2. **Built:** zombies, kill counting, round timer, winner screen, rematch. The owner has not played it yet.
3. **Battlefield mode was built first** (see above). Next, after testing with friends on Render: car combat: damage, wrecks and respawning, mounted gun, pickups. Weapons have a folder `weapons/` like `cars/` (see "How the code works").
4. Polish. (The sounds were built earlier, as step 10.)

Put it on Render and test with friends after stage 2, before weapons.

## Commands
- `npm run play` builds and starts the game. Open the link it prints (normally http://localhost:5757).
- `npm test` first checks that every car, zombie type, object, weapon and mode is complete (`test/parts.test.ts`). Then it builds and runs the physics, drift, zombie, gun, server, automatic graphics, car smoke, sound and full-round tests (about 45 seconds: simulated players play a 25-second round of Normal and a 34-second one of Battlefield). `npm run check` checks types.

## How the code works
Split into small parts on 31 December 2026, because the owner wants friends to add things without breaking each other's work. Keep it that way: one folder for each thing, one line in one list, and no frameworks, no plugin system, no layers we don't need. The friends' guide is `CONTRIBUTING.md`, in simple English. Every step and every piece of code in it was tried word for word. Try them again after a change to the lists, to `parts.ts`, or to `Mesh` and `Shape`.

**`cars/`, `zombies/`, `objects/` and `weapons/`** all work the same way:
- `list.ts` is the list, and explains everything an `info.ts` can contain. Something new needs its folder and one line at the end of the list.
- `info.ts` has the facts. The server reads them, so there is never drawing code in it. `model.ts` is how it looks, only for the browser. `parts.ts` has the drawing tools and materials that all cars, all objects or all weapons share (weapons also use those of the cars).
- An id is the name of the folder (small letters and digits). It is used everywhere, also in messages and in what the browser remembers, so it never changes. Only the zombie positions, sent 10 times a second, use the place in `ZOMBIES` instead, to save data.
- `client/graphics/models.ts` finds every `model.ts` by the name of its folder. That works only in the build. So nothing that a test loads may import it, and `mesh.ts` may not either, because the models import `mesh.ts`.
- `test/parts.test.ts` fails if something is incomplete, not in its list or shares an id, and if the server would load drawing code. Beginners read its messages: keep them clear.
- All zombies share one body and its movements (`client/graphics/undead.ts`). The first type in the list has no share: it is all the rest.
- Where objects stand is in `scatter()` in `shared/world.ts`. It is one chain of random numbers, so something new goes at the very end, with random numbers of its own. Otherwise the whole island changes.
- **Weapons:** a mode chooses one for all cars. To add one: a folder with `info.ts` (all numbers) and `model.ts` (what stands on the roof, and the gun itself, each plain and detailed), and one line in `weapons/list.ts`. Every step is in `CONTRIBUTING.md`.

**`modes/`**: one file for each mode with its rules, and `list.ts`, which explains them. The host's choice is in `round.mode` and `round.mins`: `choose()` in `server/rounds.ts` checks it and tells everyone at once.

**`shared/`**, for the browser and the server:
- `world.ts`: the island, made from a fixed seed, so server and players all get the same map. Ground height for physics and drawing comes from the same grid. Changing it moves roads, props and spawn points for everyone.
- `car.ts`: car physics at a fixed 120 steps a second. Tuning numbers are at the top (`FEEL`, see "Driving and drifting").
- `protocol.ts`: every message between browser and server.
- `zombies.ts`: the rules for hits and grabbing. The numbers of each type are in `zombies/`.
- `weak.ts`: how much worse a damaged car drives.
- `gun.ts`: fire rate, magazine, reloading and spread. `bullets.ts`: what stops a bullet, and which part of a zombie it hits.

**`server/`**: `index.ts` only connects the parts: what a message does, and what happens 20 times a second (all cars 20 times, nearby zombies 10 times). `web.ts`: the page and the port. `rooms.ts`: joining, dropping out, coming back, the host. `rounds.ts`: the host's choice, countdown, timer, kills, winner. `checks.ts`: is this position possible? `horde.ts`: what zombies do: hiding places, chasing, grabbing, dodging, hits. `attacks.ts`: when they attack together, whom, and from where. `guns.ts`: every shot. `crates.ts`: where the ammo crates stand. `damage.ts`: the health of the cars, wrecks and new cars.

**`client/`**: `main.ts` only makes the parts and connects them. `loop.ts`: what happens for every picture. `menu.ts`, `controls.ts`, `camera.ts`, `minimap.ts`, `nametags.ts`, `healthbars.ts` and `round.ts` (start panel, timer, scores, winner screen) are what their names say. `mycar.ts`: the player's own car. `drawcar.ts`: puts any car into the picture, with its dirt, damage, brake lights, smoke and sound. `wrecks.ts`: where burnt wrecks stand. `pound.ts`: how zombies hit a car. `net.ts`: the connection. `remote.ts`: a friend's car and gun, played back smoothly. `gun.ts`: my own gun: aiming and firing. `friendguns.ts`: the guns of the others. `shots.ts`: what a shot shows and hits on this screen, the same for both. `mouse.ts`, `gunhud.ts`, `drawgun.ts`, `reload.ts` and `crates.ts` belong to it. `carhealth.ts`: the health of my car on the screen. `crowd.ts`: zombies on screen: smooth playback, and dead bodies (`bodies` for Low, `dolls` with a real tumble for Medium and High). `hits.ts`: how a zombie jerks and falls. `page.ts`: two small helpers.

**`client/graphics/`**: `gl.ts` is the WebGL2 renderer, with the whole Low level.
- Medium and High: `light.ts` draws the picture (shadows, ambient occlusion, HDR, bloom, tone mapping), `shade.ts` is the shader code they all share, `air.ts` is the haze, sky, clouds and sun rays, `sea.ts` the sea, `trail.ts` draws dust, flying dirt and tyre marks, `ground.ts` is the ground and roads, `nature.ts` puts all objects together and has the grass and bushes, `paint.ts` draws the cars (paint, metal, rust, glass, lamps, dirt), `undead.ts` the zombies (body with 14 joints, movements, cloth and skin, dark patches on the ground).
- Tools: `mesh.ts` builds simple models, and has the simple ground and the simple zombie. `shape.ts` builds detailed models. `leaves.ts` paints branches and grass, `surfaces.ts` makes the textures, `bake.ts` works out what never changes (hill shadows, dark ground around trees and houses, smooth slopes, distance to the roads), `cull.ts` leaves out what is not in view (Low too).
- `tune.ts` chooses the level. `dust.ts`: where every bit of dust, dirt and smoke is, for all levels, also the flash of a gun, shells and what a bullet throws up. `pieces.ts`: guns, crates and tracers. `harm.ts`: how damage looks.

**`client/sound/`**: see "Sounds" above.

**`test/`**: `stage.ts` is the pretend server and hidden Chrome behind `shots.ts`, `timings.ts` and `sounds.ts`. `bot.ts` is a simulated player that drives and hunts, and in Battlefield aims, shoots, reloads and gets crates. `battle.test.ts` plays a full round of Battlefield with four of them. `gun.test.ts` tests the gun and tries to cheat. `damage.test.ts` tests the health of the cars, `weak.test.ts` how a damaged one drives, `harm.test.ts` how it looks, `wreck.test.ts` a wreck and the new car on the built server. `friends.test.ts` tests who gets the kill, assists, and what is seen of friends' guns. `look.test.ts` tests how zombies jerk and fall, what bullets throw up, and the reloading. `load.ts` measures the server and the data in a real round with 6 simulated players: `npx tsx test/load.ts battlefield 45`, `STILL=1` is the worst case, `QUIET=1` without shooting, `AT=` an address measures a server that is already running, from outside. `meter.mjs` belongs to it. `balance.ts` plays full rounds and shows how long cars last. `ZC_ROUND_SECONDS=25` makes rounds short and `ZC_ZOMBIES=3` makes them crowded, for tests only.

## Decisions to know about
- **Each browser simulates its own car** and the server checks that it is plausible. This keeps steering instant and the free server light. Zombies and scores are decided by the server, so nobody can fake kills. Damage should be too.
- **Other cars are shown 110 ms in the past** so they move smoothly.
- **Hits are judged as the player saw them.** Zombies are shown 180 ms in the past; each position message says which moment was on screen (`seen`), and the server checks the hit against that moment, up to 700 ms back. The browser shows the crush at once and the server confirms the kill. The gun works the same way.
- **Players only hear about zombies within 150 m.** Saves data and stops cheating with a zombie map.
- **Dropping out keeps your kills** until the round ends, through a random key per browser tab.
- **Crashes use the other car's fastest recent speed** (`hitV`). Without it, the car being hit barely moves. Keep this when adding ramming damage.
- **Graphics and physics are our own code.** The plan was Three.js and Rapier, but packages could not be installed where stage 1 was built. If the owner wants those libraries, switch before adding zombies.
- **Port 5757, not 3000.** On the owner's PC localhost:3000 gave an empty response. The suspected cause, not confirmed, is Docker or WSL using that port. The game skips to the next free port.

## Hosting
Live since 30 December 2026: https://zombie-crush.onrender.com (Render, free plan, Singapore, set in `render.yaml`). From the owner's PC the delay is about 77 ms there and back, and six simulated players ran without gaps or corrections. Code: https://github.com/RazanTandan/ZombieCrush (public). A push to `main` normally makes Render rebuild and restart, which ends every running round, so don't push while people play. It sleeps after 15 quiet minutes and takes about a minute to wake. If it lags too much, use the owner's PC with a Cloudflare Quick Tunnel. Steps are in `README.md`.

## Not tested yet
A round with real people, and players joining Render from other homes.
