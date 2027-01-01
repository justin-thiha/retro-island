# Retro Island critical review brief

Repository: retro-island (branch gather-yank-sfx). Read-only review: do NOT edit, commit, or create files inside the repository. You may run `npm test`, `npm run typecheck`, `npm run build`, and read anything. If you start a dev server (`npm run dev:all`) kill it when done.

Product: a 3D walk-through team retrospective (Vite, react-three-fiber, zustand, partyserver room server on Cloudflare Workers). Start with README.md, CLAUDE.md, tickets.md, docs/open-decisions.md, then src/ (src/retro is the pure state machine; src/board the flat 2D board; src/world the 3D island; src/dock the facilitator dock; src/net the protocol; server/ the room server). docs/screenshots/ shows how it looks.

Goal of the product: a genuinely immersive, engaging and productive experience for engineering teams running their retrospective. Judge it as a harsh senior product + engineering reviewer who has run real retros with real teams and has shipped real-time 3D web apps.

Rate each criterion 1-10 and justify with specific evidence (file paths, line numbers, copy strings, measured numbers). Be brutal and specific; vague praise or generic advice is worthless.

Criteria:
1. Flow: does the retro move from phase to phase naturally? Onboarding to first useful action, facilitator setup, phase transitions, time pressure, how late joiners and dropouts are handled, dead ends, endings.
2. Quality of life: friction in everyday use. Links, copying, reconnection, keyboard vs mouse, discoverability of controls, error copy, undo, defaults, mobile/trackpad, accessibility.
3. User experience: for three personas: facilitator, participant, the quiet or late participant. Is it clear what to do and why? Is the 3D metaphor pulling weight or getting in the way? Does the flat board (Tab) actually cover the same state?
4. Performance: bundle size, startup time, draw calls, shaders, per-frame allocations, network message rates, server tick, scaling to 16 players, slow laptops. Measure what you can (build output sizes, grep for useFrame hot loops, allocations in loops, etc).
5. Aesthetic consistency: does the art direction (art/house-head/spec.json, art/island/look.json, art/motion/motion.json) hold across world, board, dock, join screen, report export and copy tone? Typography, colour, motion, iconography, voice.

Output format (markdown, write it ONLY to the output path given below, nothing in the repo):

# <your model name> review
## Scores
| Criterion | Score /10 | One-line verdict |
## Top 10 failures (ranked by impact on a real team's retro)
For each: what fails, evidence (path:line or screenshot), why it matters to a team running a retro, concrete fix.
## Full suggestions list
Group by criterion. Each item: problem, evidence, fix, effort (S/M/L).
## What is genuinely good (short)
## Things you could not verify

Aim for 1500-3000 words. Spend most of your effort reading code and running things, not writing.
