/poteto-mode Build ticket T96 (Stings and a mute) in this repo.

Playbook: Feature with the project playbook `.agents/playbooks/retro-ticket.md`.
Architect: no. One small synthesised mixer; the shape is below.
Branch: `t90-stings` off `main`.
Read first: `CLAUDE.md`, `tickets.md` sections T96, T71 and T95, `docs/open-decisions.md` D5, D6 and D22, `docs/research/motion-and-effects.md` sections 2 and 7, then `src/world/teleport.ts` (`primeAudio` and the horn, the pattern to follow), `src/app/settings.ts` and `SettingsPanel.tsx`, and `src/retro/project.ts` (`PlayerView`).

Context. Players are usually on a call (D6), so sound is a few short stings at the retro's beats, quiet by default and one click from silent (D22). No audio files: everything is synthesised with Web Audio, like the gather horn.

Data shape.

```ts
// src/app/sound.ts
export type Sting = 'cover' | 'banner' | 'flip' | 'celebrate' | 'horn';
export function play(sting: Sting, opts?: { step?: number }): void; // step: the flip's index, for a rising pentatonic note
export function setMuted(muted: boolean): void;
// src/world/stings.ts, pure and tested
export function stings(prev: PlayerView | null, next: PlayerView): readonly { sting: Sting; step?: number }[];
```

- One `AudioContext` and one master gain, made on the first user gesture (move `primeAudio` here); the horn plays through the same mixer.
- Quiet by default (master gain around 0.25 of full) with a "Sound" on/off setting, remembered per device.
- `stings` fires from view changes every client sees at once: phase changes (`cover` for context, vote and finish; `banner` for the rest), a reveal batch (`flip` per card, the step rising on a pentatonic scale and resetting each batch), and the celebration beats (`celebrate`). If T71, T79 or T95 has merged, call `play` from their beats instead of duplicating the diff; otherwise `stings` stands alone and they adopt it.

Files. `src/app/sound.ts` and test; `src/world/stings.ts` and test; `src/world/teleport.ts` (the horn moves onto the mixer); `src/app/settings.ts` and `SettingsPanel.tsx`; the verify feature below.

Out of scope. Music, ambient beds, positional audio, sound on routine interactions (walking, hovering, typing, dragging).

Verify.

- `npm test`, `npm run typecheck`. Unit tests for `stings`: the right sting per phase change, one `flip` per revealed card with rising steps, none on the first view, none from `myCards` or `pending`.
- A verify feature, `stings`, with its doc: with an instrumented `play`, walk a retro and assert the sequence of stings; with the setting off, none play; before any user gesture, none play and nothing throws.

      node .claude/skills/verify/scripts/verify.mjs stings
      node .claude/skills/verify/scripts/verify.mjs settings

Traps.

- No sound may fire from a player's own card or a pending count change: on a screen share it would mark when that person wrote (D5).
- Browsers refuse audio before a gesture. Never create the context at import time.
- Keep each sting under about 600 ms and well below a call's voice level; the cover and banner stings must not overlap a reveal's flip notes into a wall of sound, so duck or skip overlapping stings.
