# Phase transitions and the gather's iris

Backend: either. Written and passing on Metal (`--gpu`).

A phase change is a beat everyone shares (T95, D22). Three get a full-screen cover of 1.14 seconds from `art/motion/fx.json`: the retro starting (the first move on from context), entering vote and the finish. The others get a banner naming the phase and one swell of the beacon. The facilitator's gather closes a house-shaped iris on each player, jumps them behind it and opens again. Nobody loses control under any of it, and the camera never moves for one. `src/world/transitions.ts` says which change gets which, for the stings too; `src/world/cover/stage.ts` says when each plays.

## Sub-features

- `cover` plays only on the start, entering vote and the finish, and the beacon, the vote's towers and the beach ball move only while the screen is wholly covered. The names over people's heads go with the world.
- `banner` shows for about 2 seconds on every other change, and in place of a cover while the board is open or when one cannot start, and the beacon swells once with it, except on Low and under reduced motion. Under a cover the phase is read out to screen readers instead.
- `control` a player walks through every change with the camera still, and typing goes on through it.
- `fade` on Low and under reduced motion a cover or an iris is a 150 ms fade.
- `late` a page that reloads or reconnects after a change sees none.
- `iris` closes on the body in the orbit view and on the middle of the screen in first person; the body jumps once, behind it, and the camera is on it in that same frame.
- `quick` stepping back and forth never starts two covers within a second, nor one before the last has ended.
- `cost` with 11 others in view a cover is one extra draw, and links no shader program.

## How to get to it (user POV)

- Stand on the island while the facilitator presses Next, Back or Finish, or Gather everyone under More.

## Driving it with verify.mjs

Preconditions: none; the script launches its own stack and joins raw sockets on its room port, so it takes no `--url`.

- **Launch.** Run `node .claude/skills/verify/scripts/verify.mjs transitions --gpu`.
- **Six screens.** Ana facilitates and types, Ben paces back and forth, Lou is on `?quality=low`, Ren has reduced motion, Bo has the board open and Cam's connection drops over the vote. Every change is made once with all of them watching.
- **Gather.** Ben is gathered from the orbit view and from first person while Ana has the timer's minutes half typed.
- **Full room.** A second room with eleven raw players measures the cost: with the cover up, the island draws no more than it does without it, before the change and after.
- **Evidence.** `context-*`, `vote-*`, `finish-*` and `iris-*` are each cover on its way in, at full cover and on its way out, named by the ms into it; `banner.png` and `banner-board.png` are the banner. `result.json` has every cover each page played.

## Gotchas

- `window.__covers` (dev only) lists each cover the page played, with its share of the screen at every frame, on the game's clock. With software GL that clock runs slow, so the check waits for a cover to end and leaves the frame-by-frame rules and the posed pictures to Metal. A page that played none has no such list.
- The pictures are taken by marking the page hidden at the chosen time, which holds the game's clock on that frame.
- A new phase shuts the command bar's own panels (`src/facilitator/actions.ts`), so Ana types through the phase changes in a field the script adds.
- The name tags are drawn over the canvas, so `[data-covered]` on the canvas's outer element hides them under a cover.
