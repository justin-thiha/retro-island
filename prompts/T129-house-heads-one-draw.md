/poteto-mode Build ticket T129 (Every house-head in one draw per pass) in this repo.

Playbook: Feature with the project playbook `.agents/playbooks/retro-ticket.md`.
Architect: yes, two runners, on how per-player state reaches one draw.
Branch: `t129-house-heads-one-draw` off `main`, once T68, T71 and T79 have merged.
Read first: `CLAUDE.md`, `tickets.md` section T129, `docs/open-decisions.md` D12 (amended 31 December 2026 and 1 January 2027) and D17, `docs/audits/render-performance-2026-12-31.md`, `scripts/perf/README.md`, then `src/world/character/mergedBody.ts`, `HouseHead.tsx`, `cullBound.ts`, `src/world/RemotePlayers.tsx`, `src/world/look/InkHull.tsx`, `meshKind.ts`, `src/world/ShaderWarmup.tsx` and `src/world/drawLog.ts`.

Context. #117 merged each house-head into one skinned geometry with four draws (shadow, painted, glass, ink). Everything else at the summit is one call per pass already, so the characters are the only part of the frame that grows with the room: 60 of the 163 calls with 16 players.

Data shape. One `SkinnedMesh` per material (painted, glass) over one geometry and one `Skeleton` whose bones are the players' own `Bone` objects, so three.js's bone texture does the skinning with no custom skinning code. Each vertex carries its player's slot; a uniform array per slot holds glow, lids and shown. The merge stays a pure function of the shown players' presets, testable without a canvas.

Verify. Write the failing budget check first and watch it fail on `main` at 163. Then:

    npm test
    node scripts/perf/character-calls.mjs 11 --at summit
    node scripts/perf/character-calls.mjs 15 --at summit
    node scripts/perf/character-calls.mjs 23 --at summit   # once T122 has merged
    node scripts/perf/stills.mjs <dir> <room.json>
    node .claude/skills/verify/scripts/verify.mjs house-head
    node .claude/skills/verify/scripts/verify.mjs island

Traps. Per-character culling goes: measure that it costs nothing at the spawn view with bots behind the camera, or keep culling by hiding a slot. A join must not compile a new program mid-retro. Lids that were dropped from the index while hidden now hide through the slot, so check blinks and the ink around them. WebGL2's bone texture holds 24 players of 12 bones easily; do not hand-roll a uniform array of matrices.
