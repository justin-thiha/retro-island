# House-head hand-off

The design source of truth for the player character. T18 builds the GLB from it and T31 puts it in the world. Build to it; never restyle in code.

## Files

- `spec.json`: the locked base design, the six fields that vary, the 16 presets, materials, shading and every idle timing.
- `lab.html`: the look-dev page the design was made in. `buildCharacter` is the construction and `animate` is the motion. Open it in a browser to see any preset or act live.
- `reference/`: renders from the lab. `close.png`, `game.png` and `far.png` show preset 1 at the lab's three cameras. `presets/01.png` to `16.png` show each preset at the close camera. `lineup-game.png` and `lineup-far.png` show all 16 together. `act-<name>.png` shows each idle act at its peak.
- `holds/`: the holding poses, one sheet per item, with `clearance.json`. `node art/house-head/render-holds.mjs` writes them, and fails if an item or its mitten touches the head or `spec.json` differs from the lab.

## Holding poses

A card and the ball sit in both hands, low in front. A plane is pinched by its keel in the right hand, wings level and nose up. `HOLD` in `lab.html` is the pose, `hold` in `spec.json` mirrors it, and the lab's Holding poses view shows them all. Items shrink in the hand: a card to 0.2 m, a plane to half size, the ball to two thirds.

The arm is rigid and reaches 0.26 m from the shoulder, and the head's underside is just above the shoulder, so a mitten cannot rise past about 0.4 m. Overhead and shoulder-height holds would need a longer arm.

`clearance.json` gives the worst value over one whole loop of each motion, in metres: `head` from item to head, `mittenToHead`, `mittenToItem` (negative where the mitten presses into the item), `legs`, `body` (negative where a card presses into the belly), `ground`, and `drift`, how far the item moves from its first position (a jump's includes the lift). Idle acts pause while something is held, because a tilt would swing the head into it; blinking goes on.

The flag a player holds up at an action in the wrap-up vote (issue #109) stands in the right mitten, out to the side. Its pole passes through the fist and leans out past the eaves, tall enough to fly the cloth above them: 1.2 m over the grip, where first person keeps the 0.68 m of `heldFlag` in `art/island/look.json`. The cloth points out to the right for everyone else and turns about the pole to the holder's own camera, staying on the outer side so that it never crosses the head or a chimney. Only the holder sees the number, which is on both faces. `clearance.json` measures the pole and the cloth at 9 turns, against the chimney of every preset.

## The design in one paragraph

A chibi body under a house head. The head is about as tall as the body. The torso is a pear with a forward pot belly and no neck, the arms are short and reach only the hip, the hands are round nubs with a thumb bump, and the legs are stubby, set apart and toed out on little round feet. The head is a bevelled box with a gabled roof, a chimney, two window eyes and a door mouth. Every player shares this base. Only colour, window shape, door shape, trim colour, chimney position and window glow change, and each palette colour has one fixed preset of those.

## What the GLB must contain

One GLB serves all 16 presets. A player is the base plus a preset, applied at runtime.

- **Variant meshes.** `Eyes_square`, `Eyes_round` and `Eyes_arched` (both eyes: frame, glass and mullions), and `Door_square`, `Door_round` and `Door_arched` (door and knob). T31 shows one of each per preset.
- **Chimney.** A `Chimney` node (stack and cap) that T31 moves along the roof slope: `x = chimneyX * house.width`, `y = house.height + rh * (1 - |x| / ow) + chimneyHeight / 2 - 0.04` relative to the head, with `rh = house.width * roofPitch` and `ow = house.width / 2 + roofOverhang`. Its `z` is fixed at `-house.depth * 0.12`. An empty `ChimneyTop` child marks where smoke spawns.
- **Materials.** `Tint`, `Roof`, `Door`, `Trim` and `Glass`, as `spec.json` describes. `Tint`, `Roof` and `Door` are authored white so the app multiplies in the colour. `Smoke` lives in the app.
- **Armature.** Root, hips, spine, head, two arms and two legs, plus `lid.L` and `lid.R` (the window blinds, scaled on Y from the top of the frame).
- **Actions.** Looping `idle` (breathing and weight shift), `walk`, `run` and `jump`. One-shot `tilt`, `daydream`, `look`, `wiggle`, `rock` and `blink`, authored as offsets from the rest pose so they layer additively over `idle`. The sided acts (`tilt`, `daydream`, `look`) also ship mirrored as `tilt_mirror`, `daydream_mirror` and `look_mirror`.

Every curve comes from `animate()` in `lab.html`. Port its easing helpers (`smooth`, `backOut`, `env`, `keys`) and bake the same formulas to keyframes rather than hand-keying.

Climbing is the exception: `climb()` in `build.py` ports `art/motion/climb/climb.js`, takes its values from `art/motion/motion.json`, and is not baked into the GLB yet (T109).

## What stays in the app (T31)

The idle scheduler (act weights, gaps and random side), blink timing, the glow boost during a daydream, chimney smoke, and the daydream thought bubbles. The bubbles are plain `Smoke` spheres on the side away from the chimney, so their side depends on the preset; `bubbles` in `lab.html`'s `buildCharacter` gives their positions and `animate` their timing. `spec.json` under `idle` holds the numbers.

## Building the GLB

    npm run build:character
    blender -b -P art/house-head/build.py -- --preview

Needs Blender 4.4 or later, because the script writes keys through the slotted action API. The first command runs `build.py`, which reads `spec.json`, builds the character from an empty scene, writes `public/models/house-head.glb`, then re-imports it into a fresh scene and asserts the contract: every mesh, material, bone and action name above, each preset's triangle count against `spec.json`, the chimney's offset from the head joint, rolled-up blinds at rest, and every one-shot starting at rest. Any miss exits non-zero. It then compresses the GLB in place with `gltf-transform meshopt`, which keeps every node, skin, material and action. The second command renders `preview/` from the re-imported GLB, with file names that mirror `reference/`, and leaves the GLB uncompressed, so run the first command again before committing.

Geometry ports three.js r169, the version the lab loads, so every preset's triangle count equals the lab's. Every bone points straight up with no roll, so a bone's axes are the lab's axes and each rest rotation in the GLB is identity.

Decided deviations from the contract above:

1. Lid pivots. `lid.L` and `lid.R` scale on Y from the top of the window frame, but an arched frame's top sits 0.015 higher than a square or round one. One bone pair cannot pivot at both, so arched blinds hang from an extra pair, `lid_arched.L` and `lid_arched.R`, keyed identically in every action. The blinds are their own meshes, `Lids_square`, `Lids_round` and `Lids_arched`, so the app can hide them while closed as the lab does (`visible = lid > 0.02`) and an outline pass never draws a collapsed blind.
2. Idle loop. The lab's breathing and weight shift have no short common period, so `idle` runs five breaths (about 14.96 s) with the weight shift at 0.84 rad/s instead of 0.85 so that it closes on two cycles.
3. Round windows and doors keep r169's near-duplicate closing point on the ellipse, so their counts equal the lab's exactly.

How the app layers acts: make each one-shot additive with `AnimationUtils.makeClipAdditive(clip, 0)` (reference frame 0, which is the rest pose), then play it with additive blending over `idle`. A clip only carries the channels it moves, so bones it leaves alone keep whatever `idle` gives them. Additive layers sum, so a blink during `daydream` or `wiggle` would push a blind past the frame; the lab takes the larger of the two lids, so skip or clamp blinks while an act's blinds are down.
