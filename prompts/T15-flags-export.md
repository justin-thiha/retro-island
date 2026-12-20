/poteto-mode Build ticket T15 (Action flags and the wrap-up export) in this repo.

Playbook: Feature with the project playbook `.agents/playbooks/retro-ticket.md`.
Architect: no.
Branch: `t15-flags-export` off `main`.
Read first: `CLAUDE.md`, `tickets.md` section T15, `docs/open-decisions.md` D1, D4 and D9, then `src/retro/`. For behaviour, `reference/src/main.js` `openFlag`, `plant` and `slackText`.

Shape.

- The `actions` panel lists drafts carried from T11 and planted flags. Planting needs a clear outcome, exactly one owner chosen from present players, a due or review date, an optional link, and a status. Drafts show what they are missing.
- A pure formatter in `src/retro/export.ts` turns the view into plain text: a header line typed by the facilitator, then one line per action as `outcome | owner | due | link | status`, then the next facilitator. Tested on its own. Nothing company-specific is hard-coded; the header field starts empty with a placeholder hint.
- The compass picks the next facilitator uniformly from present players excluding the current facilitator, using the reducer's injected `ctx.random`, so the server decides and everyone sees the same name.
- The dock's `actions` section holds the header field, the compass and a copy button. D4 means nothing is saved, so the copy button is the only way out. Warn once that closing the room deletes everything.

T38 later adds the read-only `done` phase and the facilitator's full-notes download. Keep this export as the fallback and keep the formatter reusable.

Verify. Unit tests for the formatter and the compass exclusion. Live: plant two flags, reject one incomplete flag, spin the compass, copy the export and compare it with the expected text.
