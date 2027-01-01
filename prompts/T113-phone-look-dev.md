/poteto-mode Build ticket T113 (Phone look-dev: home screen icon, splash and touch layout) in this repo.

Playbook: Feature with the project playbook `.agents/playbooks/retro-ticket.md`. This is a design-led ticket: you build the lab, the maintainer picks the values in it, and only the picked values are committed.
Architect: no. One standalone look-dev page beside the existing labs.
Branch: `t113-phone-look-dev` off `main`.
Read first: `CLAUDE.md` (design hand-off rule), `tickets.md` sections T113, T116 and T117 and the Release 4 gates table, `docs/open-decisions.md` D17 and D24, then `art/house-head/spec.json`, `art/island/look.json` and `art/island/lab.html` (palette, toon ramp, ink, and how a lab is built), `art/motion/lab.html` and `motion.json` (how a lab exports its pick), `public/favicon.svg`, and `src/app/controls.ts` (`ALL_CONTROLS`, every control a touch layout must reach).

Context. D24: phones start on Board only, and the island opens on Low with touch controls. The app gets a manifest and can be installed. Neither T116 nor T117 may invent the art or the layout in code; this lab is where both are chosen. Gate P1 holds back every Release 4 build merge until this ticket has committed its pick.

What the lab shows.

- Icons. Three to five candidates drawn from the house-head (`spec.json`) and the island palette (`look.json`), for example the house-head's face, the island silhouette with the summit, and the campfire. Each as a plain icon and a maskable icon with the 80% safe zone drawn, at 512, 192 and 180 px (the 180 is the Apple touch icon), on a light and a dark home screen, inside the iOS rounded square and Android's circle and squircle masks, and at 48 px to check it still reads.
- Splash. Background colour and the centred mark as Chrome builds it from the manifest (background colour, 192 px icon, name), plus the status bar theme colour on light and dark.
- Touch layout. A phone frame at 390 by 844 and 360 by 780, portrait and landscape, over a still of the island, with the notch and home indicator safe areas drawn. Controls: the joystick (and its run ring at the edge), the look area, and buttons for jump, interact, take a pebble, view, board and help. Every target at least 44 px, no control inside a safe area, and the thumbs' reach shaded. A toggle shows the board's "Open the island" control from T114 in place.

Data shape. `art/phone/phone.json`, documented like `motion.json`:

```json
{
  "version": 1, "chosen": "<date>", "source": "art/phone/lab.html ...",
  "icon": { "name": "<candidate>", "plain": "icon-512.png", "maskable": "icon-maskable-512.png", "apple": "apple-touch-icon-180.png", "svg": "icon.svg" },
  "colours": { "theme": "<look.json role>", "background": "<look.json role>" },
  "touch": {
    "portrait":  { "<control>": { "anchor": "bottom-left | bottom-right | top-right | ...", "size": 0, "offset": [0, 0] } },
    "landscape": { "<control>": { "anchor": "...", "size": 0, "offset": [0, 0] } },
    "joystick": { "radius": 0, "runAt": 0.9, "deadZone": 0.12 },
    "look": { "area": "right-half | outside-controls", "sensitivity": 0 }
  }
}
```

Controls are named with `ALL_CONTROLS` ids (`jump`, `interact`, `take-pebble`, `view`, `board`, `help`) so T116 can join the two. Sizes and offsets are CSS px from the safe-area edge.

Files. `art/phone/lab.html`, `art/phone/phone.json`, `art/phone/render.mjs` (Playwright, like the other labs' render scripts), the icon PNGs and `icon.svg`, a splash render, one reference render per layout and orientation, a source and licence note for any external reference, and a line in `CLAUDE.md`'s design hand-off naming `art/phone/phone.json`.

Out of scope. Any change under `src/`, `public/` or `index.html` (T116 and T117 build to this). The facilitator's layout on a phone (D24: laptop only).

Verify.

- The page loads with no console errors at 1280 and 400 px wide, with no sideways scroll.
- `node art/phone/render.mjs` rebuilds every PNG and render, and is idempotent (a second run changes no bytes).
- `phone.json` parses, names only colour roles that exist in `look.json`, and places every control at 44 px or more, outside the safe areas, in both orientations at both sizes. Write that check into `render.mjs` so it fails loudly.
- Hand back to the maintainer to pick before committing `phone.json`; commit the lab first, the picked values second.

Traps.

- The lab is standalone HTML; it must not import from `src/`.
- A maskable icon with art outside the safe zone is cropped on Android. Draw the zone, and check the 48 px size: detail that reads at 512 vanishes at launcher size.
- iOS ignores the manifest's icons and uses the Apple touch icon, with no transparency (it fills black). Give the 180 a solid background.
- Keep the joystick on the left and look on the right in both orientations unless the maintainer picks otherwise; a layout that swaps sides between orientations trains the wrong thumb.
