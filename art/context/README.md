# Context board hand-off

How the "Set the context" board screen looks. It is a campfire scene: the purpose on a sign, the icebreaker as the largest text, a fire, and a tray of five mood buttons. Tossing a log on is the mood check.

- `lab.html`: the look-dev page. Run `npm run dev` and open `/art/context/lab.html`. It holds three concepts, and the buttons above the stage switch between them. Concept A, the campfire, was chosen on 20 December 2026. B (sky lanterns) and C (weather bay) were rejected and stay in the file as history only.

## Source of truth

The look of concept A: the scene's layout, the sign and icebreaker placement, the fire growing with the count, the log art and the five stacks on close, with their labels and counts. The wording of the count line and the full-blaze message come from the lab too, except where the product must differ (see below). Build to these; never restyle in code.

## Lab scaffolding

Not to be copied into the product:

- The control row under the stage (Teammate logs a mood, Close mood check, Reset, Crew, Reduced motion) and the concept switcher.
- The invented crew size and the random teammate moods.
- Hard-coded colours and Google Fonts. The product takes colours from `art/island/look.json` through `src/world/look/palette.ts`, and mood colours from `src/board/moods.ts`.
- The `Math.random` shuffle that assigns logs to stacks. In the product the assignment must not follow arrival order or who sent a log.
- The brief colour flash on your own log. The product keeps every log plain wood until the check closes.
- The SVG-only scene and the fixed 1400 by 640 stage. The product fills the board body and works down to 390 px wide.
