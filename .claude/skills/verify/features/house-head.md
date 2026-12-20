# House-head characters

Backend: either. Passes on SwiftShader and on Metal (`--gpu`).

Every player is drawn as the house-head preset of their colour, animated from movement state, with idle acts and blinks on their own timers and a name tag above the chimney (T31).

## Sub-features

- `lineup` the dev route `/#/dev/character` draws all 16 presets without a room. Compare `dev-lineup.png` with `art/house-head/reference/lineup-game.png` by eye.
- `locomotion` local and remote players play walk, run and jump from movement state; remote players derive it from interpolated motion.
- `idle-acts` standing players play acts and blinks, each on an independent schedule.
- `name-tags` remote tags stay visible above the roof.

## How to get to it (user POV)

- Open `/#/dev/character` in a dev build to see the lineup and trigger any action or act from its buttons.
- Join a room in two browsers and walk, run (Shift) and jump (Space) in one while watching from the other in the orbit view (V). Stand still for a few seconds to see acts.

## Driving it with verify.mjs

- **Lineup.** Opens the dev route, waits for `window.__character.ready` and saves `dev-lineup.png`.
- **Three players.** Ana (coral), Ben (sky) and Cal (mint) join one room; Ben and Cal walk ahead and apart, Ana switches to the orbit view.
- **Walk.** All three hold W; once `window.__characters()` in Ana's page reports `walk` for all three it saves `a-all-walking.png`.
- **Jump.** Ben presses Space; once Ana's page reports `jump` for Ben it saves `a-ben-jumping.png`.
- **Act.** With everyone still, it waits up to 30 s for any character between 30 and 70 percent through an act and saves `a-mid-act.png`, then samples who is acting once a second for 8 s (`actsOverTime`).
- **Proof.** It asserts three distinct colours are drawn, the three states above are reached, and Ben's and Cal's tags are visible. Screenshots need a human look against the reference.

## Gotchas

- `window.__characters()` is a dev hook listing every mounted house-head as `{ name, colour, locomotion, act, actProgress }`.
- Under SwiftShader with three pages the frame rate is a few fps, so the waits are generous.
