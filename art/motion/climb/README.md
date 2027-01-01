# Climb motion look-dev (T105)

How the house-head climbs, set here before T109 builds it. Decisions D22 and D23.

## Files

- `climb.js`: the motion, as pure functions of values, move and time. A plain script with no imports, so the lab loads it over `file://` and node runs it. `Climb.styles` holds the candidates, which differ only in their values.
- `lab.html`: the look-dev page. Open it in a browser. It plays every move at any slope from 55 to 90 degrees and on a ladder, tunes the values, and saves and marks a chosen version the way the other labs do.
- `check.mjs`: `node art/motion/climb/check.mjs` fails unless `motion.json` holds Haul's values and `climb()` in `art/house-head/build.py` gives the same poses as `climb.js` for every move (needs Blender).
- `render.mjs`: `node art/motion/climb/render.mjs` writes one sheet per candidate and `measures.json` to `candidates/`, and fails if a house or torso enters the rock in any cycle (needs Playwright and network access for three.js).
- `candidates/`: the sheets and the measures.

## The choice

The maintainer picked **Haul** on 27 December 2026, at 3 m/s, with the stretching arm. Its values are the `climb` section of `art/motion/motion.json`, which wins over this lab. `candidates/haul.png` is the reference for every move. Build to them; never retune in code.

## The candidates

| ID | Name | Arms | Climb | Cycle | Mittens skid per hold |
|---|---|---|---|---|---|
| `scramble` | Scramble | Rigid, with a 4 cm shoulder slide | 4.0 m/s | 0.44 s | 67 cm |
| `haul` | Haul | Stretch up to 1.4 times | 3.0 m/s | 0.90 s | 9 cm |
| `hop` | Frog hop | Stretch up to 1.4 times | 3.5 m/s | 0.60 s | 11 cm |

Walking is 11 m/s. Every candidate climbs the ladder at 2.8 m/s, because each beat ends on a rung (0.35 m apart), and no mitten skids there.

## What shaped them

The arm is rigid and reaches 0.26 m, and the house in front of it is 0.64 m deep. Pressed flat to a wall, the mittens cannot touch it. Every candidate therefore leans back from its feet, so the eaves clear the rock while the mittens reach it. Haul and Frog hop also slide the shoulder and grow the reaching arm evenly in every direction, which ports to the arm bone's location and scale with no new mesh.

## The frame

Poses are in the surface's own frame: x is the character's left, y up the slope, z into the rock, and the rock is the plane z = `offset`. One pose serves every slope. One-off moves also return how the root travels, so the controller and the pose cannot drift apart. A move cross-fades from the one before over `blendS`.

Under reduced motion, `roll`, `squash`, `hopOff` and the tired tremble are 0, and the holds, timings and `surge` stay. The lab's "Preview reduced motion" button shows it.

## For T109

- Port `climb()` from `build.py`. It returns the pose and `travel`, which says how the root moves: `onto` is the way from the ground or the air onto the rock (0 to 1), `up` and `in` are metres up the slope and past the lip, `upright` turns the root from the slope to standing, `slid` is metres slid, and `launched` and `released` mark when falling starts.
- `climb()` is not in `actions()`, so the GLB has no climb clips yet. The arm bones need their location and scale animated as well as their rotation.
- Where the root starts and how it leaves:

  | Move | Root |
  |---|---|
  | Mantle | Starts `mantleRise` below the lip, measured along the slope, then moves by `travel` |
  | Let go | After `letGoCrouchS`, launches at `letGoUp` m/s up and `letGoAway` m/s away from the rock, then the controller's gravity |
  | Slip | Slides by `slid`, then at `released` (0.7 of `slipS`) falls from `2 * slipSlide / (0.7 * slipS)` m/s down and `slipAway` m/s away |
  | Ladder | `handCatch` is how far above the root the caught rung is at the start of each beat, and `footCatch` the same for a foot. Start the cycle with the root that far below a rung |

- The mittens stop up to 6 cm short of a hold: 4 cm going up, 4 cm sideways and 6 cm when tired (`miss` in `measures.json`). That is as drawn in the lab.
- In first person, `REACH` in `armPose.ts` is a rigid arm. The stretch is for the character other players see.

## Sources and licences

Every image here is an original render from `lab.html`. No external reference was used.
