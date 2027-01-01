# Facilitator link recovery and reclaim

Backend: gpu. Passes on Metal. On SwiftShader, on a machine at a load of 26 to 84, three 1280 by 720 pages starve each other and B answers too slowly for the 10 second wait on the gather phase; it has not been seen to pass there. Explained failure: `waiting for gather in B`.

Losing the facilitator link, or the browser that held it, does not lose the retro (T65). A browser that holds the link shows it again under More, in every phase. Opened in a browser new to the room, the link brings back the one player who has claimed with it, with their name, colour and cards, and the old tab stops with a message that says why. Someone who is already a player stays themself and only takes the role, so the link never shows them another person's cards (D5). Once two players have claimed with it, the link no longer says who a new browser is, so that browser joins as a new player with the role.

## Sub-features

- `shown-again` More, then Facilitator link, shows the link with a copy button; the copied text is the link itself. A facilitator by handover, whose browser does not hold the link, is not offered it.
- `resume` a fresh browser that opens the link under another name and colour is the first player's id, name, colour and card, with the bar. The roster keeps its length.
- `old-tab-told` the displaced tab reads "Your facilitator link was opened in another browser, so this tab has stopped. Reload to take over here again." and draws no HUD and no bar.
- `quiet` the other player's roster and its `joined` and `left` events do not change.
- `reload` a reload of the new page stays the same player; a reload of the old page takes over again and the new page is told.
- `player-opens-link` a player who opens the link in their own browser keeps their id and cards and gets the bar; the first facilitator's tab stays connected without it.
- `done` after Finish the drawer still shows the link, and no other room tool.
- `no-leaks` no received frame holds the facilitator token, its hash, a player token, the resumed browser's own derived id, the words `claimants`, `resumed` or `facToken` as keys, an author field, a player id in a card, or another player's unrevealed card.

## How to get to it (user POV)

- Run a retro as the facilitator, open More and press Facilitator link. Copy it.
- Open it in another browser and join with any name.

## Driving it with verify.mjs

Preconditions: none; the script launches `dev:all`. No `--url` mode, because `window.__room` and `window.__retro` exist only in a dev build.

- **Launch.** Run `node .claude/skills/verify/scripts/verify.mjs reclaim`. Three browser contexts at 1280x720: A, B and N, the fresh browser.
- **Join.** A creates the room, opens the facilitator link and joins as `Ana` in coral; the join screen must show `[data-opened-facilitator-link]` (`a-join-opened-link.png`). B joins as `Ben` in sky through the player link, with no such hint. A advances to gather and each writes a card.
- **Link again.** A opens `[data-command="facilitatorLink"]` in the drawer; `[data-command-facilitator-link]` and the clipboard after `[data-command="copy-facilitator-link"]` must equal the link (`a-drawer-link.png`).
- **Resume.** N opens the copied link and joins as `Nia` in mint. N must be A's id, Ana in coral, with A's card and the bar (`n-resumed.png`); A must show the reclaimed message with no bar (`a-reclaimed.png`); B's roster and roster events must be as before.
- **Reloads.** N reloads and is still Ana. A reloads and is Ana with the bar; N is told (`n-reclaimed.png`).
- **Handover.** A hands over to B: B's drawer must have no Facilitator link. B hands back.
- **A player opens the link.** B opens it in B's own browser: B's id, B's card, the bar (`b-took-role.png`). A loses the bar and stays connected.
- **Done.** B advances to the end and finishes; the drawer must still show the link (`b-done-link.png`).
- **Frames.** `frameLeaks` and `cardLeaks` over every frame each page received, with the secrets above.
- **Evidence.** `result.json`, `frames-a.json`, `frames-b.json`, `frames-n.json` (written even when a step fails) and the screenshots above.

## Gotchas

- `createRoom` closes the creating tab before it joins, so the first claim is A's, through the opened link.
- After B's claim two players have claimed, so a fresh browser would join as a new player, while N, which already resumed Ana, stays Ana; `server/lifecycle.test.ts` covers both, and the old tab that reconnects by itself after a reclaim and is refused.
- N's joined name and colour stay in its localStorage, but the room keeps Ana's.
