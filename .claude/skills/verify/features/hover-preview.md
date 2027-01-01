# Hover preview of flags and signposts

Backend: either. Passes on SwiftShader and on Metal (`--gpu`).

Looking at an action flag at the summit or a signpost at the signs stop, within reach, shows its content in the same solid panel below the crosshair that cards use (T35), with the same 150 ms linger. An action's flag shows "Planted flag" or "Draft flag", an experiment's "Experiment", and an insight's lantern "Insight" with its words and link alone (T90). A flag shows its outcome, the owner (a name, or "the team"), the due (a date, or "next retro"; either reads "-" when there is none), and the link and progress when it has them. A signpost shows "Last retro:" and its status (Not marked yet, Done, Still relevant, Re-scoped; an experiment's read Now a habit, Kept going or Dropped once marked), the action text, owner, due, kind and how many retros it has waited (T91); a re-scoped one adds the new outcome, owner and due under "Re-scoped to". The panel reads only the player's projected view: the meshes carry an id and nothing else. A draft's furled flag (T93) previews as a draft; that variant is covered by unit tests, not here.

## Sub-features

- `signposts` each of the four statuses previews its own text, owner, due and status label; an empty owner and due on a signpost read "Not set"; only the re-scoped one carries a re-scope block, with its outcome, owner and due.
- `flags` a planted flag with a link and progress in progress shows all four facts; one with no link shows owner, due and progress and no link row.
- `leave` pitching off a signpost or a flag nulls the aim and removes the panel, and the preview log ends hidden. The look pitches down 1.1 rad, then 0.2 rad at a time (at most three more) until nothing is aimed: how far down clears a flag's pole depends on how close the walker stopped, and from 2.1 m a single 1.1 rad tilt still lands on it.

## How to get to it (user POV)

- The facilitator puts up signposts, marks them in review and the team plants flags in actions.
- Walk to the signs stop and put the crosshair on a post; walk to the summit and put it on a flag's cloth.

## Driving it with verify.mjs

Preconditions: none; the script launches `dev:all`. No `--url` mode, because `window.__retro`, `window.__world` and `window.__aim` exist only in a dev build.

- **Launch.** `node .claude/skills/verify/scripts/verify.mjs hover-preview`. One context: A (Ana, coral, facilitator through the link) sets the retro up by `window.__retro.dispatch` and does the looking, with the `watchPreview` init script logging every preview state and text into `window.__previewLog`.
- **Signposts.** A sends `previous/set` with four actions tagged by the run (one with owner and calendar due, one bare, one with a non-date due, one to re-scope), advances to review, marks done, carried and re-scoped (new outcome, owner hint `Cyd`, due `2026-11-03`) and gathers everyone at the signs from the command bar. For each post A walks to the middle of its post (`window.__world().aimables`) and looks at it; the panel must name its id with kind `signpost` and the expected status, label, text and facts. Screenshots `a-signpost-open.png`, `a-signpost-rescoped.png`. A pitches down 1.1 rad; aim and panel must go.
- **Flags.** A advances to actions, plants the re-scoped draft owned by Ana with due `2026-11-03`, a link and progress in progress, plants a second action with no owner, due or link (owner and due must read `-`), leaves the carried draft a draft, and gathers at the summit. A walks back to the summit centre before each flag, so no other flag stands in the line of sight, then walks to the flag's cloth and checks kind `flag`, stage `planted`, "Planted flag", the outcome and exactly the expected facts. Screenshots `a-flag-linked.png`, `a-flag-plain.png`. A plants an insight, walks from the centre to its lantern on the rim and checks "Insight", the words and no facts (`a-lantern.png`). A pitches down; aim and panel must go (`a-ground.png`).
- **Evidence.** `result.json` (every step with its aim and preview, the preview log, pixel stats), `errors.json`, and the five screenshots.

## Gotchas

- The done post lies flat, so its aim point is near the ground and `approach` pitches well down to it.
- A flag is drawn as two instanced meshes, cloth and pole, both named by the action id; the script aims at the higher one, the cloth.
- A visitor spawned with `?at=` in a second context did not move on key holds in this harness (keys arrived, position never changed), so the walker is the facilitator page, moved between stops by the command bar's Gather everyone, as `card-preview` does.
- The posts and flags have no collider; `approach` corrects an overshoot the same way it does for card cubes.
