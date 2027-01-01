# Island v2 look-dev (T104)

The bigger, winding island from D23, set here before T106 builds any terrain. The maintainer picked **Big Walk bold, pushed** (`bigwalk`) on 28 December 2026: today's saturated colour with two hard toon steps, deeper shadow and heavier ink, at the new scale.

This look is for Release 3. Today's game still builds to `art/island/look.json`, which becomes history once T106 replaces the island.

## Files

- `layout.js`: the island itself. The heightfield, the six stops, the trail's control points and its height profile, the river and falls, and where each set piece sits. A plain script with no imports, so the lab loads it over `file://` and `check.mjs` runs it in node. T106 ports it to `src/world/ground/`.
- `look.json`: the hand-off. Palette by role, toon ramp, outline, sky keys, fog, sun path, shadow bias, terrain bands, the river, the trail's control points, and one entry per stop and per set piece. Where it and the lab or `layout.js` disagree, they win and the file is the bug.
- `check.mjs`: run `node art/island-v2/check.mjs`. It fails unless the trail is about 1 km (75 to 105 seconds at walking speed), every trail step is under the controller's full-speed grade, no trail sample is in water, the tunnel has at least 5 m of rock over its floor, the bridge has at least 8 m of drop to the river, every stop is in sight from the trail view, the river stays within its banks, the lighthouse stands clear of the sea, and the summit is at least 70 m. It also fails if `look.json` disagrees with the layout, lacks a palette role `art/island/look.json` has, points at something missing there, or names a render that does not exist.
- `lab.html`: the look-dev page. Open it in a browser. It opens on the chosen look and draws the layout with the house-head characters in any of the four candidate looks at any retro minute, with a view per station and per set piece.
- `render.mjs`: `node art/island-v2/render.mjs` rebuilds every reference below from `look.json` and stops if a colour, shading, outline or sky value there differs from the lab (needs Playwright and network access for three.js). With `--candidates` it writes one contact sheet per candidate instead.
- `island.png`: the whole island. `trail.png`: uphill from the signposts, where every station has to read. `sky-00.png`, `sky-30.png`, `sky-60.png`: the trail view at dawn, day and golden hour.
- `stations/<id>.png`: one study per station, at the middle of its phase.
- `set-pieces/<id>.png`: `switchbacks`, `bridge` (with the falls), `tunnel`, `arch` and `lighthouse`.
- `candidates/<id>.png`: the four candidates as the maintainer saw them when picking, kept as history. They predate the two fixes below.

## The layout

| | |
|---|---|
| Island | About 2.5 times the first island's width, coast at about 222 m from the centre |
| Trail | 1000 m, 91 seconds at walking speed, steepest step 0.30 (full speed is up to 0.35) |
| Stops | Same order and phases: campfire on the south-west beach (1 m), signposts (10 m), monoliths on the hill meadow (19 m), stacking ground across the gorge (25 m), ridge on the massif's shoulder (61 m), summit on the spire (110 m) |
| Set pieces | Switchbacks up the spire, the rope bridge over the gorge with the falls upstream, the cave tunnel through the wall north of the stacking ground, the stone arch between the ridge and the spire, the lighthouse on the west headland at the end of a spur off the beach path |

The trail never needs a climb (D23). The faces between the switchback legs, the gorge walls, the tunnel wall and the spire are steeper than walking allows, and those are T109's climbing shortcuts.

The bridge and the tunnel spans are not carved into the terrain: the heightfield runs under the bridge and over the tunnel, and the trail's height there is a straight line between the span's ends. That is the ground T107's walk surfaces have to provide.

## The candidates

| ID | Name | In short |
|---|---|---|
| `epic` | Epic golden hour | Warm, dramatic, two hard steps, red rock, deep sea |
| `painterly` | Painterly storybook | Soft pastels, four steps, fine line on props only, hazy sky |
| `tropical` | Lush tropical | Jungle greens, turquoise water, white sand and cliffs, a green summit |
| `bigwalk` | Big Walk bold, pushed | The control: today's look with deeper shadow and heavier ink |

The maintainer picked `bigwalk`.

New palette roles beside the first island's: `foam`, `mist`, `rope`, `lighthouse`, `lighthouseTrim` and `lamp`. Water, foam, mist, flames and the lamp are never outlined.

## What the pick changed

The picked look had two rough spots, in all four candidates, and review found two more faults. The trail, stops and set pieces did not move.

- **Gorge walls.** The stripes and jagged edges by the water had four causes. The shadow bias was too small for walls almost edge-on to the sun. The gaps between the bridge planks cast a ladder of shadow. The bank bent right at the waterline, where the terrain grid could not follow it. Sand was painted by height alone, even on steep banks. The bank now runs on under the water, the deck casts one band, and steep ground is always rock. The falls also stand clear of the rock behind them.
- **Summit block.** Its blank face was a jump in the terrain: ground beside the trail followed only the nearest leg, so between two legs it dropped up to 15 m at once and drew as one flat sheet. The face now climbs from one bench to the other in buttresses. Snow lies on the ledges and the top, and steep faces show rock like the rest of the spire.
- **River and lighthouse.** The river above the falls hung 7 to 9 m over the hillside; it now runs in a channel, so the falls start at the gorge rim and drop 13 m instead of 21 m. The lighthouse stood on ground below the sea and its door was buried; it now has level ground at 3 m.

## What T106 and T108 should know

- By (119, -100) two legs of the trail run 4 m apart with 16 m of height between them, so the ground there is a near-vertical wall whatever the terrain does.
- The ground also steps at each end of the tunnel, where the carved trail stops and the uncut wall begins. At the south mouth the hillside covers the lower left of the rock frame. T107 and T108 open the ground there when they build the walk-in tunnel.
- Things already chosen for today's island (the experiment flag, insight lantern, rating stones, topic sign, five-column monoliths, toys and more) are listed under `carriedOver` in `look.json`. Their shapes stay defined in `art/island/look.json`; their positions need setting on the new stops. The summit has about 5 m of flat ground round its centre, less than today's.
- The candy tree crowns are not part of this look. The candy roles stay in the palette for the toys and the experiment flag.

## Sources and licences

Every image here is an original render from `lab.html`. No external reference image was used.
