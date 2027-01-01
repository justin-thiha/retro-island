# Wrap-up confidence votes and rating

Backend: gpu. Passes on Metal (`--gpu`). On SwiftShader four 1280 by 720 pages starve each other, and a page did not draw its gather to the summit within 8 s; it has not been seen to pass there. Explained failure: `at the summit`.

In Agree actions everyone can answer two questions from 1 to 5: how sure they are that each planted action happens, and how worthwhile the retro was (T84). In the world a player stands at an action's flag, holds up a small flag and presses a number key, and steps onto one of five stones for the rating. The board has five buttons for each: the votes hang on each flag's pole and the rating is the scene's tray. No one else can see a number: a held flag is blank on every other screen, and each browser numbers the stones in its own order. The facilitator closes each read, or finishing does, and only then does an average show, with three answers or more (D5).

## Sub-features

- `stones` every page numbers the five stones, and the pages do not all share one order.
- `draft` (T93) C stands at a draft's furled flag and gets no question and no flag in hand.
- `flag` A and B stand at a flag holding a blank flag; a number key votes and puts the number on their own flag, and A's second key replaces the first.
- `blank` D sees A and B holding flags, listed by `heldFlags.others`, and holds none in the middle of the summit.
- `in hand` (issue #109) in third person the flag's grip is within 0.03 m of the right mitten, read from the arm's bone, and the cloth hangs over 0.8 m above it, out on the body's right: A's on A's page with the number still on it and facing the camera from behind and from the side, and A's and B's on D's page.
- `hands full` A carries the beach ball to the flag and has no flag on their page or D's; dropping the ball brings it back.
- `step` B stands on their stone 5 and it becomes their rating; the stone changes colour and the prompt says so.
- `board` A, B and C answer with the buttons, and the pressed one follows the view.
- `open` before the close D's view says three people answered each, and holds nothing else; no board shows a total; a player's close is refused.
- `close` A closes both from the drawer. Every view holds the same totals, the action with two answers reads "too few answers", a late rating is refused, and the stones and held flags are gone.
- `out` Copy summary and the downloaded notes both hold the two reads.
- `no-leaks` in every frame every page received: no total before the close, no raw score or vote list, no player id in either read, no `mine` its owner did not give, and no author field, card holding a player id or mood value.

## How to get to it (user POV)

- Reach Agree actions with one or more planted flags. Walk up to a flag and press 1 to 5, or stand on a stone at the edge of the summit for a moment. Or open the board with Tab and use the buttons.
- The facilitator opens More on the command bar and presses Close confidence votes and Close the rating.

## Driving it with verify.mjs

Preconditions: none; the script launches `dev:all`. No `--url` mode, because `window.__retro` exists only in a dev build.

- **Launch.** `node .claude/skills/verify/scripts/verify.mjs wrap-up-votes --gpu`. Four contexts: A (Ana, coral, facilitator, clipboard granted), B (Ben, sky), C (Cyd, mint) and D (Dee, lilac), who answers nothing. A advances to actions, B plants two actions, and A gathers everyone.
- **Draft.** B adds a draft, C walks to it (`c-at-draft.png`), and B removes it.
- **World.** A presses 5 then 2 and B presses 5 at the first flag (`a-flag-in-hand.png`, `a-flag-orbit.png`, `b-flag-in-hand.png`, `d-sees-flags.png`), with `a-flag-from-behind.png`, `a-flag-from-the-side.png` and `d-sees-flags-bare.png` showing the canvas alone. A fetches the ball and comes back (`d-sees-ball.png`), then drops it. B walks onto their stone 5 (`b-on-stone.png`).
- **Board.** C gives the first action 4 and the retro 1 then 3; A gives the second action 3 and the retro 4; B gives the second action 1 (`c-board-open.png`).
- **Close.** `a-bar-close.png`, then `d-board-closed.png`: 3.7 of 5, too few answers, and 4.0 of 5.
- **Evidence.** `frames-a.json` to `frames-d.json`, `result.json`, the downloaded notes and the screenshots.

## Gotchas

- Gathering scatters players over the summit, so one can land beside a flag and hold one up at once.
- Walking to a stone may cross others. Only standing still for 0.6 s counts, and the last stone wins, so read the rating after arriving.
- A player who was carried, thrown or put on a stone has to step off and back on before it counts.
