# Release 2 QA audit: a first-time facilitator runs a full retro

Run on 15 December 2026 against `fa38b63` (origin/main) with `npm run dev:all` and headless Chromium on SwiftShader. Room 1: a facilitator and two players at 1440 by 900, one full retro from join to close. Room 2: a facilitator at 1280 by 720, a phone player at 390 by 844 and a third player, for the export round trip, a colour clash, a small reveal batch, timer expiry and skipping the reveal. Every facilitator action went through the dock or the board, never `window.__retro.dispatch`. No page or console errors in any tab. Frame rate and walk timing are not judged (software GL).

Each finding names the ticket that closes it. Measured means seen in the run; inferred means reasoned from what was seen.

## Defects

| # | Severity | Finding | Repro | Ticket |
|---|---|---|---|---|
| 1 | major | The dock forgets everything typed when the board opens or closes (previous-actions paste, export header, unsaved purpose and icebreaker, minutes), because `Board.tsx` mounts `<Dock>` in two branches. Saved purpose and icebreaker are never shown back. | Type in the signposts paste box with the board open, close the board. | T64 |
| 2 | major | The wrap-up export cannot be pasted into the next retro's signposts box ("more than three fields"); its header and next-facilitator lines would be read as actions. Notes table rows fail the same way. | Copy the export, open a new room, paste it into Signposts. | T63, T80 |
| 3 | major | Advance goes from Gather to Cluster to Vote with every card still face down, no warning, and Vote has nothing to vote on. | Two players write a card each; the facilitator presses Advance twice. | T62, T64 |
| 4 | major | Finish retro is irreversible and has no confirm. | Click Finish retro in Agree actions. | T64 |
| 5 | major | Back to a phase has no confirm; from Vote it ends the running topic, marks it Discussed and resets the phase timer. | Start a topic, click Back, then Advance. | T64, T66 |
| 6 | major | At 1280 by 720 the facilitator link sits below the fold under Join, and no screen shows it or the player link after joining. | Open the bare URL at 1280 by 720. | T65 |
| 7 | minor | At 0:00 the timer shows no time's-up state; the phase timer never starts by itself (the 20 minute vote phase stayed idle through three topics); Set stops a running timer. | Set 1 minute, Start, wait. | T66 |
| 8 | minor | 3D name tags (drei `Html`) draw over the board and dock and intermittently catch clicks. | Open the board with another player in view. | T66 |
| 9 | major (inferred) | Before reveal-authors, only the writer's own revealed cards keep Edit and Delete, so a shared board shows whose cards are whose (D5). | Reveal in Gather, look at the facilitator's board. | T81 |
| 10 | minor | After reveal-authors, cluster cards lose their initials. | Reveal authors in Gather, advance to Cluster. | T66 |
| 11 | minor | A pasted due that is not a date ("next sprint") shows on the signpost, then is dropped when carried forward. | Paste `Rotate on-call fairly \| Dana \| next sprint`, mark it still relevant. | T63 |
| 12 | minor | The reveal button states a count up to 30 seconds stale as fact; Reveal anyway and the small-batch warning show with nothing pending. | Write 8 cards across three players, read the dock at once. | T66 |
| 13 | minor | A clarify nudge survives every phase change into Retro finished and covers the board header. | Ask to clarify in Cluster, never dismiss. | T66 |
| 14 | minor | Reclaiming from another browser adds a duplicate player; the old one silently loses the dock and stays in owner lists and the spin. | Open the facilitator link in a fresh browser and join. | T65 |
| 15 | minor | The closed screen tells the facilitator to ask the facilitator for a new link; a late joiner fills the whole join form before learning the room is closed. | Close the room, open the player link in a new browser. | T66 |
| 16 | minor | Agree actions shows a disabled Last phase where Finish should be; Finish is further down the dock. | Reach Agree actions. | T64 |
| 17 | minor | Escape while typing on the board takes two presses to leave it. | Focus a card box, press Escape. | T66 |
| 18 | minor | README promises a parking cave and design.md a voice balance indicator; neither exists. | Search `src` for them. | T57 |
| 19 | cosmetic | Theme names truncate; the owner select touches the date field; the review intro touches the board header; every player spawns on one spot. | Visible in the run. | T66 |
| 20 | cosmetic | On a phone the phase strip runs off the right edge and the HUD and board header take about 45% of the screen. | 390 by 844, open the board. | T66 |

## Player friction

- Phones cannot walk (no touch controls); the board button works, so phone players take part through the board. Not planned for Release 2; the player guide (T75) says so.
- No facilitator marker on name tags (T66). Taken colours show only after Join fails (T66).
- The paused timer freezes with no label (T66). Clarify requests cannot be answered in the tool (noted for a later release).
- Grabbing and egg weapons are on by default and their switches sit at the bottom of the dock (T55, T67).
- The world's metaphors (pebbles, plant flag, the crystal, Project) are never explained (T76).

## Assumptions an outside team would trip on

- The 60 minute agenda (5, 5, 10, 10, 20, 10) is hard-coded and credited to one team's facilitation guide (T63, T57).
- Vote rules are fixed: 3 pebbles, top 3 themes, ties up to 5 topics, 6 minute topics, 2 minute extensions (T63).
- Two vocabularies: the phase strip says Set the context; the dock says Campfire, Signposts, Wrap-up (T64).
- The paste placeholder carries a past date, and the paste format does not match the export (T57, T63).
- "Be candid and kind." is hard-coded under every purpose (T63).
- Nothing persists between retros, and the room's time limit is never shown (T75 explains it; carrying actions forward is T63's paste).
