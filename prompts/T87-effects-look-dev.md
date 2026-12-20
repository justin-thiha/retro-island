/poteto-mode Build ticket T87 (Effects look-dev) in this repo.

Playbook: Feature with the project playbook `.agents/playbooks/retro-ticket.md`. This is a design-led ticket: you build the lab, the maintainer picks the values in it, and only the picked values are committed.
Architect: no. One standalone look-dev page beside the existing labs.
Branch: `t87-effects-look-dev` off `main`.
Read first: `CLAUDE.md` (design hand-off rule), `tickets.md` sections T87, T71, T79, T95 and T94, `docs/open-decisions.md` D5, D17 and D22, `docs/research/motion-and-effects.md` sections 6 and 7, then `art/motion/lab.html` and `art/motion/motion.json` (the pattern to follow), `art/island/lab.html` and `art/island/look.json` (toon ramp, ink, palette), `art/house-head/spec.json` (smoke), and `src/world/look/toon.ts` and `InkHull.tsx` (how the game draws the same look).

Context. D22 says effects are tuned in a look-dev page before code, as card motion was. This lab is to effects what `art/motion/lab.html` is to card motion. Its output, `art/motion/fx.json` and the cover masks, is what T71, T79 and T95 build to.

What the lab shows, each on a small patch of island with the real toon ramp (two steps, `gradientMap` from `look.json`), ink colour and palette:

- Spawn poof: eroding toon spheres, a ground ring, star sparkles.
- Landing impacts: ring, dust and sparks, for a pebble, a flag, a toppling signpost, a beach ball and a thrown player (with the 60 to 100 ms freeze).
- The tally-cover break: a cover shape over a tower, pre-fractured into 6 to 12 chunks with darker inner faces, freeze, launch, shrink away.
- Confetti (world and board), campfire sparks, summit fireworks.
- The three phase covers (context, vote, finish) and the teleport iris, with an in, hold and out timeline and a stepped edge.

Controls per effect: count, lifetime, size bands, speed and drag, gravity, colour roles, blend mode, erosion, freeze length, plus a High, Medium and Low view side by side (D22: Medium halves particles, Low none, covers become a 150 ms fade). A reduced-motion toggle. A frame counter that proves the page draws only while something plays. A JSON export, as the motion lab has.

Data shape. `art/motion/fx.json`, documented like `motion.json`:

```json
{
  "version": 1, "chosen": "<date>", "source": "art/motion/fx-lab.html ...",
  "effects": { "<name>": { "count": 0, "lifeMs": 0, "sizes": [0, 0, 0], "speed": [0, 0], "drag": 0, "gravity": 0,
                           "colours": ["<look.json role>"], "blend": "opaque | normal | additive",
                           "freezeMs": 0, "tiers": { "medium": 0.5, "low": 0 }, "notes": "" } },
  "covers": { "context": { "mask": "masks/context.png", "inMs": 0, "holdMs": 0, "outMs": 0 }, "vote": {}, "finish": {}, "teleport": {} },
  "quarks": { "adopted": false, "reason": "" }
}
```

Files. `art/motion/fx-lab.html`; `art/motion/fx.json`; `art/motion/masks/` (greyscale PNGs, black covers first, 16-bit or dithered, and a reference render per mask); a reference render of the tally cover; `art/island/look.json` only if a colour role is added (through `art/island/lab.html`); a line in `CLAUDE.md`'s design hand-off naming `fx.json`.

Out of scope. Any change under `src/`. Sound.

Verify.

- The page loads with no console errors at 1280 and 400 px wide, with no sideways scroll, and plays every effect; the frame counter stands still when idle.
- `fx.json` parses and names only colour roles that exist in `look.json`.
- The three.quarks verdict follows D22's trigger: adopted only if a chosen effect needs ribbon trails, frame-blended flipbooks or sub-emitters that a single pooled draw cannot produce. Write the reason either way.
- Hand back to the maintainer to pick values before committing `fx.json`; commit the lab first, the picked values second.

Traps.

- The lab is a standalone HTML page with three.js from a pinned CDN build, like the island lab; it must not import from `src/`.
- Flames, glows and sparks go on the no-ink layer; opaque puffs and chunks take the outline. Additive blending burns to white on the pastel island, so keep it to flame and spark cores.
- A cover is one flash pair. Never chain covers faster than one a second, and keep saturated red off full-screen colour (WCAG 2.3.1).
