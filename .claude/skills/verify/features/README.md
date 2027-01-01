# Retro Island verification map

This directory is the maintained source for verifying what a player can do in Retro Island. Read this index, then use the matching feature file as the recipe.

| Feature | File | Command | Backend |
|---|---|---|---|
| Walk the capsule | `walk-capsule.md` | `node .claude/skills/verify/scripts/verify.mjs walk-capsule` | either |
| Controls hint | `controls-hint.md` | `node .claude/skills/verify/scripts/verify.mjs controls-hint` | either |
| Help panel | `help.md` | `node .claude/skills/verify/scripts/verify.mjs help` | either |
| Frame-rate independent movement | `frame-rate.md` | `node .claude/skills/verify/scripts/verify.mjs frame-rate` | swiftshader |
| Sea respawn | `sea-respawn.md` | `node .claude/skills/verify/scripts/verify.mjs sea-respawn` | either |
| Open sea and horizon islands | `open-sea.md` | `node .claude/skills/verify/scripts/verify.mjs open-sea` | either |
| Whirlpool exit | `whirlpool.md` | `node .claude/skills/verify/scripts/verify.mjs whirlpool` | either |
| Shoreline foam | `shore-foam.md` | `node .claude/skills/verify/scripts/verify.mjs shore-foam` | either |
| Camera clip | `camera-clip.md` | `node .claude/skills/verify/scripts/verify.mjs camera-clip` | either |
| First-person view | `first-person-view.md` | `node .claude/skills/verify/scripts/verify.mjs first-person-view` | either |
| Typing mode | `typing-mode.md` | `node .claude/skills/verify/scripts/verify.mjs typing-mode` | either |
| Aim reach | `aim-reach.md` | `node .claude/skills/verify/scripts/verify.mjs aim-reach` | either |
| Settings | `settings.md` | `node .claude/skills/verify/scripts/verify.mjs settings` | either |
| Quality tiers and automatic quality | `quality.md` | `node .claude/skills/verify/scripts/verify.mjs quality` | either |
| Phones start on the board | `phone-board-first.md` | `node .claude/skills/verify/scripts/verify.mjs phone-board-first` | either |
| Every player action by touch on the board | `phone-board.md` | `node .claude/skills/verify/scripts/verify.mjs phone-board` | either |
| The island by touch | `touch-island.md` | `node .claude/skills/verify/scripts/verify.mjs touch-island --gpu` | `--gpu` |
| Stings and a mute | `stings.md` | `node .claude/skills/verify/scripts/verify.mjs stings` | either |
| Feedback on every interaction | `feedback.md` | `node .claude/skills/verify/scripts/verify.mjs feedback` | either |
| Celebrations | `celebrations.md` | `node .claude/skills/verify/scripts/verify.mjs celebrations` | either |
| Phase transitions and the gather's iris | `transitions.md` | `node .claude/skills/verify/scripts/verify.mjs transitions` | either |
| Board shell | `board-shell.md` | `node .claude/skills/verify/scripts/verify.mjs board-shell` | either |
| Two players share one island | `two-players.md` | `node .claude/skills/verify/scripts/verify.mjs two-players [--url <page-url>]` | either |
| Shared retro with server-held secrets | `shared-retro.md` | `node .claude/skills/verify/scripts/verify.mjs shared-retro` | either |
| Command bar and secret link | `command-bar.md` | `node .claude/skills/verify/scripts/verify.mjs command-bar` | gpu |
| Facilitator console in a second tab | `console.md` | `node .claude/skills/verify/scripts/verify.mjs console` | either |
| Reflections: add, edit and reveal cards | `reflections.md` | `node .claude/skills/verify/scripts/verify.mjs reflections` | either |
| Campfire mood check and icebreaker | `campfire.md` | `node .claude/skills/verify/scripts/verify.mjs campfire` | gpu |
| Team health check | `health.md` | `node .claude/skills/verify/scripts/verify.mjs health` | gpu |
| Facilitator setup | `setup.md` | `node .claude/skills/verify/scripts/verify.mjs setup` | either |
| Retro formats | `formats.md` | `node .claude/skills/verify/scripts/verify.mjs formats` | either |
| Join, reconnect and room lifecycle | `lifecycle.md` | `node .claude/skills/verify/scripts/verify.mjs lifecycle` | either |
| Deploy skew: outdated, unknown refusals and a silent server | `deploy-skew.md` | `node .claude/skills/verify/scripts/verify.mjs deploy-skew` | either |
| Previous actions on the signposts | `signposts.md` | `node .claude/skills/verify/scripts/verify.mjs signposts` | either |
| The world reflects retro state | `world-state.md` | `node .claude/skills/verify/scripts/verify.mjs world-state` | either |
| Hover card preview | `card-preview.md` | `node .claude/skills/verify/scripts/verify.mjs card-preview` | either |
| Hover preview of flags and signposts | `hover-preview.md` | `node .claude/skills/verify/scripts/verify.mjs hover-preview` | either |
| Cluster: themes on the board, clarify by private nudge | `cluster.md` | `node .claude/skills/verify/scripts/verify.mjs cluster` | either |
| Voting and timeboxed topics | `voting.md` | `node .claude/skills/verify/scripts/verify.mjs voting` | either |
| Raise hand | `raise-hand.md` | `node .claude/skills/verify/scripts/verify.mjs raise-hand` | either |
| Emotes and reactions | `emotes.md` | `node .claude/skills/verify/scripts/verify.mjs emotes` | either |
| Follow the facilitator | `follow.md` | `node .claude/skills/verify/scripts/verify.mjs follow` | either |
| Facilitator link recovery and reclaim | `reclaim.md` | `node .claude/skills/verify/scripts/verify.mjs reclaim` | gpu |
| Room caps on cards, themes and actions | `room-caps.md` | `node .claude/skills/verify/scripts/verify.mjs room-caps` | either |
| Crystal projection | `crystal.md` | `node .claude/skills/verify/scripts/verify.mjs crystal` | either |
| House-head characters | `house-head.md` | `node .claude/skills/verify/scripts/verify.mjs house-head` | either |
| Island look | `island.md` | `node .claude/skills/verify/scripts/verify.mjs island` | either |
| Frame time with three players | `three-player-frame-time.md` | `node .claude/skills/verify/scripts/verify.mjs three-player-frame-time` | either |
| Finish retro, summit printout and notes download | `finish.md` | `node .claude/skills/verify/scripts/verify.mjs finish` | either |
| Miro copies | `miro.md` | `node .claude/skills/verify/scripts/verify.mjs miro` | either |
| Reveal authors, plates and stepped counts | `reveal-authors.md` | `node .claude/skills/verify/scripts/verify.mjs reveal-authors` | either |
| Card cubes in their writer's colour | `author-cubes.md` | `node .claude/skills/verify/scripts/verify.mjs author-cubes` | either |
| Embed in another site's page | `embed.md` | `node .claude/skills/verify/scripts/verify.mjs embed` | either |
| Installable app, offline screen and safe updates | `installable.md` | `node .claude/skills/verify/scripts/verify.mjs installable` | either |
| Action flags and the actions copy | `flags.md` | `node .claude/skills/verify/scripts/verify.mjs flags` | either |
| Wrap-up confidence votes and rating | `wrap-up-votes.md` | `node .claude/skills/verify/scripts/verify.mjs wrap-up-votes` | gpu |
| Grab, carry, place and throw | `grab.md` | `node .claude/skills/verify/scripts/verify.mjs grab` | either |
| Beach ball and paper planes | `throwables.md` | `node .claude/skills/verify/scripts/verify.mjs throwables` | either |
| Pick up, stack and throw players | `throw-players.md` | `node .claude/skills/verify/scripts/verify.mjs throw-players` | either |
| Camera framing and ink | `camera-ink.md` | `node .claude/skills/verify/scripts/verify.mjs camera-ink` | either |

`node .claude/skills/verify/scripts/verify.mjs all` runs every feature in turn without stopping and writes each verdict to `verify-evidence/baseline.json` (`feature`, `backend`, `verdict`, `ms`, `commit`, `evidence`, and `error` on a failure), keeping the other backend's entries. Add `--gpu` to any command to render with ANGLE on Metal instead of SwiftShader.

Backend says where a feature's checks mean something: `either`, `gpu` (it fails on SwiftShader for a reason its doc names) or `swiftshader` (its premise needs a slow renderer). Under `all`, a failure on a backend the doc rules out is recorded as `explained`, not `fail`, but only when its message holds the doc's named `Explained failure`; any other failure there is a `fail`. Each `baseline.json` entry also records the WebGL renderer the run got, and failed runs keep their evidence path. The other backend's entries are kept only when they ran at the same commit over the same features. A check that passes only on the GPU is not green on SwiftShader: the doc says why instead of a loosened threshold. SwiftShader timing tracks machine load, so run `all` on a quiet machine. The `--gpu` run is the baseline later tickets compare against; on a laptop the SwiftShader run is informational (T74's build log records the run and its load readings).

The pieces that decide what is ignored or explained are pure modules with tests that need no browser: lifecycle's restart error filter (`scripts/restart-errors.mjs`) and the two-players and campfire timing verdicts (`scripts/verdicts.mjs`). Run `node --test .claude/skills/verify/scripts/*.test.mjs`.

## Baseline preconditions

- Dependencies installed and the Playwright Chromium build present (see `../SKILL.md`).
- The stack is launched by `scripts/verify.mjs` through `scripts/dev-all.mjs` on ports it picked; never drive an instance this run did not start. `lifecycle` restarts the stack it launched (same ports and persist directory) and launches one more with a 60 second room TTL. The one exception is `two-players --url`, which drives a deployed page the caller names.
- The page is a dev build, so `window.__player`, `window.__camera`, `window.__ground`, `window.__input` and `window.__aim` exist, and after joining `window.__room`. Against `--url` none exists and `two-players` reads WebSocket frames instead.
- Every feature passes the join screen first. A reload returns straight to the island, because the browser keeps its player identity for the room.

## Driving conventions

- Click the canvas before sending keys. The click takes pointer lock, and movement, V and mouse look act only while the pointer is locked.
- Under pointer lock every mouse move turns the view, so click where any later drag starts.
- Send keys by `KeyboardEvent.code` with explicit down and up, and hold for a measured time.
- Read state only through the dev hooks; never mutate it. The typing fixture input and the stand-in for the browser's Escape (`document.exitPointerLock()`) are the only page writes.

## Proof and skip reporting

- Proof is screenshots around the user action plus the numbers read from the dev hooks, both in the run's evidence directory.
- Record the feature ID and evidence path with every claim.
- Report an entry point that could not be driven with the attempted command and the unmet precondition. Do not report it verified through another path.

## Feature entry contract

Each feature file starts with an H1 title and one paragraph describing the user-visible behaviour, then four H2 sections in this order: `Sub-features`, `How to get to it (user POV)`, `Driving it with verify.mjs` (starting with `Preconditions:`), and `Gotchas`.
