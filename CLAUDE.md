# retro-island

A 3D walk-through retrospective any team can run. Vite, react-three-fiber, static deploy on Vercel, and a room server on Cloudflare or Node.

## Ground rules

- The retro state machine is the product. The 3D world and the flat board are two views of the same state. Never put retro logic where only one view can reach it.
- Retro state is a pure TypeScript reducer with named events and no React or three.js imports. The room server and the client import the same module; React components only subscribe to it (D8).
- Card text is hidden until the facilitator reveals it, and no card is ever linkable to its author through a field, an ID, ordering or timing. The server enforces this through the projection; the client never chooses what not to draw (D5).
- No company-specific content in code, docs, fixtures or git history: no squad, team or channel names, no internal examples. The game ships the generic retrospective format; users enter their own context at runtime (D1).
- No em-dashes in docs or UI copy. Use commas, colons, parentheses or a restructured sentence.
- Commit messages carry no co-author or session trailers.
- Large changes are split into meaningful commit packages on branches merged in sequence.
- Public snapshots are produced only by `scripts/export-public.sh`, which refuses a snapshot holding a forbidden term or a machine identifier (local paths, hosting account IDs, personal emails). Never push development branches or history to the public repository, and fix a refused line on `main` rather than in the export.
- Git identity is set per repository in local config. Never set it globally.

## Design hand-off

Design-led tickets start in a look-dev page, not in code. `art/house-head/spec.json` and `art/island/look.json`, with their reference renders, are the source of truth for the character and the island. `art/motion/motion.json`, tuned in `art/motion/lab.html`, is the source of truth for card reveal and spring motion, and its `climb` section, tuned in `art/motion/climb/lab.html`, for climbing. `art/motion/fx.json`, tuned in `art/motion/fx-lab.html`, with the cover masks in `art/motion/masks/` and the renders in `art/motion/renders/`, is the source of truth for effects, the tally cover and the full-screen covers. `art/phone/phone.json`, tuned in `art/phone/lab.html`, with the icons beside it and the renders in `art/phone/renders/`, is the source of truth for the home screen icon, the splash and the touch layout on a phone. `art/island-v2/look.json`, with `layout.js` and the renders beside it, is the source of truth for the bigger island in Release 3 (T106 to T111); until T106 replaces the island, `art/island/look.json` still governs today's game. Build to them; never restyle in code.

## Working the backlog

`tickets.md` is the backlog. Work the frontier: any ticket whose blockers are all done. A ticket is done when its `docs/build-log/<id>.tsv` on `main` has a `done` row. Build each ticket from its prompt in `prompts/` (see `prompts/README.md`), which runs pstack's Feature playbook extended by `.agents/playbooks/retro-ticket.md`. `node scripts/timings.mjs` compares actual hours with estimates. All decisions are closed in `docs/open-decisions.md`; the gates at the top of `tickets.md` override frontier order.

## Who does what

This section overrides any user-level hand-off rule for this repository.

- **Agents run tickets end to end.** Outside grilling and ticket writing, an agent takes a ticket, issue or card from start to merge in poteto mode, through `.agents/playbooks/retro-ticket.md`. Grilling and ticket writing stay interactive with the maintainer.
- **Agents push, open PRs and merge their own work** once the merge bar in the playbook is met. They stop and hand back only for the cases the playbook lists.
- **Claude models do everything.** Development, verification and adversarial review run on Opus (Fable for hard bugs and performance work). Commit messages, PR descriptions, issues and other write-ups go to a Sonnet subagent. No other model provider is used here.

## Commands

    npm run dev:all
    npm run build
    npm test
    npm run typecheck

`README.md` lists the rest. The project `verify` skill drives the real app.
