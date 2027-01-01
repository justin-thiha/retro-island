# Celebrations

Backend: either. Passes on SwiftShader and on Metal (`--gpu`).

Four beats the whole room sees at once each get a moment under 3 seconds (T71, D22): sparks over the campfire when the mood check closes, confetti off the monoliths at a reveal (and over the board, when it is open), a cover at the ridge that shatters when voting closes and then the pebbles falling one at a time, and fireworks over the summit at the finish. They follow the public state only, never one player's mood, card or pebble (D5). `src/world/celebrations.ts` finds the beats, for the stings too.

## Sub-features

- `beats` each beat uses its own particle pools and nothing else, and is over within 3 seconds.
- `cover` the cover stands while voting is open, breaks when it closes and is then gone.
- `pebbles` on each tower they land bottom first, one after another, and every tower starts at the same moment.
- `off` with `celebrations` off, or on Low, no celebration's particle appears and the cover is simply gone, but the pebbles still fall one at a time, with the dust of their landing (T79) on High. With reduced motion they are simply there.
- `late` a page that reloads, or whose connection comes back, after a beat replays nothing and shows the finished state.
- `quiet` a mood, a card, a pebble and a phase change that is not a beat play nothing but a dropped pebble's own dust.
- `cost` with 11 other players in view each beat draws at most 2 more calls than the frame before it, and links no shader program.
- `flashes` at most 2 firework flashes in any second.
- `clock` hiding and showing the page 40 times never moves the game's clock on faster than the wall's, on Low or High.
- `board` confetti plays over an open board at a reveal, and stops when the board closes.

## How to get to it (user POV)

- Stand by the stop as the facilitator closes the mood check, reveals the cards, closes voting or finishes.
- The facilitator switches them off under More, Extras, Celebrations.

## Driving it with verify.mjs

Preconditions: none; the script launches its own stack. It joins eleven raw sockets on the room port, so it takes no `--url`.

- **Launch.** Run `node .claude/skills/verify/scripts/verify.mjs celebrations --gpu`.
- **Alone.** Ana plays a retro through with nobody else in the room, so only the load can have linked the shaders each effect needs.
- **Four screens.** Ana (High, facilitator), Lou (`?quality=low`), Ren (reduced motion) and Cam share a room. Ana plays a retro through the four beats. Cam's connection is cut before voting closes and comes back after, then Cam reloads after the vote and after the finish.
- **Off.** A second room has Celebrations off. It goes back on for the board's confetti only.
- **Full room.** A third room has eleven raw players in front of the camera at each stop, and `window.__draws()` logs whole frames before and through each beat.
- **Evidence.** `<beat>-<ms>.png` is the frame at that many milliseconds into the beat on the game's own clock, `off-*` the same with celebrations off, `crowd-*` with the full room, `votes-before.png` the cover standing, `votes-low-after.png` Low after the close and `board-reveal.png` the board. `result.json` has every reading.

## Gotchas

- All times are read off GSAP's global timeline, which sums the frames drawn. A slow renderer stretches a beat on the wall, not on this clock.
- To shoot the middle of an effect the script marks the page hidden at the chosen time, which stops the canvas on that frame, then shows it again.
- Hiding the page can leave one frame behind, which R3F hands the page's age in milliseconds as its delta. `src/world/motion/frameSeconds.ts` counts that frame as no time at all.
- Whether the pebbles land in order is read off their heights in every frame, not off a gap in milliseconds: a slow renderer can land two within one frame's time.
- The standing cover already costs 3 calls (scene, shadow, ink) and its chunks replace it like for like, so the break's extra calls are its dust. The pebbles' landings (T79) share that pool and add their chips, two calls counted apart. Against an island with no cover at all, the break is 5.
- The finish links two programs that are not an effect's: the printed notes and their cloud, which mount then. The check lets those two through by name.
- SwiftShader can hold one frame for longer than a whole effect. There an effect is owed only where a frame fell inside its time in `fx.json`, and each must be seen in at least one of the three passes (alone, four screens, full room). On Metal every pass must show every effect.
- A Mac with its lid shut sleeps through most of a run and fails it with a timeout.
- Medium's halved counts are covered by the unit tests in `src/world/fx/burst.test.ts`, not here.
