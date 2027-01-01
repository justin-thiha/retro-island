/poteto-mode Build ticket T115 (Every player action by touch on the board) in this repo.

Playbook: Feature with the project playbook `.agents/playbooks/retro-ticket.md`, with benchmark-checklist for every number.
Architect: no. No contract changes; this is a sweep over the client's board and join screen.
Branch: `t115-touch-board` off `main`, after T114 and the board tickets T98 to T103 (or their cuts).
Read first: `CLAUDE.md` (the board and the world are two views of one state; D5), `tickets.md` sections T115, T81 and T98 to T103 and the Release 4 gates table, `docs/open-decisions.md` D5, D22 (including the 20 December clarification) and D24, then `src/board/Board.tsx`, `src/board/board.css` (its one `@media (max-width: 480px)` block), `src/board/phases/` (one folder per phase), `src/board/scene/`, `src/app/JoinScreen.tsx` and `join.css`, `src/app/hud/HoverPreview.tsx`, and `src/facilitator/CommandBar.tsx` and `Drawer.tsx`.

Context. The board tickets each require 390 px, but nobody has driven the whole flow on a touch phone. After T114 a phone lands on the board, so this ticket is what a phone player sees for the entire retro. Gate P1 applies.

What to sweep, phase by phase (join, context, review, gather, cluster, vote, discuss, actions, finished):

- Layout at 360 and 390 px, portrait and landscape: no horizontal scroll, `100dvh` where the board uses `100vh` today, `env(safe-area-inset-*)` padding on the outer frame and every fixed bar, `<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">` in `index.html`.
- The on-screen keyboard: card, action and note fields stay visible with their submit button above the keyboard. Use `window.visualViewport` (resize and scroll) to lift the composer; do not rely on `interactive-widget` alone, which iOS Safari ignores.
- Targets: every button, card, plinth and toggle at least 44 by 44 px on a coarse pointer (`@media (pointer: coarse)`), with spacing so neighbours do not overlap.
- Hover: anything shown only on hover (`HoverPreview`, the campfire mood hover state, tooltips) opens on tap and closes on a second tap or outside tap. Search `:hover` and `onPointerEnter`/`onMouseEnter` under `src/board/`, `src/app/` and `src/facilitator/`.
- Drag: every drag already has a click or keyboard path (D22, T98 to T103). Make sure the tap path is reachable without a keyboard: the cluster phase's "press 1 to 9, N, B" needs on-screen buttons for the held card on a coarse pointer.
- Facilitator: on a phone, `CommandBar`, the drawer and setup show one line, "Run the room from a laptop: open your facilitator link there", in place of their controls, and the link copies. Everything a player can do stays. Use T114's `isPhone`, not a width query, so a narrow laptop window keeps the bar.

Data shape. None new beyond a small `useVisualViewport()` hook (`src/app/useVisualViewport.ts`) returning the keyboard's height, and the coarse-pointer CSS.

Files. `index.html`, `src/board/board.css` and the phase folders' styles, `src/board/phases/cluster/` (held-card buttons), `src/app/JoinScreen.tsx` and `join.css`, `src/app/hud/HoverPreview.tsx`, `src/facilitator/CommandBar.tsx`, `Drawer.tsx` and `src/board/setup/Setup.tsx` (the phone line), the new hook, and a new verify feature.

Out of scope. The island on a phone (T116). Facilitating from a phone (D24 rejected it). Any change to what a card shows (D5) or to the board's art (T98 to T103's hand-offs).

Verify.

1. `npm test`, `npm run typecheck`, `npm run build`.
2. Add a `phone-board` feature that runs a three-player retro: a laptop facilitator and two players in `devices['iPhone 13']` and `devices['Pixel 7']` contexts. The phones act only by `page.tap` and on-screen typing: join, write a card in each column, see reveal, place a card in a theme in cluster, drop and take back a pebble, add an action, and download the report. Assert at each phase: `document.documentElement.scrollWidth <= innerWidth`, no tappable element under 44 px (walk the accessibility tree's buttons and links and measure), and the composer's bounding box sits above `visualViewport.height` with a simulated keyboard (shrink the viewport). Screenshot every phase at 360 and 390 px, portrait and landscape.
3. D5: for one revealed card, compare its DOM (class names, attributes, child order, controls) between the two phones and the laptop player view, as T81's check does; they must match.
4. Measure, per benchmark-checklist, with Lighthouse's mobile throttling on the Board only room page: time from join submit to the board's first interactive frame, and tap-to-paint latency for adding a card (Event Timing INP). Before and after.
5. Run `verify.mjs phone-board`, `board-shell`, `reflections`, `cluster` and `voting`; the board's frames do not change, so no new frame assertions.

Traps.

- iOS Safari zooms the page when a focused field's font is under 16 px. Keep inputs at 16 px or more on a coarse pointer instead of disabling zoom.
- `position: fixed` bars jump on iOS when the keyboard opens. Lift the composer with the visual viewport offset; do not fix the whole board.
- Do not hide information on a phone that a laptop player sees: hiding a column, a count or a name on one device makes the two views disagree. Restack instead.
- The facilitator line keys on the device, not the role alone: a facilitator who opens the player link on a phone is a player there.
