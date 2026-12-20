/poteto-mode Build ticket T26 (TypeScript and R3F scaffold, prototype retired to reference) in this repo.

Playbook: Feature with the project playbook `.agents/playbooks/retro-ticket.md`.
Architect: no.
Branch: `t26-scaffold` off `main`.
Read first: `CLAUDE.md`, `tickets.md` section T26, `docs/open-decisions.md` D8.

Context. D8 chose a rebuild, not a port. The prototype becomes the behaviour spec under `reference/`, and the new app grows from a capsule on a plane.

Shape. Folder layout, each folder owning one concern:

- `src/retro/` holds the pure reducer (T02). No React or three imports, ever.
- `src/net/` holds the room client (T05).
- `src/world/` holds R3F scene code.
- `src/board/` holds the flat DOM board (T04).
- `src/app/` holds the React root, routing between join screen and room, and the zustand store that mirrors the room's projected view.
- `server/` holds the Cloudflare Worker (T05).

Steps.

1. `git mv index.html src reference/` (adjust so `reference/` holds the old `index.html`, `src/main.js`, `src/style.css`). Exclude `reference/` from TypeScript and the build.
2. Scaffold Vite React TypeScript at the root. Install `react`, `react-dom`, `three`, `@react-three/fiber`, `@react-three/drei`, `@react-three/postprocessing`, `postprocessing`, `zustand`, and dev `typescript`, `@types/react`, `@types/react-dom`, `@types/three`, `vitest`. Use current versions; three is no longer pinned.
3. `tsconfig` strict, `noUncheckedIndexedAccess` on.
4. Scripts: `dev`, `build`, `preview`, `test` (`vitest run`), `typecheck` (`tsc -b --noEmit`).
5. The app renders a full-window R3F canvas: a ground plane, a sky colour, one capsule you move with WASD and arrows, a follow camera. Keep it small; T20 owns movement feel.
6. Add a Vitest test in `src/retro/` that reads every file under `src/retro/` and fails if any imports `react`, `three` or `@react-three`. That encodes the CLAUDE.md rule as a check.
7. Update the README run commands and layout section. `vercel.json` stays valid for Vite.
8. Run `/create-verification-skill` to generate `.claude/skills/verify/` for this web app, driving it with Playwright and Chromium. Its feature map starts with one entry: walk the capsule.

Out of scope. Any retro logic, networking or art.

Verify. `npm run build`, `npm test`, `npm run typecheck` all pass. The verify skill launches the app, presses W for one second, and saves before and after screenshots showing the capsule moved. The Vercel preview for the PR shows the same.

Traps. Vite only builds the root `index.html`, but TypeScript will still type-check `reference/` unless excluded. Keep the old `.gitignore` entries.
