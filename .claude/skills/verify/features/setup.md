# Facilitator setup

The facilitator prepares the retro before anyone walks the trail (D16, T63). Setup opens over the island on the load that created the room, once the facilitator has joined, and the command bar's Edit setup reopens it. Its steps are purpose and icebreaker (with the format picker, which `formats.md` covers), last retro's actions, agenda and timings (a 45, 60 or 90 minute preset plus the vote rules), the room's extras (T67) and the invite; every step is optional, and Open the island closes it. While setup is open the HUD and the command bar step aside for its waiting line, which counts the players present.

Backend: either. Passes on SwiftShader and on Metal (`--gpu`).

## Sub-features

- `join-screen` on the creating load (T65) the whole facilitator link section and Join are inside 1280x720, the link above Join, and Join is disabled until `[data-link-saved]` is ticked. At 390x844 and at 1280x420 nothing spills sideways and Join can be scrolled to.
- `opens` the creating load shows `[data-setup]` on step 0 with empty fields; no other load opens it, and no player ever sees it.
- `texts` the purpose and the shuffled icebreaker reach every player's view when Next leaves the step; a second Shuffle offers a different question.
- `paste` the tool's own Copy actions for Miro, pasted as it is, counts three signposts and puts up three, with its heading and `Next facilitator` rows dropped and a `next sprint` due kept as text.
- `preset` the 45 minute preset changes the plan, the idle context timer and every HUD clock to 4:00; the review timer later starts at the plan's 4 minutes.
- `rules` Pebbles each set to 4 reaches every view as `rules.pebbles` 4 and `you.pebblesLeft` 4; an invalid draft (most on one theme above pebbles each) disables Next, Back and the other steps, shows the invalid line and never reaches the room.
- `keyboard` while setup is up the input mode is `setup`: Tab and Shift+Tab stay inside it, from the body too, and Escape opens no board under it. Edit setup from the open board replaces the board. Open the island gives explore back, so Tab opens the board.
- `rules-locked` after a pebble and a step back from the vote, the view's `rulesOpen` is false and setup shows the rule fields disabled at the room's values with the locked line; a preset click leaves them locked.
- `extras` the Extras step shows six switches, one button per extra with `data-extra`, `data-on` and `aria-pressed` at the room's set (throw players off, the rest on) and the hint line; a click switches that extra for the whole room at once, as the command bar's Extras panel does.
- `invite` the invite shows the player link and the facilitator link of the creating load.
- `reopen` Edit setup reopens on step 0 with the room's current purpose, icebreaker and signposts; a changed paste over signposts that are up raises the replace confirm, whose Keep them leaves the trail as it was and puts those signposts back in the paste box.
- `back-next` Back then Next over a paste that matches the signposts up (just put up, kept, or replaced) asks nothing and keeps the paste box.
- `skip` a second room whose facilitator presses Next on every step and opens the island keeps every default, and its review board reads "Nothing to review: no actions were pasted at setup."
- `frames` every view frame carries `plan.minutes` (six whole numbers) and `rules` (four whole numbers), no facilitator token, and no card leak.

## How to get to it (user POV)

- Open the app with no room in the address bar. The room is created, the join screen shows the facilitator link, and once it is ticked as saved, Join lands on the island with setup open.
- Fill in what you want, or press Next through each step, then Open the island.
- Later, open More in the command bar and press Edit setup.

## Driving it with verify.mjs

Preconditions: none; the script launches `dev:all`. No `--url` mode, because `window.__retro` exists only in a dev build.

- **Launch.** Run `node .claude/skills/verify/scripts/verify.mjs setup`. Three browser contexts: A creates a room and keeps that load, B joins it as a player, C creates a second room.
- **Join screen.** Before joining, A's name is filled in and Join must still be disabled; the link section and Join must fit as above (`join-before-tick.png`, `join-after-tick.png`, `join-phone.png`, `join-short.png`).
- **Open.** A joins as Ana in coral with `joinIsland(..., { keepSetup: true })`; `[data-setup]` must appear at step 0 with empty `[data-setup-field="purpose"]` and `icebreaker`. B joins through the player link; B must have no `[data-setup]`, and A's `[data-setup-waiting]` must read `Waiting for the team · 2 here`.
- **Keyboard.** `window.__input().mode` must be `setup`. With focus blurred to the body, 12 presses of Tab and Shift+Tab must keep focus inside `[data-setup]`, and Escape must leave `[data-board]` hidden and setup open.
- **Step 1.** A fills the purpose and clicks `[data-setup-action="shuffle"]` twice; the field must end with `?` and change on the second press. Screenshot `setup-1-purpose.png`. Next; B's view must hold both texts.
- **Step 2.** A fills `[data-setup-field="previous"]` with the Miro actions grid (tab-separated: heading, three rows, `Next facilitator` and `Ana`); `[data-setup-count]` must read 3. Screenshot `setup-2-actions.png`. Next; B's view must hold the three signposts with `next sprint` as the first due. Back must show the grid unchanged, and Next must reach step 3 with no `[data-setup-confirm]`.
- **Step 3.** B's timer must start at 5 minutes. A clicks `[data-setup-preset="45"]`; B's view must show the 45 plan with an idle 4 minute timer, B's HUD `[data-timer]` must read `4:00`, the preset must be pressed and `[data-setup-timeline]` must read `4,4,8,7,14,8`. A sets `[data-setup-field="pebbles"]` to 4 and blurs it; B's rules and pebbles left must read 4. Screenshot `setup-3-agenda.png`. A fills Most on one theme with 9 and blurs it: `[data-setup-rules-note]` must be `invalid` with the spec's line, Next, Back and `[data-setup-nav="0"]` disabled (`setup-3-invalid.png`), and B's rules unchanged. Filling 3 enables Next.
- **Step 4.** `[data-setup]` must read step 3. The six `[data-setup] [data-extra]` must be buttons in the order emotes, raiseHand, throwables, celebrations, grab, throwPlayers, each with `data-on` and `aria-pressed` at the defaults, and the hint must read "Every extra can be switched off mid-retro from More, then Extras." B's `window.__toys().extras` must be the defaults. A clicks throwPlayers and emotes; B's extras must turn to throwPlayers on and emotes off and A's switches must follow (`setup-4-extras.png`). A clicks both back and B's extras must be the defaults again. Next.
- **Step 5.** `[data-setup-player-link]` and `[data-setup-facilitator-link]` must equal the links the join screen showed. Screenshot `setup-5-invite.png`. `[data-setup-action="open"]` must remove `[data-setup]`; screenshot `a-island-after-setup.png`.
- **Reopen.** Input mode must be `explore` again; A opens the board with Tab and clicks `[data-command="editSetup"]` in its command bar's drawer. The board must hide and the keyboard checks above must hold again. Setup setup must reopen at step 0 with the saved purpose and icebreaker (`setup-reopened.png`), and step 2's box must start with the first signpost's line. A replaces the paste with one line and presses Next: `[data-setup-confirm="replaceSignposts"]` must read the spec's confirm for 3 signposts and Next must lose the primary style (`setup-replace-confirm.png`). Keep them must move on to step 3 and leave B's three signposts; Back must then show those three signposts in the box, and Next must ask nothing.
- **Signposts.** A advances to review through `window.__retro.dispatch`; B's board must list three `[data-signpost]` (`b-signposts.png`) and B's timer must start at 4 minutes.
- **Skip.** C creates a second room, takes `c-setup-open.png`, presses Next four times (`c-skipped-invite.png`) and opens the island. C's view must keep the empty purpose and icebreaker, no signposts, the 60 minute plan and the 3, 3, 3, 6 rules, and C's toys the default extras. C advances to review; its board's `[data-signposts-empty]` must read the empty line (`c-review-empty.png`).
- **Replace.** C reopens setup, puts up two signposts, and Back then Next asks nothing. C pastes one line, Next raises the confirm, Replace puts up one; Back must show that one line and Next must ask nothing.
- **Rules locked.** C walks to the vote through `window.__retro.dispatch` (a card, a forced reveal, a theme), casts a pebble and steps back to cluster. C's view must say `rulesOpen` false. Edit setup, step 3: the four rule fields must be disabled at 3, 3, 3, 6 with `[data-setup-rules-note="locked"]`, and still so after the 90 preset (`c-rules-locked.png`). Back in gather, the drawer's line must start "15 minutes of quiet writing.", the preset's minutes.
- **Role lost in setup.** D joins C's room as a player, C opens setup, and D opens C's facilitator link: D takes the role as D, C's setup closes and C's HUD returns in explore mode (`c-after-handover.png`).
- **Frames.** Every recorded view frame must carry exactly `plan.minutes` with six whole numbers and exactly four whole-number rules; A's and B's frames must not hold the facilitator token; `frameLeaks` and `cardLeaks` must find nothing.
- **Evidence.** `frames-a.json`, `frames-b.json`, `frames-c.json` and `errors.json` (written even when a step fails), `result.json`, and the screenshots above.

## Gotchas

- Only the creating load opens setup. Every other feature's creating load passes through `joinIsland`, which skips setup by jumping to the last step and pressing Open the island, so those features see the island exactly as before.
- Purpose, icebreaker and the vote rules save when their field loses focus or the step is left; the paste saves when the step is left. A paste with errors disables Next and is never put up.
- The view's `rulesOpen` says whether the room would take `rules/set` now (its phase, no pebble down, voting not closed). It changes only with the phase, so a cast pebble still changes no view but the voter's (D5); setup reads its lock from there, never from a refusal.
- Setup takes input mode `setup` while mounted and gives back explore when it unmounts, so the avatar, the station keys and the board's Tab and Escape stand down under it.
