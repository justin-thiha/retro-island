/poteto-mode Build ticket T55 (Remove the egg weapons) in this repo.

Playbook: Feature with the project playbook `.agents/playbooks/retro-ticket.md`.
Architect: no. This removes a contract; it adds none.
Branch: two branches, in order. `t55-eggs-client` off `main` for the first PR. `t55-eggs-wire` off `main` after the first PR has merged and its site is deployed.
Read first: `CLAUDE.md`, `tickets.md` section T55 and the Release 2 gates table, `docs/open-decisions.md` D18 and D11, `docs/build-log/T43.tsv` (what T43 added and why), `.github/workflows/worker.yml` (which paths redeploy the room server), then the files below.

Context. D18 removes the egg weapons: they were one team's joke. T55's client half is one of the three conditions of gate R1. The weapons reach every layer, so the removal ships in two PRs, and the order matters. The client goes first: once its site is live, no client sends `fire` or draws an egg, and the old room server keeps working with it. The wire and the room server go second, after the maintainer has deployed that site with `npx vercel deploy --prod` (Git deployments are off). A room server without the egg messages then never meets a client that still sends them. Grabbing cards, carrying and throwing players, and the first-person arms keep working through both PRs.

Data shape after both PRs.

- `ToyRef` in `src/toys/model.ts` line 7 has one kind, `card`; `KINDS` (lines 17 to 21) loses `weapon`.
- The toys frame is `{ type: 'toys', on, carried, riders? }` with no `eggs` field: `src/net/protocol.ts` lines 217 to 225 and `ToysFrame` in `server/toys.ts` lines 23 to 29.
- `RoomRecord` in `server/record.ts` lines 11 to 18 has no `eggs` field. `decodeRecord` (lines 32 to 50) already copies only the fields it names, so a stored `eggs: 'off'` is dropped on load, and `save` in `server/core.ts` lines 384 to 397 never writes it again. Old records keep loading through `decodeRecord`; the version stays 1.

PR 1, the client half (`t55-eggs-client`).

- Delete `src/world/toys/Weapons.tsx`, `src/world/toys/Eggs.tsx`, `src/world/toys/WeaponLab.tsx`, `src/world/toys/weaponModels.ts` and `src/world/player/impulse.ts` (only `Eggs.tsx` calls `kickSelf`; drop its listener in `src/world/player/Player.tsx` line 19).
- `src/world/World.tsx` lines 30, 33, 383 and 384; the `#/dev/weapons` route in `src/app/main.tsx` lines 11 and 12.
- The grip pose and hand gesture: `Hold` loses `grip` in `src/world/character/armPose.ts` lines 54 to 57 and 183; `src/world/camera/FirstPersonArms.tsx` lines 16 and 32 to 33.
- Aim and keys: `weapon` in `src/world/aim.ts` lines 7 and 8, `src/world/toys/GrabKeys.tsx` lines 81 and 101, `src/world/toys/intent.ts` lines 4, 16 and 24, `src/world/toys/Holdables.tsx` line 99 (skip any weapon toy an old server still sends rather than drawing it).
- HUD and prompts: `armed` in `src/app/clientStore.ts` lines 2, 26 to 27, 38 and 73; `armedControls` in `src/app/controls.ts` lines 1 and 25 to 30 and `src/app/ControlsHint.tsx` lines 3 and 51 to 52; the weapon prompt in `src/app/StationPrompt.tsx` lines 3, 35 and 65 to 68.
- Dock toggle: `EggsControl` and its row in `src/dock/sections.tsx` lines 112 to 123 and 669; `eggs` and `setEggs` in `src/app/store.ts` lines 15 to 17, 39 to 42 and 52; `fire` and `setEggs` in `src/net/retroRoom.ts` lines 10, 41 to 44 and 119 to 120; the `egg` frame handler in `src/net/room.ts` lines 34, 76 and 281 (ignore the frame instead).
- The verify skill: the `egg-weapons` feature (`.claude/skills/verify/features/egg-weapons.md`, `eggWeapons` and its helpers at `.claude/skills/verify/scripts/verify.mjs` lines 7027 to 7200, the `FEATURES` entry at line 7378, the comment at line 898) and its mentions in `.claude/skills/verify/SKILL.md` lines 49, 78 and 83.
- Keep in PR 1: `src/net/protocol.ts`, `src/toys/weapons.ts`, `src/toys/model.ts`, `server/`, `src/board/rejections.ts` lines 63 and 64, and `art/island/look.json`. The old room server still sends `egg` frames and weapon toys, and the client must still parse them.

PR 2, the wire half (`t55-eggs-wire`).

- `src/net/protocol.ts`: the import at line 12, `eggs-off` and `too-fast` (lines 100 to 103 and 259), `fire` and `eggs` messages (lines 185 to 188), the frame field (lines 223 to 224), the `egg` message (lines 227 to 230), and their parse and encode cases (lines 392, 404, 496 to 498, 570 to 572).
- `server/toys.ts`: lines 18, 21, 28, 60 to 61, the `weapon` row at 80 to 85, the shot state at 99 to 100, the `eggs` constructor argument and getter at 106 and 113 to 115, the `eggs` and `fire` cases at 131 to 140, line 143, the comment at 171, `fire` from line 199, and line 343.
- `server/core.ts` lines 153, 232 and 393; `server/record.ts` lines 16, 17 and 48; delete `server/eggs.test.ts`, `src/toys/weapons.ts` and `src/toys/weapons.test.ts`; `src/toys/model.ts` lines 4 to 7 and 19 to 20; `src/net/toys.ts` line 12; `src/board/rejections.ts` lines 63 and 64; the `egg` and `yolk` roles in `art/island/look.json` lines 32 and 33; the T43 cases in `src/net/protocol.test.ts` from line 421.
- A record test in `server/record.test.ts`: a record saved with `eggs: 'off'` decodes, the room runs, and the next saved record has no `eggs` key.
- Mark T43 `cut` in the tracker in `tickets.md` (line 482) and append a row to `docs/build-log/T43.tsv` naming D18 as the reason. `prompts/README.md` allows marking a cut ticket in the tracker.

Out of scope. The extras set that replaces the grabbing flag (T67). Any change to card grabbing or player throwing.

Verify.

- Each PR: `npm test`, `npm run typecheck`, `npm run build`.
- PR 1, with the old server still in the tree:

      node .claude/skills/verify/scripts/verify.mjs grab
      node .claude/skills/verify/scripts/verify.mjs throw-players
      node .claude/skills/verify/scripts/verify.mjs first-person-view
      node .claude/skills/verify/scripts/verify.mjs controls-hint
      node .claude/skills/verify/scripts/verify.mjs facilitator-dock

  Also drive a hostile old-server case: use `window.__room.sendRaw` from a second page to send a `fire` frame and confirm the PR 1 client stays error-free when the `egg` broadcast arrives.
- PR 2: the same features plus `two-players`, `shared-retro` and `lifecycle`, with the playbook's frame capture (no frame holds `eggs`, `egg` or a weapon toy). Run the ticket's grep and record its output in a log row:

      git grep -niE '\begg|weapon|yolk|knockback' -- src server .claude art/island/look.json

- Add `--gpu` runs once T74 has merged.

Traps.

- The record test must spell the old key, and the ticket's grep matches it. Keep that one literal in `server/record.test.ts`, run the logged grep with `':!server/record.test.ts'` added, and say so in the PR. Do not disguise the word to pass the grep.
- `.github/workflows/worker.yml` redeploys the room server for any change under `src/net/`, `src/toys/` or `art/island/look.json`. PR 1 touches `src/net/room.ts` and `src/net/retroRoom.ts`, so merging it also redeploys the Worker; that deploy is harmless only if PR 1 leaves the wire unchanged. Check `git diff main -- server src/net/protocol.ts src/toys` is empty before opening PR 1.
- `src/toys/weapons.ts` seeds weapon spots from the island. Deleting it must leave `src/world/ground/` and the island's seeded layout unchanged; `island` verify catches a shift.
- One ticket gets one `done` row. Append `pause` after PR 1 with "client half open, waiting for merge and deploy", a new `start` when PR 2 begins, and `done` after PR 2.
