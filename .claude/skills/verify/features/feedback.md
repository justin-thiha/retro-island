# Feedback on every interaction

Backend: either. Passes on SwiftShader and on Metal (`--gpu`).

Everything a player does on the island answers with one short motion that everyone sees (T79): a face-down card lands in front of its column's stone, a revealed card flips, a pebble settles, a clustered card grows on its stack, a planted flag unfurls, a signpost marked done topples and one kept is heaved up the trail, and a logged mood throws a log on the fire. Each motion is worked out from the difference between two retro views, so it says nothing the view does not: other players' cards land together when the stepped count shows them, from the stone and not from their writer, and a pebble settles only for the player who dropped it (D5). A change that undoes a motion while it plays (a mark changed, a pebble taken back, a flag removed) stops it, and it never lands. Low keeps the landing, the flip and the settling. With reduced motion nothing moves, and the matching row on the board glows for a moment instead.

What comes down hard also shows a small impact from `art/motion/fx.json`: a pebble, a flag, a toppling signpost, the beach ball on its first bounce and a player someone threw. A thrown player's body is squashed and held for up to 100 ms as it lands, while the player, their camera and the poses they send go on. Every page hears the launch from the room, and shows the landing when the body it draws comes down. Cards never get an impact (D22), and Low and reduced motion show none.

## Sub-features

- `kinds` each action starts exactly its own motion on every page, all of one change on one view, and nothing else.
- `d5` other players' cards wait for the stepped count, then land at once from above their column's stone; a vote shows only to its voter, and closing the vote settles nothing.
- `close` when voting closes every pebble falls (T71) and lands with a pebble's impact on High, at most one per tower every `tallyCover.pebbles.gapMs`. A pebble dropped just before is taken over by the fall and lands once. Low falls without impacts, reduced motion does not fall.
- `reveal` the flips follow the order the server sent, column by column, the same on every page, and the last starts in time to end by `maxTotalMs`.
- `timing` every motion but the flip is over within 600 ms on the game's clock, or on the first frame after.
- `low` Low starts only `land`, `flip` and `settle`, and no particles.
- `reduced` reduced motion starts nothing, a planted flag is open at once, and the row that changed glows for about 600 ms, the voter's own theme included. With motion on only the writer's own new card glows.
- `reload` coming back in the middle of a retro plays nothing, and a ball already down shows no impact.
- `impacts` each pebble, flag and toppling post shows its own impact at its foot, in the frame it comes down, and nothing else does.
- `ball` the thrown ball shows one impact per throw where it lands, on every page, and none in the sea. A plane shows none.
- `thrown` a thrown player's landing shows one impact on every page and holds the drawn body, and a jump, a set-down, a hop off and a gather show none.
- `draws` motions add no draw calls, all five impacts at once add seven, the pools draw nothing at rest, and nothing links a shader program.

## How to get to it (user POV)

- Join a room with someone else and follow the facilitator. Stand near a station and watch it while the other person logs a mood, marks a signpost, writes and reveals cards, groups them, votes and plants a flag.
- For the glow, turn on Reduce motion in the board's settings or in the system, and watch the board.

## Driving it with verify.mjs

Preconditions: none; the script launches `dev:all`. No `--url` mode, because `window.__motions`, `window.__world` and `window.__retro` exist only in a dev build.

- **Launch.** Run `node .claude/skills/verify/scripts/verify.mjs feedback`. Four browser contexts: A (Ana, facilitator, board open, standing at the campfire), B (Ben, watching each station through the `?study=` framing), C (Cyd, on Low) and D (Dee, with the system's reduced motion on, board open).
- **Clock.** `watchFeedback` runs in each page. It times every step of GSAP's clock, logs each element that gains and loses `.answered`, and can stop the clock at an exact point of a motion. B's shots are taken with it stopped, once `window.__motions()` says the motion is that far in.
- **Actions.** Ana clicks a mood, marks two signposts, writes a card in the composer, reveals from the bar, votes and plants a flag on the board. The other cards, the theme, the votes of B, C and D and closing the vote go through `window.__retro.dispatch`. After each one, the new entries of `window.__motions().log` in A, B and C must be exactly the expected keys, B's all on one `view`; D must have none and its board must have lit exactly the matching rows.
- **D5.** Ana stands over 40 m from the meadow. She writes one card, and B's log must stay empty until B's count shows it. Straight after that step Ana and Cyd write nine each, so the next step holds all 18. B's `land` entries for it must share one `startedAt` with no delay, and with the clock stopped at their start `window.__world().faceDownAt` must put each block one block above its own column's stone. A's page must hold one `land:<draft id>` per card of hers. A late card after the reveal goes through the same wait.
- **Reveal.** With 19 cards the gaps shrink from 110 ms to 88 ms. The flips' order must be the view's `cards` order within each column in A, B and C, their delays the plan's, and the last at most 1580 ms.
- **Impacts.** `window.__impacts` lists every impact a page has shown, on GSAP's clock. After each action above, A and B must have gained exactly the ones their own motions call for, each within a frame of the motion coming down, and C and D none. A third signpost, a second pebble of B's and a second flag are taken close up, B's clock stopped 130 ms after the impact.
- **Close.** Ana's last vote and the close go out together. Every page keeps each pebble's height in every frame. In A and B each frame a pebble comes to rest in must show one impact at its foot, no pebble may go back up, and Ana's cut-short motion shows none. B's canvas is stopped 90 ms after its first impact for `b-pebbles-fall.png`, by marking the page hidden, since the fall does not run on GSAP.
- **Ball.** C grabs and throws it over its own socket, once onto land, once into the sea and once more onto land, with a plane in between so the room repeats the first throw to everyone. The impact must share its frame with the first one that draws the ball down.
- **Thrown player.** C lifts Ana four times. She is set down, wriggles off, is gathered off and is then thrown, holding W so that she walks the moment she is down. `watchFeedback` keeps what each page drew of her in every frame. Her body must stay put, squashed and tinted for 60 to 100 ms in A and B, and be untouched in C and D. In A she must have walked on meanwhile, her camera must keep its exact place from her, and each pose frame sent must be where she was in the frame that sent it. A second throw, standing still, is for the pictures.
- **Reload.** Between the vote and the actions B reloads. Its log must be empty once its frames are steady, and the flag planted next must still unfurl.
- **Draw calls.** In B, from the `?study=island` view of the whole island in the actions phase, `window.__draws` counts ten frames at rest. The app's own `play` then starts one motion of every kind on what is drawn, the clock stops 200 ms in, and ten more frames are counted. No object may take more calls in any pass than at rest, and `__renderInfo().programs` must not change. Then all five impacts go off at once and only the pools may add calls: two each for puffs and chips, which have ink, and one each for sparks, stars and rings.
- **Timing.** At the end, each non-flip motion's `endedAt - startedAt`, less the length of the frame that ended it, must be under 600 ms (a flip's under its 820). Each glow must last 600 ms, up to 100 ms and the longest frame in it late.
- **Evidence.** One shot per kind in the middle of its motion (`b-catch.png`, `b-topple.png`, `b-carry.png`, `b-land.png`, `b-flip.png`, `b-grow.png`, `b-settle.png`, `b-unfurl.png`), `b-every-kind.png`, one per impact (`b-impactPebble.png`, `b-impactFlag.png`, `b-impactSignpost.png`, `b-impactBall.png`, `b-impactPlayer.png`, and `b-impactPlayer-frozen.png` in the hold) to set beside `art/motion/renders/effects.png`, `b-every-impact.png`, `draws.json`, `freeze.json` (each page's frames round the thrown landing), `errors.json` and `result.json` (each step's keys, where the landings start, each page's motions, clock steps and glows, and the longest frame).

## Gotchas

- Waiting for a motion by polling can miss it: one frame longer than what is left of it goes from before the wait's point to after the end. SwiftShader does that on most motions. Stop the clock at the point instead.
- `?study=` is read when the island redraws, so the script changes it with `history.replaceState` and then sets the icebreaker, which changes the view and starts no motion. Name tags are placed for the player's own camera and look out of place in these shots.
- Pending counts step every 30 seconds and at each reveal, so the three landings can each take that long.
- Eyelids and clouds add and drop draw calls by themselves, so the draw calls are compared object by object, each at its most over ten frames. Chimney smoke changes its puffs every frame and is left out.
- Every kind at once never happens in a retro. That step calls `play` with the keys of things already drawn, so it proves the drawing, not what starts it.
- `?study=x,y,z,tx,ty,tz` looks from one point at another, for the close-ups.
- A page shows the hold for one frame at the least, so with frames over 100 ms it lasts as long as that frame.
- A Mac that sleeps during a run stops the browsers, and the run then fails waiting for something. Look for a sleep in `pmset -g log` first.
- Four players are in the room. Draw calls with twelve are not part of this feature.
- A gather puts each player at random within 4 m of the stop. C lifts from 6 m at most, and with throwing players on, a jump that comes down on a head climbs it. The check gathers again until A is clear of the others and near C.
