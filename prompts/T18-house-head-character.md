/poteto-mode Build ticket T18 (House-head character in Blender) in this repo.

Playbook: Feature with the project playbook `.agents/playbooks/retro-ticket.md`.
Architect: no.
Branch: `t18-character` off `main`.
Read first: `CLAUDE.md`, `tickets.md` section T18, `docs/open-decisions.md` D7 and D12, then the design hand-off from T32 in `art/house-head/`: `README.md` (the GLB contract), `spec.json` (the locked base, the 16 presets, materials, shading and idle timings), `reference/` (renders of every preset, the lineups and each idle act at its peak), and `lab.html` (the three.js look-dev page that made those renders; `buildCharacter` is the construction and `animate` is the motion to reproduce).

Context. The maintainer designed the character in the lab and locked it. Your job is fidelity, not design: the GLB must match the reference renders. Do not change proportions, presets or styling; if something in the spec cannot be built as given, stop and report rather than improvise. The model must be rebuildable by a script rather than hand-modelled, so changes are reviewable and repeatable (the build-the-lever principle). Check `blender --version` first. Blender 4.4 or later (including 5.x) is fine; if it is older or missing, stop and tell me, and do not substitute a different tool. Write keyframes through the slotted action API (`action.layers[0].strips[0].channelbag(slot)`, with `action.fcurves` only as a fallback on older 4.x), since the legacy `action.fcurves` path is gone in 5.x.

Shape. `art/house-head/build.py` runs headless (`blender -b -P art/house-head/build.py`), reads every dimension from `art/house-head/spec.json`, and writes `public/models/house-head.glb`. Changing the spec and rerunning must be the only way to change the model. It builds the same parts as `buildCharacter`, in the same units and from the same profiles:

- Body: the lathed pear torso with the forward belly deform, short arms tapering out to round nub hands with a thumb bump, stubby legs widening to round feet. Port the lathe point lists and the belly formula directly.
- Head: the bevelled house box, gable, roof, chimney, window eyes with frames, glass and mullions, the door mouth with its knob, and a roller-blind lid over each window.
- One GLB for all 16 presets, as `README.md` specifies: the three eye and three door variants as named meshes, a movable `Chimney` node with a `ChimneyTop` empty, and the materials `Tint`, `Roof`, `Door`, `Trim` and `Glass`.
- Armature: root, hips, spine, head, two arms, two legs, `lid.L` and `lid.R`. Rigid weights per part.
- Actions: looping `idle`, `walk`, `run` and `jump`; one-shot `tilt`, `daydream`, `look`, `wiggle`, `rock` and `blink`, authored as offsets from rest so they layer additively over `idle`; and `tilt_mirror`, `daydream_mirror` and `look_mirror`. Names exact, so `useAnimations` finds them. Bake every curve from the formulas in `animate()` (port `smooth`, `backOut`, `env` and `keys`) at 30 fps rather than hand-keying.
- Under 5,000 visible triangles for every preset; the lab's counts are in `spec.json` under `presets`.

Do not edit `package.json`; T31 adds the npm script. The same script, with `--preview`, renders PNGs to `art/house-head/preview/`: every preset at the lab's close camera, the 16-preset lineup at the game's default camera distance and at its maximum zoom out, one frame from the middle of each looping action, and each act at the moment its `reference/act-<name>.png` was taken (tilt 0.7 s, daydream 3.8 s, look 0.9 s, wiggle 0.42 s, rock 0.55 s).

Out of scope. Placing it in the world, the idle scheduler, blink timing, smoke and thought bubbles (T31).

Verify. Put each preview PNG next to the matching file in `art/house-head/reference/`; differences beyond lighting and outline thickness are bugs. Delete the GLB and rerun the script; it rebuilds without error and reports the same triangle counts. Log those counts from the script's own output. Re-import the GLB into a fresh Blender scene in the same script run and assert every action, material and variant mesh name in `README.md` exists.
