/poteto-mode Build ticket T31 (House-head in the world) in this repo.

Playbook: Feature with the project playbook `.agents/playbooks/retro-ticket.md`.
Architect: no.
Branch: `t31-character-in-world` off `main`.
Read first: `CLAUDE.md`, `tickets.md` section T31 and the gates, then `src/world/` and `public/models/house-head.glb`.

Run only after G2 is green: T06, T07, T08 and T15 each have a `done` row in their `docs/build-log/` file on `main`. If any is not, stop and report; art never starts before multiplayer is whole.

Shape. One `HouseHead` component takes `{ preset, moving, running, airborne, name }` and replaces the capsule for the local and remote players. A player's colour picks their preset, as `art/house-head/README.md` describes. It loads the GLB once with `useGLTF`, clones per player with `SkeletonUtils.clone`, and applies the preset from `art/house-head/spec.json` per instance: tint `Tint`, `Roof` (times `roofShade`) and `Door` (times 0.45), set `Trim`, set the `Glass` emissive intensity to the preset's glow, show one eye and one door variant, and move `Chimney` along the roof slope by the README's formula. It cross-fades `idle`, `walk`, `run` and `jump` over 0.2 seconds from movement state. Shade every character material with the island's two-step toon ramp and ink outline from `art/island/look.json`, not the three steps in `spec.json`; `art/island/README.md` says why.

While a player stands still, run the idle scheduler from `spec.json` under `idle`: pick acts by weight after a randomised gap, pick a side for sided acts (the `_mirror` clip for the other side), and play blinks on their own timer, all as additive one-shots over `idle`. During `daydream`, raise the glass glow by up to 0.65 and grow the thought bubbles as `lab.html` does. Chimney smoke spawns at `ChimneyTop`. Each player schedules independently, so a crowd never moves in sync. Remote players run the same scheduler locally; acts are cosmetic and never sent over the network. Remote players derive movement state from interpolated velocity. The name tag sits above the chimney and faces the camera.

Add `npm run build:character` (`blender -b -P art/house-head/build.py`). Also add a dev-only route `/#/dev/character` showing the 16 presets and a button per action and act, for tuning without a room.

Verify. Screenshot the dev route's 16 presets and compare against `art/house-head/reference/lineup-game.png`. Live with three contexts in different colours: screenshot all three walking, one jumping, and one standing mid-act. Measure frame time with three players before and after, and log both.
