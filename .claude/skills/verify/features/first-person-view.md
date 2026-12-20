# First-person view

Backend: either. Passes on SwiftShader and on Metal (`--gpu`).

The player sees the island through their own eyes by default: the eye sits 1.5 above the feet, the player's own house-head arms (the chibi's stubby arm and mitten, in its preset colour, toon shaded and inked) reach into the lower corners of the view, and a small white dot marks the screen centre. The capsule is hidden in first person. V switches to the orbit view behind the player and back, and the facing direction carries across both ways because both rigs share one yaw. Mouse look works only while the pointer is locked.

## Sub-features

- `default-first` the app loads in first person (`__camera.mode()` is `first`).
- `mouse-look` under pointer lock, moving the mouse turns the view; pitch stops at 1.45 radians up or down (pitch clamping is covered by the Vitest suite).
- `toggle` V switches between first person and orbit, only while the pointer is locked.
- `keep-facing` the yaw is identical across each switch, and the orbit camera sits behind the player along that yaw.
- `hands` the forearms show in first person and are hidden in orbit, where the capsule shows instead.
- `crosshair` the centre dot shows in first person only.
- `arms-corners` at idle, walking and sprinting, both lower corners show at least 150 samples in the player's coral, and none sits in the box around the crosshair.
- `arms-motion` `window.__hands()` reads `idle`, `walk` and `run` as the body does; the mittens sway gently at idle (0.0005 to 0.02 over 1.2 s), swing at least three times as far and 0.03 walking, and further still sprinting.

## How to get to it (user POV)

- Open the app and click the canvas. The click takes pointer lock and the "Click to explore" prompt disappears.
- Move the mouse to look around, press V for the orbit view, move the mouse again, press V to return.

## Driving it with verify.mjs

Preconditions:

- No instance needed; the script launches its own.

- **Launch and doctor.** Run `node .claude/skills/verify/scripts/verify.mjs first-person-view`.
- **First person.** It clicks the canvas centre to take pointer lock, reads the spawn yaw from `__camera.look()`, moves the mouse 200 px right, saves `first.png` and checks `[data-crosshair]`.
- **Orbit.** It presses V, reads `__camera.mode()`, `orbit()`, `position()` and `target()`, saves `orbit.png` and checks the crosshair again. Then it moves the mouse 150 px left to swing the orbit camera.
- **Back.** It presses V again, reads `look()` and saves `first-again.png`.
- **Arms.** Back in first person it looks up 200 px (sky behind the crosshair), waits, saves `arms-idle.png` and samples the mittens through `__hands()` for 1.2 s. It then holds W, then Shift and W, sampling the mittens for 1.5 s each and saving `arms-walking.png` and `arms-sprinting.png`.
- **Proof.** It asserts the app loaded in first person; the mouse turned the first-person yaw by more than 0.3; the orbit yaw equals the first-person yaw exactly; the horizontal offset from target to camera points along (sin yaw, cos yaw) with alignment above 0.99; the orbit mouse move changed the yaw; the first-person yaw after the second V equals the orbit yaw exactly; the crosshair shows in first person only; at least 300 hand-coloured samples sit in the bottom quarter of `first.png`, outside the middle 16 percent of its width, and at most 20 there in `orbit.png`; that count takes only hand-orange pixels (red over green by more than 70, green under 110), since the closer orbit shows sand down there; and every screenshot shows sky, ground and the player's colour; plus the `arms-corners` and `arms-motion` checks above.

## Gotchas

- The facilitator's command bar runs along the bottom and covers the inner part of both lower corners, so each arm shows fewer coral samples than an unobstructed view; the corner floor (150) allows for it (the check passed with the bar in place on 19 December).
- Software GL can run at a few frames a second, so mitten travel is sampled over 1.5 s, more than one walk cycle (0.9 s).

- Under pointer lock every `page.mouse.move` arrives as `movementX` and `movementY`, so any move after the locking click turns the view. Click where the next drag should start.
- The hands are big on screen (about 10,000 warm samples), so the generic `playerSamples` count cannot tell hands from capsule; the bottom-quarter count does. It skips the middle 16 percent of the width because the T54 over-the-shoulder orbit puts the player's own house-head there.
- The arms draw from `art/house-head/spec.json` and the model's Body mesh; the pose is `fpArms` in `src/world/character/armPose.ts`, unit tested at 60 to 100 degrees of FOV.
