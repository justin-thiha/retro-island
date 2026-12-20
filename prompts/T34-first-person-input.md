/poteto-mode Build ticket T34 (First-person camera and input modes) in this repo.

Playbook: Feature with the project playbook `.agents/playbooks/retro-ticket.md`.
Architect: no.
Branch: `t34-first-person` off `main`.
Read first: `CLAUDE.md`, `tickets.md` sections T34 and T20, `docs/open-decisions.md` D11 (with its 7 October amendment) and D12, then `src/world/camera/`, `src/world/player/`, `src/app/controls.ts` and `src/app/ControlsHint.tsx`.

Context. T20 shipped a third-person orbit rig with terrain and collider clipping. The feature grill made first person the default, because the hover HUD, voting and grabbing all aim with a crosshair. The orbit rig stays as the toggled view so people can still see their house-head. Every later world interaction (T35, T13's voting, T37, T39) aims through the one raycast this ticket builds, so its shape matters more than its polish.

Shape.

- `src/world/camera/` gains a first-person rig beside the orbit rig: eye at head height, yaw on the body, pitch clamped, mouse look under pointer lock. `CameraMode = 'first' | 'orbit'` lives in the client store and V toggles it. The switch keeps the facing direction. Both rigs read the same player transform; neither knows about stations.
- Input mode: `InputMode = 'explore' | 'typing' | 'board'` in `src/app/`, the only thing that decides where keys go. `explore` holds pointer lock and drives movement. `typing` releases the pointer and routes every key to the focused field. `board` is T04's. Focusing a text field enters `typing`; Escape or blur returns. Model it as one state with explicit transitions, not booleans spread through components.
- Hands: two rounded meshes in the player's colour attached to the first-person camera, hidden in orbit. T31 may later swap them for the house-head's own arms.
- Aim: `src/world/aim.ts` runs one raycast per frame from the screen centre against an `interactable` layer with a maximum reach (start at 4 m) and writes `{ kind, id, distance } | null` to the store. A small crosshair dot shows in first person. In orbit, aim from the camera through the screen centre the same way, measuring reach from the player.
- Settings: field of view (60 to 100) and mouse sensitivity, stored in local storage for this browser only, reached from the board.
- The T20 controls hint gains "V: switch view".

Out of scope. What anything does when aimed at (T35, T13, T37, T39). Arms from the character GLB (T31).

Verify. The verify skill loads in first person, presses V and screenshots both views with the same facing. It focuses a text field, types "wasd", and asserts the player did not move and the text arrived. It presses Escape and asserts pointer lock and movement return after a click. It places one test interactable 3 m ahead and one 6 m ahead and asserts the aim result is only the near one. Re-run T20's frame-rate check in first person.

Traps. Browsers grant pointer lock only from a user gesture and drop it on Escape themselves, so treat `pointerlockchange` as the source of truth for leaving `explore`, not your own key handler. The orbit rig's clipping raycast must not run in first person.
