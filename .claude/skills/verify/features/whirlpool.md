# Whirlpool exit

Backend: either. Passes on SwiftShader and on Metal (`--gpu`).

A low-poly whirlpool turns in the deep water nearest the summit stop (`src/world/whirlpool.ts` finds the spot; its look is `art/island/look.json` `whirlpool`). It is always drawn and always turning, and the sea has a hole where it sits. It only acts once the sea opens (the actions phase and done, `src/retro/sea.ts`). Near it, `[data-whirlpool-prompt]` reads "The whirlpool opens once the retro reaches the summit" before then, and "The whirlpool: swim into it to leave the retro" after, with `data-whirlpool-open` `false` or `true`.

In the open sea a swimmer stroking toward its centre is pulled in faster than their own stroke; one adrift or swimming away is eased back out to the rim; a body in the air over it (thrown, knocked or jumping) is blown back out, so nobody is ended by someone else. Reaching the core under your own stroke starts the dive: `window.__player.mode()` reads `diving` while the body spirals to the centre and sinks over 1.6 s, the view spins, and the fade closes. Then the client closes its room socket (the leave every other client sees as `left`), tries `window.close()`, which browsers refuse for a tab a script did not open, and shows `[data-dived-screen]`: "You dived into the whirlpool." and "Your session has ended.", with `[data-rejoin]` to join again as the same player. A facilitator's dive ends only their session; the room carries on and the secret link brings the command bar back.

## Sub-features

- `closed-prompt` before the summit phase the prompt shows the closed line, on dry land short of the water.
- `open-prompt` after the facilitator advances to actions, the same spot shows the open line.
- `dive` holding W into the whirlpool reaches `diving` within the core, then the dived screen replaces the island; no frame on the way is `respawning`.
- `leave` the other player's client records a `left` event for the diver, stops drawing them, and the view marks them not present.
- `rejoin` `[data-rejoin]` puts the diver back on the island as the same player id, and the other client draws them again.
- `facilitator` the facilitator dives too; the other player keeps an open room in the actions phase; a new tab on the facilitator link rejoins as the same player with the command bar.
- `no-knock-in` is unit-tested in `src/world/player/controller.test.ts` (a thrown body over the whirlpool is blown out and lands outside the core; an idle swimmer inside drifts out), because no client can throw a player on this branch.

## How to get to it (user POV)

- From the summit, walk down the slope toward the sea on the side facing the whirlpool. Once the retro reaches "Agree actions", swim into its middle.

## Driving it with verify.mjs

- **Launch.** Run `node .claude/skills/verify/scripts/verify.mjs whirlpool`. Ben creates the room and facilitates in sky through the facilitator link; Ana joins in coral. Both reload with `?at=summit`.
- **Closed.** Ana faces `window.__whirlpool()` and walks toward it until the prompt appears: `a-prompt-closed.png`.
- **Open.** Ben dispatches five `phase/advance` events; Ana's prompt turns open: `a-prompt-open.png`.
- **Dive.** Ana holds W at the centre, re-aiming each leg, until `[data-dived-screen]` shows. `a-diving.png` is caught on the first `diving` frame; `a-dived.png` is the end screen; `f-after-a-dived.png` is Ben's view after she left.
- **Rejoin.** Ana clicks `[data-rejoin]`; both clients see her again.
- **Facilitator.** Ben dives (`f-dived.png`); Ana's room carries on; a new tab on the facilitator link shows the command bar (`f-secret-link.png`).
- **Evidence.** `result.json` with the whirlpool, each dive's legs, seconds and modes seen, the prompts, the dived text and the room state after each dive.

## Gotchas

- `room.close()` removes `window.__room` and `window.__retro` from the diver's page, so the leave is read off the other page's `window.__room.events()`.
- Under load the spin-down can last only a few drawn frames; the `diving` screenshot is taken on the first one the page draws.
