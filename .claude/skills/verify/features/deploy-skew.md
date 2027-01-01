# Deploy skew

The site and the room server deploy separately, so for a while a page can be older or newer than the server it talks to. Every join carries a protocol number. The server admits the current and the previous number, reads a join with no number as protocol 1 (every page deployed before T112), and admits a number above its own (a newer page; changes are additive). A join below the window is refused `outdated`. The client shows a blocking overlay with a Reload button for `outdated` and for any refusal reason it does not know, stops reconnecting and keeps the stored identity, so the reload comes back as the same character. A socket that opens but gets no welcome within 8 seconds shows `Waiting for the room server...` in the room status badge and reconnects, and the badge holds across reconnects until a welcome arrives.

## Sub-features

- `outdated` a join rewritten to protocol 0 shows `[data-reload-overlay]` with `A new version of Retro Island is out.` and opens no second socket in the next 10 seconds. With the rewrite dropped, `[data-reload]` reloads the page, which joins as the player ID its refused token derives.
- `unrecognised` a join answered with `{"type":"refused","reason":"from-the-future"}` shows the overlay with `Reload to rejoin.` and opens no second socket in the next 10 seconds; the stored identity stays.
- `stalled` a swallowed join shows `Waiting for the room server...` within 10 seconds. The badge reads the same on every sample until a welcome, and the wait before each retry doubles. Once a join passes, the page gets a welcome, the island renders and the badge clears.
- `old-page` a raw node WebSocket joins with no protocol field and gets a welcome.
- `mid-retro` a joined page whose socket drops and whose rejoin is rewritten to protocol 0 shows the overlay over the island, covering the viewport, with the canvas still underneath.

## How to get to it (user POV)

- Outdated: keep a tab open across a room server deploy that raises the protocol window past the page's number.
- Unknown refusal: keep a tab open across a room server deploy that adds a refusal reason.
- Stalled: open a room while the room server accepts sockets but does not answer joins.

## Driving it with verify.mjs

Preconditions: none beyond the baseline. There is no `--url` mode: `old-page` joins a raw socket to the room server the script launched.

- **Launch.** Run `node .claude/skills/verify/scripts/verify.mjs deploy-skew`. One room is created; each browser sub-feature opens its own context, so each starts with empty storage.
- **Frames.** `page.routeWebSocket` sits between each page and the room server. Only the page's `join` frames are touched, by a mode switch the script flips between steps: pass, rewrite to protocol 0, answer with the unknown refusal, or drop. Everything else passes both ways.
- **Outdated.** `Olive` joins in coral with the rewrite on. Overlay and copy, `outdated-overlay.png`; 10 seconds with no new socket; the stored token is still there. Rewrite off, click `[data-reload]`: canvas, no join screen, `window.__room.you()` equals the first 12 base64url characters of SHA-256 of `<roomId>:<token>`, the derivation in `server/core.ts`. `outdated-reloaded.png`.
- **Unrecognised.** `Uma` joins in sky with the unknown refusal on. Overlay and copy, `unrecognised-overlay.png`; 10 seconds with no new socket; one stored token.
- **Stalled.** `Sal` joins in mint and the route drops the first two joins. The badge must read `Waiting for the room server...` within 10 seconds, `stalled-badge.png`. The script samples the badge until the third socket's welcome; every sample must be that copy, exactly three sockets must have opened, and the gap before the third must be at least 1.6 times the gap before the second (backoff). Then canvas, the badge clears, the doctor check passes. `stalled-recovered.png`.
- **Old page.** A raw node WebSocket sends a join with no `protocol` field and must get `welcome`.
- **Mid-retro.** `Mia` joins in lilac and gets a first view. The script turns the rewrite on and closes the page's socket from the route. The page must reconnect once, show the overlay with the outdated copy, keep its canvas, and the overlay's box must cover the viewport. `mid-retro-overlay.png`.
- **Evidence.** `result.json` (overlay copy, socket counts, the refused join with its token redacted, the rejoined and expected IDs, badge timings and sample count, the old page's frames), the screenshots above, and page errors per context. Written even when a step fails.

## Gotchas

- The welcome timeout is 8 seconds and doubles after each stall in a row (up to 64 seconds), so the stalled step takes about 25 seconds and the two final-refusal steps wait 10 seconds each.
- A route only applies to sockets opened after `routeWebSocket`, so it is installed before the page loads.
