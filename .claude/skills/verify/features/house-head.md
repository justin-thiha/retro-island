# House-head characters

Backend: either. Passes on SwiftShader and on Metal (`--gpu`).

Every player is drawn as the house-head preset of their colour, animated from movement state, with idle acts and blinks on their own timers and a name tag above the chimney (T31).

## Sub-features

- `lineup` the dev route `/#/dev/character` draws all 16 presets without a room. Each must show its own lit colour about as much as in `art/house-head/reference/lineup-game.png`; compare the rest of `dev-lineup.png` with it by eye.
- `locomotion` local and remote players play walk, run and jump from movement state; remote players derive it from interpolated motion.
- `idle-acts` standing players play acts and blinks, each on an independent schedule.
- `name-tags` remote tags stay visible above the roof.
- `hidden-body` your own body does no animation work in first person, and shows a settled pose as soon as you switch to orbit (T60).
- `hidden-tab` a hidden tab stops drawing, stays in the room, and draws again when shown (T60).

## How to get to it (user POV)

- Open `/#/dev/character` in a dev build to see the lineup and trigger any action or act from its buttons.
- Join a room in two browsers and walk, run (Shift) and jump (Space) in one while watching from the other in the orbit view (V). Stand still for a few seconds to see acts.

## Driving it with verify.mjs

- **Lineup.** Opens the dev route, waits for `window.__character.ready` and saves `dev-lineup.png`. It fails, naming the presets, if any shows under half the reference's pixels in its own lit colour (`unpainted` in `verdicts.mjs`), as when only the ink pass is on screen (issue 118).
- **Three players.** Ana (coral), Ben (sky) and Cal (mint) join one room; Ben and Cal walk ahead and apart, Ana switches to the orbit view.
- **Walk.** All three hold W; once `window.__characters()` in Ana's page reports `walk` for all three it saves `a-all-walking.png`.
- **Jump.** Ben presses Space; once Ana's page reports `jump` for Ben it saves `a-ben-jumping.png`.
- **Act.** With everyone still, it waits up to 30 s for any character between 30 and 70 percent through an act and saves `a-mid-act.png`, then samples who is acting once a second for 8 s (`actsOverTime`).
- **Hidden body.** Ana goes to first person; her body's animation clock must stand still while Ben's runs. She walks, presses V, and the walk clip must be at full weight on the first orbit frame.
- **Hidden tab.** Ana's page is told it is hidden (`document.hidden` and `visibilitychange`, simulated). Ben walks; Ana's page must hear the move without drawing or animating, then draw again once shown.
- **Proof.** It asserts three distinct colours are drawn, the three states above are reached, and Ben's and Cal's tags are visible. Faces, trims and poses in the screenshots still need a human look against the reference.

## Gotchas

- `window.__characters()` is a dev hook listing every mounted house-head as `{ name, colour, locomotion, act, actProgress, time, weight }`.
- Under SwiftShader with three pages the frame rate is a few fps, so the waits are generous.
- The dev route sets its sky with `gl.setClearColor`. A colour in `scene.background` makes three.js clear before every `gl.render`, and `InkHull` renders twice a frame, so the ink pass would wipe the painted one.
