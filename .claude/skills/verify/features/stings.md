# Stings and a mute

Backend: either. Passes on SwiftShader and on Metal (`--gpu`).

Short synthesised sounds mark the beats everyone sees at once (T96, D22): a cover as the retro starts, on entering vote and at the finish, a banner on the other phase changes, a rising note per card at a reveal, and a celebration when the mood check or voting closes and at the finish. The gather's chain yank and horn play through the same mixer. All of it is quiet, starts only after a gesture on the page, and goes silent with the Sound box in the board's settings, which this browser remembers. Nothing one player does makes a sound (D5).

## Sub-features

- `beats` each phase change, reveal and close plays its sting, and a finish plays the cover then the celebration.
- `flips` a reveal plays one note per card, 0.11 seconds apart, and the writers of different cards hear the same notes.
- `silent` logging a mood, writing a card, the pending count's refresh and casting a pebble play nothing.
- `mute` with Sound off nothing plays, the horn included, and a reload keeps it off.
- `gesture` a page nobody has clicked or typed in makes no audio context and plays nothing.
- `levels` every sting reaches the speakers, and each stays under half the horn's peak.

## How to get to it (user POV)

- Join a room and click anywhere. Sounds follow the facilitator through the retro.
- To mute, open the board, press the gear button and untick Sound.

## Driving it with verify.mjs

Preconditions: none; the script launches `dev:all`. No `--url` mode, because `window.__retro` and `window.__stings` exist only in a dev build.

- **Launch.** Run `node .claude/skills/verify/scripts/verify.mjs stings`. Three browser contexts: A (Ana, facilitator), B (Ben) and C (Cyd). An init script wraps `AudioContext` to count contexts and samples the peak of everything connected to the speakers every 20 ms.
- **No gesture.** B reloads after joining and acts only through `window.__retro.dispatch`. At the end B must have no audio context and no sting.
- **Mute.** C unticks Sound in the settings (`c-sound-off.png`). After two stings in A, C must have none and an output peak of 0. C reloads and opens the board, A gathers and advances, and C must still be silent. Then C ticks Sound again.
- **Walk.** A goes from the campfire to the finish. After each step `window.__stings` in A, and in C once its sound is on, must hold exactly the expected stings a second later.
- **Reveal.** A writes two cards, B and C one each, and the pending counts refresh, all in silence. A reveals; A and C must each hear steps 0 to 3, 0.11 seconds apart.
- **Levels.** Each sting's sampled peak in A must be over 0.02 and, but for the horn, under half the horn's.
- **Evidence.** `result.json` (the stings per step and the peaks), `errors.json` and the screenshot.

## Gotchas

- A sting that would start over another is skipped, so the script lets each finish (a gather lasts 1.9 seconds) before the next step.
- A page that joins through the join screen has been clicked, but the listeners that start audio attach only once the island shows, so it still needs one more gesture.
- What the sounds are like to hear is not checked: the script proves which play, when and how loud.
- A dropped connection that comes back plays nothing for what it missed. `src/world/stings.test.ts` covers that, not this feature.
