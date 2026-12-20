/poteto-mode Build ticket T10 (Campfire mood check and icebreaker) in this repo.

Playbook: Feature with the project playbook `.agents/playbooks/retro-ticket.md`.
Architect: no.
Branch: `t10-campfire` off `main`.
Read first: `CLAUDE.md`, `tickets.md` section T10, `docs/open-decisions.md` D1 and D5, then `src/retro/project.ts`. For copy, `reference/src/main.js` `MOODS` and `openMood`.

Shape. The `context` panel shows the facilitator's purpose line, the reminder "Be candid and kind", the icebreaker prompt, and five mood logs to choose from (changeable). Until the mood check closes, the fire shows only how many logs are on it, growing as people toss them. Closing it (a dock button, or leaving `context`) shows the histogram, and only if at least three were logged. A running mean would leak each new person's mood by subtraction, so there is none. The dock's `context` section has two text fields, purpose and icebreaker, empty by default. No purpose or icebreaker text is hard-coded (D1); placeholder hints are fine.

Verify. Unit: before close the projection holds only a count; after close with two moods it holds no histogram; with three it holds the histogram. Live with three contexts: the facilitator sets purpose and icebreaker and both appear for everyone; frame capture shows no mood values before close.
