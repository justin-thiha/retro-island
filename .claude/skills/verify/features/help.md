# Help

Backend: either.

Pressing `?`, or the `?` button in the board header, opens a help panel over the island or the open board. It lists every control the room allows, says who sees what (D5), and says what the pebbles, signposts, flags and crystal stand for. The controls come from `ALL_CONTROLS` in `src/app/controls.ts`, which the controls hint takes its keys from too; a line tied to an extra goes while that extra is off. "Show hints again" brings the faded controls hint back. Opening the panel puts input in `help` mode: the pointer is released and the player holds still.

## Sub-features

- `island` `?` in explore opens it with the pointer released; W does not move the player, the wheel scrolls the panel, and Escape returns to the island without opening the board.
- `board` `?` and `[data-help-toggle]` open it over the board, Tab stays inside it, and Escape (held down too) or `?` leaves the board open. Opened from the button, the panel gives focus back to it.
- `lists` grab (G), board mode (Tab), raise hand, the clustering keys and the anonymity rules are there, and the wriggle is not while Throw players is off.
- `typing` a `?` typed into a card is a character.
- `authors` the line under "Who wrote it" changes once authors are revealed.
- `extras` switching an extra changes the lines: Raise hand goes, and G names only what can be carried, and it goes when nothing can be.
- `hints` with every control used the hint is gone; "Show hints again" brings all five lines back, and they survive a reload.
- `form` over an open flag form, Escape closes only the help and the typed text stays; a second Escape closes the form.
- `phone` the panel fits a 390 by 844 screen.
- `copy` the anonymity text matches the projection (covered by `src/app/anonymity.test.ts`).

## How to get to it (user POV)

- Click the island and press `?` (Shift and `/` on many keyboards). Press Escape or `?` to close it.
- Or press Tab for the board and click the `?` button beside the gear.

## Driving it with verify.mjs

Preconditions:

- No instance needed; the script launches its own. Walker creates the room, so Walker is the facilitator and has the Extras switches.

- **Launch and doctor.** Run `node .claude/skills/verify/scripts/verify.mjs help`.
- **Island.** It locks the pointer, presses `Shift+Slash`, reads `[data-help]`, holds W, turns the wheel, and presses Escape (`island.png`, `island-scrolled.png`).
- **Board.** It opens the board, presses `?`, presses Tab six times and Escape, opens it again and holds Escape, then opens the panel from the button and closes it with `?` (`board.png`).
- **Typing.** It advances to gather and types "Why?" into a card.
- **Authors.** It adds that card, reveals it and the authors, and reads `[data-help-authors]`.
- **Extras.** From the command bar it flips Raise hand, Grab and carry, Throwables and Throw players in turn, and reads the `[data-help-control]` lines after each.
- **Hints.** It uses E, an arrow, V and Tab, presses `[data-show-hints]`, closes the panel and the board, reads the hint, and reloads (`hints-back.png`, `hint-again.png`).
- **Form.** It advances to Agree actions, plants a flag, types in its form, opens the panel over it (`over-flag-form.png`) and presses Escape twice.
- **Phone.** It resizes the page and opens the panel (`phone.png`).

## Gotchas

- Opening the help marks the hint's `?` line as used, by key or by button.
- The hint sits under the open board, so after "Show hints again" on the board it is seen once the board closes.
- `?` does nothing in the facilitator's setup, which is modal.
- A new key needs a line in `ALL_CONTROLS`, and a change to who sees what needs the copy in `src/app/anonymity.ts`.
