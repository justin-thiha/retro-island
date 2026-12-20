# Voting and timeboxed topics

Backend: either. Passes on SwiftShader and on Metal (`--gpu`).

In the vote phase every player has three pebbles to drop on themes, more than one on a theme if they like, and can take any back until the facilitator closes voting. Before the close a player sees only their own pebbles, on the board and on the island's towers; nobody receives a tally, a ranking or an agenda. The command bar's drawer shows how many players have spent all their pebbles, as a count. At the close every view gets the tallies, the ranking (ties by theme creation order) and the agenda the tie rule picks, shown with the rule's text. The facilitator then starts each agenda theme as a six minute topic, extends it by one minute and ends it; the current topic is pinned above the board with a live countdown that shows when it runs over.

## Sub-features

- `world` aiming at a theme tower's pad in first person shows `[data-vote-prompt]` reading "E: drop a pebble on <name> (3 left). Q: take one back"; E casts, Q takes back, E casts again, and E never opens the board while it votes.
- `board` each page casts three pebbles through `[data-vote-cast]`, takes one back through `[data-vote-take]` and casts again. `[data-vote-mine]` and `[data-vote-left]` follow, and cast buttons disable at zero left.
- `spent` the drawer's `[data-run-check="spent"]` reads "3 of 3 have spent all 3 pebbles" with `data-ok="true"`; Next then asks "Voting is still open. Move on anyway?", and Stay keeps the vote.
- `hidden` no frame any page received before the close contains a `"tallies"`, `"order"` or `"agenda"` key; every view's `votes` holds exactly `kind`, `mine` and `spent`; and every `mine` is one this page's own casting passed through.
- `ranking` after the close every page's `[data-rank-theme]` order and `[data-rank-tally]` values equal the ranking computed from the casts, the view's tallies agree, and `[data-tie-rule]` is visible.
- `topic` starting the first theme shows `[data-topic]` on every page with its name in `[data-topic-theme]` and `[data-topic-remaining]` between 5:50 and 6:00; Extend 2 minutes moves it to between 7:50 and 8:00 and the view's `durationMs` to eight minutes; End topic clears it everywhere and adds the theme to `discussed`.
- `t50` (T50) the vote panel's `[data-vote-ungrouped]` counts the one card left out of every theme; with none left, Drop a pebble and Take one back (on a theme with none of the viewer's) are disabled and drawn at half opacity; a running topic lists its theme's cards under `[data-topic-cards]`; a topic still running when the facilitator advances to actions ends with the phase (no banner, the theme in `discussed` once).
- `no-leaks` the D5 scan from `reflections` over every received frame (no token, no author field, no card with a player ID, no card text before its reveal, no mood), plus no player ID in `votes`, `themes`, `topic` or `discussed`.

## How to get to it (user POV)

- Once the facilitator advances to Vote and discuss, press Tab for the board: the panel lists every theme with your own pebble count and the two buttons.
- On the island, walk to a tower at the ridge and look at its pad: the prompt names the theme. E drops a pebble, Q takes one back.
- The facilitator's command bar runs the vote: its primary is Close voting, then Start topic for the next agenda theme, then End this topic; `+1` extends a running topic by a minute. The facilitator's clock is the bar's, not the banner's.

## Driving it with verify.mjs

Preconditions: none; the script launches `dev:all`. There is no `--url` mode, because `window.__retro` exists only in a dev build.

- **Launch.** Run `node .claude/skills/verify/scripts/verify.mjs voting`. Three browser contexts: A facilitates as `Ana` in coral through the facilitator link, B joins as `Ben` in sky with `?at=ridge` so it stands among the towers, C joins as `Cyd` in mint.
- **Setup.** Through `window.__retro.dispatch`, A advances to gather, each player adds three cards, A reveals all nine, advances to cluster, creates four themes of two cards each (`Flow`, `Clarity`, `Tooling`, `Focus`, in that order) and advances to vote.
- **World.** B takes pointer lock, switches to first person, walks to within 3.2 of the nearest tower (`window.__world().towers`) and looks at the near edge of its pad until `window.__aim()` is a `tower`. The prompt is checked and shot (`b-aim-tower.png`), then E, Q and E, each waiting for `votes.mine`, and the board must stay closed. B's world must then draw exactly that one pebble.
- **Board.** Every page presses Tab and waits for `[data-vote="open"]`. B takes its world pebble back. Then A casts Flow, Flow, Tooling, takes Tooling back and casts Clarity; B casts Clarity, Focus, Focus, takes Focus back and casts Tooling; C casts Tooling, Flow, Flow, takes Flow back and casts Focus. At three down `[data-vote-left]` must read 0 and cast must be disabled. Each step waits for the view. On A, at three down, both buttons on Focus (no pebbles of A's) must be disabled with computed opacity at most 0.6, and `[data-vote-ungrouped]` must read 1 (the ninth card is in no theme). Screenshots `a-vote-open.png`, `b-vote-open.png`, `c-vote-open.png`.
- **Hidden.** The frames each page received up to this point are scanned for the `hidden` checks above.
- **Close.** A presses the Close voting primary. Every page must show the ranking Flow 3, Clarity 2, Tooling 2, Focus 2 (the three tied for third make four topics, so the agenda is all four) and the tie rule; the bar must offer no Close voting and its `closed` check must be ok. Screenshots `<k>-vote-closed.png`.
- **Topic.** A presses the primary, which must read `Start topic: Flow`, then the bar's `+1` (the topic must reach seven minutes), then the End this topic primary, with the checks above after each; after the start every page's `[data-topic-cards="<Flow>"] [data-topic-card]` texts must equal Flow's card texts. Screenshots `<k>-topic.png`. A then starts the next agenda topic from the primary and advances the phase (accepting the confirm): every view must reach `actions` with `topic` null and Flow and that topic in `discussed` once each, and no `[data-topic]` may remain (`a-actions-no-topic.png`).
- **Evidence.** `frames-a.json`, `frames-b.json`, `frames-c.json` (with each page's history of own pebbles, written even when a step fails), `result.json` and the screenshots above.

## Gotchas

- The pad is a low disc around the tower's card stack, so the aim point is 1.2 from the tower's centre on the player's side, at the bottom of the lowest cube; aiming at the stack itself names a card instead, which still votes for that card's theme.
- The pebble prompt is `[data-vote-prompt]`, not `[data-station-prompt]`: it replaces the station prompt while it shows.
- Board shots replace the sky and ground checks, because the board covers the island.
