/poteto-mode Build ticket T123 (One visual system: fonts, join screen and overlays) in this repo.

Playbook: Feature with the project playbook `.agents/playbooks/retro-ticket.md`.
Architect: no.
Branch: `t123-one-visual-system` off `main`.
Read first: `CLAUDE.md` (design hand-off), `tickets.md` section T123, `art/facilitator/lab.html` (the type pair and backdrops), `art/island/look.json` (sky and sea), then `src/board/board.css` (tokens at the top), `src/app/join.css`, `src/app/JoinScreen.tsx`, `ControlsHint.tsx`, `ExploreOverlay.tsx`, `StationPrompt.tsx`, `WhirlpoolPrompt.tsx`, `App.tsx` (`RoomStatusBadge`), `src/board/phases/summit/summit.css` and `src/report/reportFile.ts` (how the report loads Fredoka), and `public/favicon.svg`.

Context. The board declares Fredoka and Figtree and loads neither; the join screen and the in-world overlays each have their own style. Found in the 31 December review, failures 12 and the aesthetic list A0 to A2.

Data shape. No state. A `src/app/tokens.css` imported once at the root, with the fonts from `@fontsource/fredoka` and `@fontsource/figtree` (add the latter to `package.json`). The report keeps its inline font because the file must work offline.

Files. `tokens.css`, `join.css`, the five overlay components (replace their inline styles with the HUD chip classes), `package.json`, `src/embed.tsx` or `main.tsx` for the import.

Verify. Build, then screenshots at 1280 by 720 and 390 by 844 of the join screen and of the island with every overlay up, saved under `verify-evidence/`. Run every feature that reads overlay text:

    node .claude/skills/verify/scripts/verify.mjs controls-hint
    node .claude/skills/verify/scripts/verify.mjs board-shell
    node .claude/skills/verify/scripts/verify.mjs card-preview

Traps. The embed build serves fonts beside the script, so the font URLs must go through `assetUrl` or be inlined. Restyle the command bar and console only through the tokens; their layout is T64's and stays.
