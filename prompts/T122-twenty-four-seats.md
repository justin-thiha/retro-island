/poteto-mode Build ticket T122 (Twenty-four seats, and away players in the list) in this repo.

Playbook: Feature with the project playbook `.agents/playbooks/retro-ticket.md`.
Architect: no.
Branch: `t122-twenty-four-seats` off `main`.
Read first: `CLAUDE.md`, `tickets.md` section T122, `docs/open-decisions.md` D5 and D12 (amended 31 December 2026), `art/house-head/README.md`, `spec.json` and `lab.html`, then `src/net/protocol.ts` (`PALETTE`, `PALETTE_NAMES`), `src/retro/rules.ts` (`LIMITS.players`, `player/join`), `src/app/JoinScreen.tsx`, `join.css`, `src/facilitator/Console.tsx` (`PlayerControls`) or the command bar if T64 has merged, and `src/world/character/preset.ts`.

Context. Sixteen colours and a lifetime colour lock make sixteen seats a lifetime quota: after one removal a substitute is refused. Found in the 31 December review, failure 11.

Data shape. Eight presets appended to `spec.json`, derived in the lab from its palette rules (hue spacing, the same lightness band, no two within the lab's distance threshold); `PALETTE` reads them as it reads the first sixteen. `LIMITS.players` is 24. The players list shows status `away` rows with Remove.

Hand back. Render the preview sheet (`npm run build:character` or the lab's preview export) and stop for the maintainer's eye before merging, as the playbook says for art the hand-off fixes.

Verify. `npm test` for the join and removal cases in the ticket. Then:

    node .claude/skills/verify/scripts/verify.mjs house-head
    node .claude/skills/verify/scripts/verify.mjs two-players

Traps. The report's mood and author plates, the favicon colour and the name tags all read the palette; check each with a preset above 16. Keep the join screen usable at 390 px with 24 swatches.
