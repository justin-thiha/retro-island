# Every player action by touch on the board

Backend: either. The board needs no WebGL, so nothing here depends on the renderer.

A player on a phone takes every action in a retro with a thumb, on the flat board, from the join screen to the finished notes (T115, D24). At 360 and 390 px, upright and on its side, nothing scrolls sideways or is cut off, every control is at least 44 by 44 px, and the keyboard never covers the field being typed in or the button that sends it. A facilitator link opened on a phone shows one line, "Run the room from a laptop: open your facilitator link there", in place of the command bar and setup, and its owner is a player there. A card looks the same on a phone and a laptop (D5).

## Sub-features

- `by-touch` both phones join, log a mood, score the health check, mark and re-scope a signpost, write a card in each column, edit one draft and delete another, see the reveal, make and name a theme, fill it, take a card back to the beach, pair and merge, ask to clarify, drop a pebble and take it back, raise a hand, send a reaction, plant, edit and remove an outcome, answer the wrap-up reads and read the notes, with taps and typed text alone.
- `fits` in every phase, on both phones, in four views: the page and every part of it stay inside the screen's width.
- `targets` every button, link, field and toggle has 44 by 44 px a finger can hit, no two overlap (hit testing steps half a pixel, so 43 passes), and none is stuck under something else. A field's text is at least 16 px, or iOS zooms the page to it.
- `keyboard` the card, card edit, re-scope, theme name, action and action edit fields, and the button that sends each, stay above an Android and an iOS keyboard.
- `safe-areas` with a notch and a home indicator, no control sits under either.
- `d5` every revealed card has the same HTML on both phones and the laptop player's page, in gather and in cluster.
- `notes` a finished retro offers a player the report, the plain text and the Miro copies, the same on a phone as on a laptop, and no file. The notes file is the facilitator's alone (D1).
- `facilitator-line` the facilitator link on a phone, and a room made on one, show the line once and no control of the bar or setup. The facilitator link copies, and the board still takes a mood.
- `handed-on` a phone given the role by a handover holds no link, so its line offers the people in the room instead, and picking one gives the role on.
- `narrow-laptop` a laptop window 390 px wide keeps the command bar.

## How to get to it (user POV)

- Open a player link on a phone, join, and stay on the board for the whole retro.
- Open a facilitator link on a phone, or make a room on one.

## Driving it with verify.mjs

Preconditions:

- No instance needed; the script launches its own. The phones are Playwright's `iPhone 13` and `Pixel 7` descriptors in Chromium.

- **Launch.** Run `node .claude/skills/verify/scripts/verify.mjs phone-board`.
- **Rooms.** Four run side by side: the retro (`Ana` facilitating and `Dev` playing on laptops, `Ben` and `Cyd` on phones), a facilitator link opened on a phone, a room made on a phone, and a narrow laptop window that hands the role to a phone and gets it back.
- **Act.** The phones use `tap` and text entry only. `Ana` moves the retro on with the command bar and dispatched events.
- **Audit.** In each phase `scripts/phone-audit.mjs` measures the page in the four views and saves `<phase>-<phone>-<view>.png`, then measures twice more with safe-area insets set.
- **Keyboard.** Each field is tapped, the keyboard comes up, and `keyboard-<field>-<android|ios>-<phone>-<width>.png` is saved.
- **Failures.** A step that fails also saves `failed-<n>-<page>-<step>.png` of that phone.
- **Proof.** Problems are collected, not thrown, so one run lists them all. `audit.txt` has one line per phase, check and control, with every view it was seen in; `result.json` also holds what passed. Any problem fails the run.

## Gotchas

- A control's size is hit tested, not read from its box: an `::after` or a label that enlarges it counts, and a control covering it takes away. A label does not enlarge a select, because tapping it only focuses the list.
- The audit scrolls only what a player can scroll. "Cannot be tapped" means no scroll position brings the control out.
- Playwright's `setViewportSize` stands in for a keyboard that shrinks the page. For iOS an init script overrides `visualViewport`'s `height` and `offsetTop` and fires its events, with the pan Safari would make to show the field. Chrome on a real phone also scrolls the focused field into view, which this does not, so a field reported under the Android keyboard may be clear on a device; its submit button is not.
- The keyboard is checked upright, and for a new card also after a turn on to the phone's side, where it leaves about 140 px.
- While a card is held, a theme's name takes no tap, so that a tap on the island places the card. The audit allows that one control there.
- A clarify nudge lies over the header until it is dismissed, on a laptop too, so its phase audits only its own button.
- `Emulation.setSafeAreaInsetsOverride` sets `env(safe-area-inset-*)` whatever the page asks for. On an iPhone they stay 0 without `viewport-fit=cover`, which the feature checks on its own.
- Native lists (owner, merge) are set with `selectOption`: Playwright cannot tap an option.
- A tap puts the caret where it lands, and quick taps select the word or the line. Typed text goes in at the end because the script moves the caret there first.
