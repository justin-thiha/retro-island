/poteto-mode Build ticket T11 (Previous actions on the signposts) in this repo.

Playbook: Feature with the project playbook `.agents/playbooks/retro-ticket.md`.
Architect: no.
Branch: `t11-signposts` off `main`.
Read first: `CLAUDE.md`, `tickets.md` section T11, `docs/open-decisions.md` D4, then `src/retro/`. For behaviour, `reference/src/main.js` `openSign`.

Shape. A pure parser in `src/retro/previous.ts`: one action per line, fields separated by ` | ` as `text | owner | due`, owner and due optional, blank lines ignored, at most 12 actions, lines over 160 characters rejected with the line number. It is tested on its own. The dock's `review` section has a paste box and a preview of the parsed list before it is committed as an event. The board's `review` panel lists each action with three choices: done, still relevant, re-scope. Re-scope opens wording, owner and due fields. Still-relevant and re-scoped actions create draft actions linked by `from`, which T15 shows at the summit. A draft may lack an owner or date. Add a `draft` status to the reducer with a test if T02 did not, and keep the flag rule (outcome, one owner, date) for promoting a draft to a planted flag.

Verify. Unit tests for the parser, including zero lines, 13 lines, and missing fields. Live: the facilitator pastes three actions; a player marks one of each; two drafts exist with the right `from`.
