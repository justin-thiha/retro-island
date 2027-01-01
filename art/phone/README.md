# Phone look-dev

The home screen icon, launch splash and touch control layout for playing from a phone (T113, D24). The source of truth for all three: T114, T116 and T117 build to `phone.json`. Never restyle in code.

Chosen: the house-head on the beach, the sky blue for both the splash and the status bar, and layout A, where the station prompt is the act button. Layouts B and C were not chosen and stay in the lab to compare, without the throw and confidence buttons.

Added after the pick, so that every control has a touch equivalent: the throw button, the 1 to 5 confidence row, the pill's wording and the gestures. The look speed and the thumb-reach zones are estimates not yet tried on a real phone; T116 checks them on one.

- `phone.json`: the chosen values. Its `units` and `rules` say how to read them.

- `lab.html`: the page the options are compared and tuned in. Open it from disk. The phones respond to touch and mouse.
- `render.mjs`: checks every candidate, then writes `phone.json`, the icons and `renders/` from the lab. A second run changes no bytes.
- `icon-512.png`, `icon-192.png` (plain), `icon-maskable-512.png`, `icon-maskable-192.png`, `apple-touch-icon-180.png`, and their sources `icon.svg` and `icon-maskable.svg`.
- `renders/`: the splash, each layout at each size, and where "Open the island" sits on the board.
- `backdrops/`: screenshots of the island at 390 by 844 and 844 by 390. Not a design source.

## Sources

The house-head mark is this project's own (`art/logo/lab.html`, option A), the colours are from `art/island/look.json`, and the backdrops are this project's own island. The icons and button glyphs were drawn for this page. No external image is used. The page loads Fredoka and Figtree from Google Fonts (SIL Open Font License).
