# The world reflects retro state

Backend: either. Passes on SwiftShader and on Metal (`--gpu`).

The island is a second view of each player's projected view. Every station says when it opens; the one for the current phase offers "Press E" and opens the board on that phase. Cards are cubes at their column's monolith (face down until revealed, column coloured after), themes are towers as tall as their card count, votes are pebbles on the towers (only your own until voting closes, then every tower's full tally drops in at once), the current topic has a brazier that burns down with its timebox, and actions are flags around the summit, furled while they are drafts. A tall beam marks the current stop from anywhere, and a gather plays a horn and closes an iris over the jump.

## Sub-features

- `closed` at every station whose phase is not current, `[data-station-prompt]` reads "Opens in <phase name>" and E leaves the board closed.
- `open` at the current phase's station the prompt reads "Press E: <phase name>", and E opens the board on that phase.
- `blocks` the face-down block count is the view's per-column pending counts plus the viewer's own drafts; only the viewer's own drafts carry an id (their DraftId), other players' blocks carry none; revealed cards outside a theme are cubes at the monolith.
- `aim` walking up to a revealed cube and looking at it sets the crosshair aim to `{ kind: 'card', id }` with a revealed card's id.
- `towers` one stack per theme, each stack holding exactly that theme's cards, at the stacking ground before voting and at the ridge from voting on.
- `pebbles` while voting is open each player's world holds only their own pebbles; at close every world holds every tally.
- `brazier` a lit brazier exactly while a topic runs, burning at 1 for a fresh topic.
- `flags` one flag per action or experiment, an experiment's in its own cloth and a draft's furled (T93), and one lantern per planted insight (T90).
- `beacon` the beam stands at the current phase's stop.
- `gather` a gather plays its iris and counts a teleport in every world, and plays a horn for a player who has made a gesture.
- `no-leaks` the reflections frame checks: no other player's card text before its reveal, no author field, no player id inside a card, no mood fields beyond the open shape.

## How to get to it (user POV)

- Join a room. Walk to any trail stop; a prompt near the bottom of the screen says whether that station is open.
- The facilitator advances phases and presses "Gather everyone" in the command bar's drawer; everyone hears a horn and lands at the current stop.
- Cards, themes, votes, topics and actions come from the board panels (or, until those exist, the dev hook) and appear on the island.

## Driving it with verify.mjs

Preconditions: none; the script launches `dev:all`. No `--url` mode, because `window.__retro` and `window.__world` exist only in a dev build.

- **Launch.** Run `node .claude/skills/verify/scripts/verify.mjs world-state`. Three browser contexts: A (Ana, facilitator through the link), B (Ben) and C (Cyd, the visitor).
- **Closed stations.** While the phase is "Set the context", C opens the player link with `?at=<stop>` for signs, meadow, stack, ridge and summit, joins, and must read "Opens in <phase name>"; after a locking click, E must leave `[data-board]` hidden. Screenshots `c-closed-<stop>.png`.
- **Open station.** C spawns at the fire, reads "Press E: Set the context", presses E and the board header must read "Set the context" (`c-open-fire.png`). After A advances to review, C at the fire reads "Opens in Set the context" (`c-closed-fire.png`).
- **Beacon.** After A advances to gather, every world's beacon stands at the meadow; C turns toward it from the fire (`c-beacon-from-fire.png`).
- **Blocks.** A adds two cards, B three, C one, through `window.__retro.dispatch`. Every view must count six face-down cards within one 30 second count step (other players' drafts arrive only on a stepped refresh), then every world must draw six face-down blocks. A clicks the bar's Gather everyone: B must play one iris (`window.__covers`), every world's teleport count rises, and A's horn count must be at least 1. Screenshot `a-gather-face-down.png`. A presses the bar's reveal primary: six loose cubes and no face-down blocks (`a-gather-revealed.png`). A walks to the nearest cube and looks at it; the aim must name a revealed card (`a-aim-card.png`).
- **Towers.** In cluster, A and B each create a theme from two cards and A assigns a fifth card to the first; A's stacks must be 2 and 3 cubes tall. Gather and screenshot `a-cluster-towers.png`. After advancing to vote, every stack must stand inside the ridge radius.
- **Pebbles.** A casts two pebbles on the first theme, B one on the first and two on the second. A's world holds only A's two, B's only B's three, C's none (`a-vote-open.png`, `b-vote-open.png`). A closes voting: every world holds all five (`a-vote-dropping.png` mid-drop, `a-vote-closed.png`).
- **Brazier.** A starts a topic on the first theme; every world shows a brazier, A's at a fraction above 0.95 (`a-topic-brazier.png`).
- **Flags.** In actions, A and B each plant one action and A leaves a draft; every world shows three flags, the draft's furled. Gather and screenshot `a-actions-flags.png`. A reads "Press E: Agree actions" (or the question about a flag, when the gather's random spot is beside one), presses E, and the board must open on "Agree actions" (`a-summit-board.png`).
- **World against view.** At every step above, `window.__world()` in each context must agree with that context's `window.__retro.view()`: face-down count, own draft ids, loose cube ids, stacks and pads, pebble themes, flag ids, beacon stop and brazier presence.
- **Frames.** The reflections D5 checks over every frame each context received.
- **Screenshots.** Each gathered shot must come from a frame the renderer drew (`window.__renderInfo()` over 20 draw calls and 1000 triangles, read just after the capture; the emptiest shot, the beacon from the fire, draws 36 since issue 133) and be under 20 percent near black. That is all the script asserts about the pixels: what each shot shows is visual evidence for a reader, and the state behind it is checked through the dev hooks in the steps above. An earlier test that the top band showed sky and the bottom-centre pixel did not depended on framing (a shot that kept a downward pitch shows no sky, a sand stepping stone and fogged ground fall within the sky gradient's tolerance) and had not passed since T39. A bright overlay covering the canvas, or a wrong view of a correct world, would not be caught automatically; read the shots.
- **Evidence.** `frames-a.json`, `frames-b.json`, `frames-c.json`, `errors.json` (written even when a step fails), `result.json` and the screenshots above.

## Gotchas

- Each `?at=` visit is a new page load. The first joins through the join screen; later ones rejoin from C's stored player token (T08), so C stays one player in mint.
- Under pointer lock the canvas takes every click, so the script releases the lock before each command bar click and relocks with a click before turning or pressing E. Chrome refuses a relock for about a second after a release; the relock retries.
- Two towers can line up behind each other from A's side of the ridge; `b-vote-open.png` shows them from B's side. The stack counts come from the dev hook, not the pictures.
- The gather sound (a chain yank, then the horn) only plays after a user gesture, so B, who never clicks, counts teleports but no horns.
