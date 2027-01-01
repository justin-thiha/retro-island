# Command bar and secret link

Backend: gpu. Under SwiftShader three 1280 by 720 pages starve page A after the reclaim and gather: on the facilitator dock this bar replaced, A drew about 2 frames a second and took about 700 ms to answer an evaluate, so Playwright's click on the dock timed out waiting for the page (measured at a machine load of 12). On Metal it runs at full rate and passes. Every bar click goes through `barPress`, which on a timeout fails with the control's state, the bar's commands and the page's frame rate. Explained failure: `clicking the command bar's`. Under `verify.mjs all` a SwiftShader failure with that message is `explained`; any other failure is a `fail`.

Creating a room shows a separate facilitator link, and More shows it again (T65, `reclaim.md`). Whoever opens it gets the command bar (T64): one strip along the bottom of the island with the phase, the one timer, a room count, the phase's primary action, Next and More. More opens a drawer with the line to say, the room checks and the room tools (Back, People, Set timer, Gather everyone, Edit setup, Extras, Facilitator link, Reveal authors, Close room). Anything that cannot be undone, and moving on before the room is ready, asks first in a confirm above the strip. Everyone else gets no bar at all, and the room server rejects every facilitator message from them. The bar is mounted once, outside the board, so text typed into it survives the board opening and closing.

## Sub-features

- `create` an empty hash mints a room, the join screen shows the facilitator link with a copy button, and the address bar holds only the player link.
- `claim` opening the facilitator link stores the token, swaps the address bar to the player link, and makes that player facilitator after join.
- `bar-only-facilitator` `[data-command-bar]` exists only for the facilitator; the strip names the phase `1. Set the context`.
- `one-timer` the facilitator sees exactly one `[role=timer]`, the bar's, on the island and with the board open, and none in the HUD; players keep `[data-hud] [data-timer]`. While a topic runs the bar's timer is the topic's (`data-timer-of="topic"`, no pause), the board's banner shows no clock for the facilitator, and players keep the banner clock.
- `server-rejects` every facilitator message sent by hand from a player (eleven events, gather, and a claim with a wrong token) gets a `reject` with `not-facilitator`, and the facilitator's view does not change.
- `drawer` More opens `[data-more]` with a say line, the context checks `purpose` and `moods`, and the room tools; the first phase offers no Back.
- `typed-text-survives` a minutes value typed into Set timer, and a header typed into the Finish confirm, both read back unchanged after the board opens with Tab and closes with Escape.
- `handover` People, then Hand over, moves the role and the bar; the new facilitator presses Next, which asks once because a mood is missing.
- `reclaim` reopening the facilitator link in the browser that joined through it takes the role back from whoever holds it, as the same player. Another browser is `reclaim.md`.
- `gather` Gather everyone sends every connection one `teleport` to the current phase's stop and every body lands within its radius.
- `remove` People, then Remove, raises `removePlayer` naming the player; yes sends `refused removed` to them, their socket closes without reconnecting, and they leave every other view and roster.
- `ready-advance` review with nothing pasted is ready: the ready toast shows, the station prompt sits clear above it, and Next moves on without asking.
- `refused-reveal` (T66) with nothing waiting the reveal primary is refused, the HUD reads "A batch needs at least 3 cards from 2 people." and the bar asks nothing. With one card counted it is refused the same way, without moving the board body, and the bar asks `revealAnyway`; Wait for more reveals nothing.
- `as-of` (T66) the count in the strip says "as of hh:mm:ss", the time of the view's `pendingAt`, because other players' cards are counted every 30 seconds. Over every frame `pendingAt` is null outside gather and cluster, moves only a whole step on or with a reveal, and matches between pages; the parked `timers` never leave the room.
- `extend` `+1` adds a minute to the phase timer and Set timer then opens on the new length.
- `advance-not-ready` Next in gather with cards face down raises one `advanceNotReady` confirm reading "Cards are still face down. Move on anyway?"; Stay keeps the phase and leaves no confirm.
- `reveal` a full batch reveals through the primary without asking, and the slot then reads "✓ Cards revealed: 3".
- `back-during-topic` Back while a topic runs raises one `back` confirm that says the topic stays on for the return (T66); Stay keeps the phase and the topic.
- `finish-slot` in Agree actions `[data-command="finish"]` sits where Next would be and there is no Next; Finish asks once, and yes finishes with the typed header.
- `done` the strip holds Download notes, Reopen and Close room, fits 1280 by 720, with no timer and no Next.
- `fits` the strip sits inside the viewport with no horizontal overflow at 1280x720 (island, board open, Agree actions) and at 390x844 with the board open.
- `no-leaks` no received frame holds the token, its hash, a player token, an author field, a player ID inside a card, or another player's mood.

## How to get to it (user POV)

- Open the app with no room in the address. Copy the facilitator link from the join screen, open it, and join. Share the player link.
- The strip sits at the bottom of the island whether the board is open or not. More opens the drawer above it.

## Driving it with verify.mjs

Preconditions: none; the script launches `dev:all`. There is no `--url` mode, because `window.__room.sendRaw` and `window.__retro` exist only in a dev build.

- **Launch.** Run `node .claude/skills/verify/scripts/verify.mjs command-bar`. Three browser contexts, A, B and C, at 1280x720.
- **Join.** As before T64: A creates the room, opens the facilitator link and joins as `Ana`; B (`Ben`) and C (`Cyd`) join through the player link. `[data-command-bar]` must exist in A and be absent in B and C, and `[data-command-phase]` must read `1. Set the context`. B and C log moods.
- **Timers.** A must show one visible `[role=timer]` (the bar's) with the board closed and open, and no `[data-hud] [data-timer]`; B must show its HUD timer. The strip must fit at 1280x720. Screenshots `a-bar.png`, `b-no-bar.png`.
- **Server rejects.** B puts hand-built frames on its own socket with `window.__room.sendRaw(frame)`: `phase/advance`, `phase/back`, `timer/set`, `timer/extend`, `timer/pause`, `timer/resume`, `cards/reveal` with `force` false and true, `facilitator/handover`, `player/remove`, `room/close`, `gather`, and `claim` with a random token. Each reply must be a `reject` with `not-facilitator`, and A's view and view-frame count must not change (`rejections.json`).
- **Drawer.** A clicks More: the say line, `[data-run-check]` ids `purpose,moods` (both `data-ok="false"`) and the room tools must show (`a-drawer.png`). A opens Set timer, types 7 into `[data-command-field="minutes"]`, blurs it, presses Tab and Escape, reads the field back as 7, and sets it.
- **Mood check after a leave.** Dee joins, logs a mood and closes her browser while A has not logged. The moods check must read "3 of 4 logged a mood" with `data-ok="false"`: a mood stays counted after its player leaves, so everyone not removed is the total.
- **Handover.** People, then `[data-person="<B>"] [data-command="handover"]`. The bar moves to B. B presses Next; `advanceNotReady` must read "Not everyone has logged a mood (1 to go). Moving on closes the mood check. Move on anyway?", and B accepts.
- **Reclaim, gather, remove.** A reopens the facilitator link and gets the bar back. A clicks Gather everyone: B and C land at the review stop. A opens People, clicks Remove on C, and accepts `removePlayer` (its text starts "Remove Cyd? Cannot be undone").
- **Ready review.** `[data-toast="ready"]` shows, with A's `[data-station-prompt]` at the signs wholly above it (`a-ready-toast.png`); Next advances to gather without a confirm.
- **Refused reveal.** A opens the board and presses the reveal primary with no cards written: the rule shows and no confirm. B adds one card; A waits for the stepped count to hold it (up to 35 seconds), the strip must read "as of" that count's time and still fit, and A presses the primary again: `revealAnyway` must appear, the HUD `[data-rejection]` must read the rule, the board body's top must not move (`a-confirm.png`). A presses Wait for more.
- **Fit.** With the board open the strip must fit at 1280x720, then at 390x844 (`a-phone-board.png`).
- **Extend and Next.** `+1` adds a minute; Set timer opens on it. Next raises one `advanceNotReady` naming the face-down cards; Stay keeps gather.
- **Reveal.** B and A add two cards; the primary reveals without asking.
- **Topic.** A advances to cluster, B makes one theme, A advances to vote (accepting the confirm), B casts a pebble, A closes voting and starts the topic from the primary. With both boards open, A must show one timer and no banner clock and no timer toggle; B must show the banner clock. A clicks Back: one `back` confirm with "The topic on now stays on for when you return."; Stay keeps the topic.
- **Finish.** A ends the topic and advances to actions: Finish, no Next, and the strip fits. A clicks Finish, types `Notes for the team page` into `[data-confirm-field="header"]`, toggles the board with Tab and Escape, reads the header back with one confirm open, and accepts. The room's `finish.header` must match.
- **Done.** The strip must hold `downloadNotes`, `reopen` and `closeRoom` and fit the window, with no `[data-timer]` and no Next.
- **Frames.** As before T64: no token, token hash, stored player token, author field, player ID in a card, or foreign mood in any received frame.
- **Evidence.** `frames-a.json`, `frames-b.json`, `frames-c.json` (written even when a step fails), `rejections.json`, `result.json`, `a-bar.png`, `b-no-bar.png`, `a-drawer.png`, `a-confirm.png`, `a-phone-board.png`, `a-end.png`.

## Gotchas

- Typing in a bar field puts input in typing mode, where Tab moves focus instead of opening the board. The harness blurs the field first, as a click elsewhere would.
- More toggles the drawer and clears any confirm; a confirm closes the drawer. `barClick` opens More only when the target is not already in the DOM.
- Reveal anyway is not a button of its own: it is the confirm the bar raises after the room refuses an unforced reveal with `batch-too-small`, and only once it counts a waiting card. `barReveal(page, { force: true })` waits for that count first.
- A frame recorded by Playwright can trail the page's own state by a few milliseconds, so every frame check waits for the frame rather than reading once.
- `recordRaw` records every socket on the page, the Vite HMR socket included. Socket counts filter on `/parties/` in the URL.
