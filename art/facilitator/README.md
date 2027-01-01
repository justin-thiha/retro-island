# Facilitator hand-off

The design source of truth for the facilitator controls. T64 builds the command bar to it and T78 builds the console to it. Build to it; never restyle in code.

The chosen layouts (15 December, D16) are **B, the command bar**, a strip along the bottom of the island, and **C, the console**, a full page in a second tab or screen. Both render the same run sheet (T62). While a console is open the bar collapses to a pill. **A, the run sheet rail**, was not chosen and stays in the lab for comparison only.

## Files

- `spec.json`: the layouts, the strip and drawer order, the toast and pill, which tools sit behind More and in the console's room column, every piece of facilitator copy per phase, the irreversible lines and the confirms. Copy is final text with `{name}` placeholders; `placeholders` says where each value comes from in the facilitator's view, and rule numbers come from `LIMITS` in `src/retro/rules.ts`.
- `lab.html`: the look-dev page the layouts were set in. It inlines `spec.json` between `SPEC:BEGIN` and `SPEC:END` and draws every line of facilitator copy from it, filled with sample numbers (8 people, 19 cards, 4 signposts) and a `LIMITS` sample that mirrors `rules.ts`. Open it from disk in a browser. The view switcher shows B + C together (the default), B alone, C alone, and A. Other switches set the phase, the room state, the More drawer and each confirm. Where `spec.json` and the lab disagree on layout, the lab wins.
- `render.mjs`: rebuilds every image below from `lab.html`. Run `node art/facilitator/render.mjs` from the repo root (needs Playwright, and network access for the fonts). It fails before rendering if `spec.json` and the lab's SPEC block are not deep-equal (it names the keys that differ) or if any string in `spec.json` holds a long or medium dash. It then fails on any page or console error (a placeholder with no value is one), on a command bar wider than 1180 px, and on any clipped panel. It keeps `reference/` under 15 MB by rendering at a smaller scale; at 77 images that is scale 0.6, so a single frame is 768 by 480 and a `together/` pair (two frames side by side with captions) is 1565 by 513. The lab draws every state at full size.
- `backdrops/`: screenshots of the current island at each stop, under the layouts. Not a design source.
- `reference/`: the renders.

## Images

`<phase>` is `context`, `review`, `gather`, `cluster`, `vote`, `actions` or `done`. `<state>` is `in-progress` or `ready`. The vote has five: `in-progress` (voting open), then four once voting is closed: `topic-running` (a topic on now, End this topic is the primary), `between-topics` (no topic running, a sure topic next, Start topic is the primary), `pick` (the sure topics are done and tied themes share the open slots, Pick a tied topic is the primary, with a chooser of the tied theme names in the drawer and the console) and `ready` (every agenda topic discussed and none running, so Next is the sun and the ready toast shows). `gather-ready` is after the reveal: nothing is face down and 19 cards are revealed. `done` has only `ready`.

- `bar/<phase>-<state>.png`: the island with the command bar, drawer shut, and the ready toast when it would show.
- `drawer/<phase>-<state>.png`: the same with More open.
- `console/<phase>-<state>.png`: the console alone.
- `together/<phase>-<state>.png`: both tabs side by side. On the left, the island with the bar collapsed to its pill. On the right, the console.
- `confirm/<name>.png`: each confirm in `spec.json` (`advanceNotReady`, `back`, `finish`, `replaceSignposts`, `revealAuthors`, `closeRoom`, `removePlayer`, `revealAnyway`), drawn above the bar. The strip's primary is plain under a confirm. `removePlayer` and `revealAnyway` carry their irreversible line (`player/remove`, `cards/reveal`) under the yes button.
- `setup/<n>-<step>.png`: the five setup steps. T63 owns this screen's copy beyond the heading, steps, foot, start and waiting lines.

## What T64 must match

- **Strip order.** `layouts.commandBar.strip`: phase, timer, pulse, primary, next, more, with `stripCopy` labels. Back is not in the strip; it is the first item behind More. In every `actions` state the Next slot holds Finish retro (`phases.actions.primary.ready`, `stripCopy.finishInsteadOfNext`), never a disabled last phase. It is always enabled, and is the sun once no draft is left. Before the next facilitator is chosen, the primary slot beside it holds the soft Spin for next facilitator. In `done` the strip holds `phases.done.tools` (Download notes as the sun, Reopen with `roomTools.reopen.line` under it, Close room…), no timer and no Next. The gather pulse reads `phases.gather.pulse.faceDown` before the reveal and `.revealed` after.
- **One primary.** `rules.onePrimary`: at most one sun button. The toast's button is not sun while Next is. While a confirm is open its yes is the only sun and the strip's primary is plain. Setup step 5 keeps Open the island as the sun; Copy player link is plain.
- **Drawer.** `layouts.commandBar.drawer` and `drawerCopy`: what to do now (the line to say, then the checks and the phase's `sheetTools`: Download notes in `actions`, with `draftLine` under it), hands up, then the room tools.
- **More.** `more` lists the room tools in order; `roomTools.<key>.where` says which layout shows each (Open console is in the bar only). Reveal authors is disabled until the first reveal (`enabledAfter`). In `done` every room tool but `phases.done.tools` is refused, so the drawer, the pill and the console show no People menu, Extras, Open console, Set timer, Back, Edit setup or Gather.
- **Toast.** `layouts.commandBar.toast`: the ready line and Go to the next phase while T62 says the room is ready, its primary is null or soft, the drawer is shut and there is a next phase (`toast.when`). It never shows in `actions` (no Next) or `done`. Next pressed before the room is ready raises `confirm.advanceNotReady`, which names what is not done.
- **Pill.** `layouts.commandBar.pill` and `pillCopy`: phase, timer, Console open in another tab, Expand, Go to console. See `together/*`.
- **Irreversible lines.** Every action keyed in `irreversible` shows its line directly under its button wherever the button appears, in the strip, the drawer and the console (`rules.irreversibleLine`). That covers Close mood check, Reveal cards, Close voting, Reveal authors…, Finish retro, Close room… and Remove (in its confirm).
- **Confirms.** Each entry in `confirm`, with its `yes` and `no`. Back confirms only while a topic runs or the phase timer has started (`confirm.back.when`). Finish carries the Notes header field and, while a draft is still on the board, a second line with how many drafts it plants and how many empty ones it drops (`confirm.finish.drafts`). Counts only, no names. Close room always carries a second line saying whether the notes were downloaded in this tab since they last changed (`confirm.closeRoom.subWhen`). Replace signposts applies only in context and review, raised from Edit setup. Reveal anyway (`confirm.revealAnyway`) shows only after the room refuses an unforced reveal while at least one card is counted as waiting. Remove… in the People menu raises `confirm.removePlayer`; Hand over facilitator needs no confirm (`roomTools.people.menuNote`).
- **One timer.** `rules.oneTimer`: the facilitator's HUD has no clock; the bar's or the pill's timer is the only one. Other players keep the HUD clock.
- **Numbers.** Every rule number in copy is a `LIMITS` placeholder (`placeholders.limits`), never a literal.

## What T78 must match

- **Columns.** `layouts.console.columns`: agenda, run sheet, room, with `agendaColumn`, `runSheetColumn.order` and `roomColumn`. The agenda shows planned start times and the over, under or on-time line.
- **Room tools.** The same `more` list where `where` includes `console`, using `consoleLabel` where it has one (Gather everyone at the stop). Irreversible lines and confirms as for T64.
- **Room totals only.** `rules.roomTotals` and `layouts.console.feed.holds`: the feed shows room totals, joins and leaves. No line names who has or has not written, logged or voted (D5).
- **Stepped feed counts.** `layouts.console.feed.stepped`: the cards line reads the stepped pending count (each reveal, then every `{pendingStepSeconds}` seconds) and appears only when that count changes, never from a live count.
- **Pill.** While the console is open the island's bar is the pill (`layouts.commandBar.pillRule`).
- **Hands.** The hands-up slot shows only while a topic runs (`rules.handsOnlyInTopic`), and only once T69 has merged.

## Sources and licences

Every image here is a render of `lab.html` over the screenshots in `backdrops/`, which are this project's own island. No external image is used.
