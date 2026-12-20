/poteto-mode Build ticket T20 (Movement and camera feel) in this repo.

Playbook: Feature with the project playbook `.agents/playbooks/retro-ticket.md`.
Architect: no.
Branch: `t20-movement` off `main`.
Read first: `CLAUDE.md`, `tickets.md` section T20. For behaviour, `reference/src/main.js` functions `rawH`, `H`, `collide`, `frame` and the trail stops in `ST`.

Context. The island geometry will be replaced by kits in T19, so the controller must not know what the ground is made of.

Shape. A `Ground` interface the controller depends on: `heightAt(x, z): number`, `isWater(x, z): boolean`, `colliders: Array<{ x: number; z: number; r: number }>`, `trail: Array<{ x: number; z: number }>`. For now one implementation ports the prototype's procedural height function and stop positions into `src/world/ground/procedural.ts`, rendered as a simple coloured terrain mesh. The controller lives in `src/world/player/`, the camera in `src/world/camera/`.

Build.

- Third-person controller: WASD and arrows, Shift to run, Space to jump, all scaled by frame delta.
- Slopes: steep ground slows or blocks; the trail stays walkable.
- Water: entering water returns the player to the nearest trail point after a short fade.
- Camera: follows with damping, mouse-drag orbit, scroll zoom between two limits, and pulls in when a raycast from the target hits terrain or a collider, so it never clips.
- Controls hint: a small overlay listing walk, interact (E) and board (Tab) that hides each line once that input has been used, remembered in local storage for this browser only.

Out of scope. Networking (T05 renders remote players), stations (T28), the character model (T31).

Verify. The verify skill holds W for 3 seconds at a throttled and an unthrottled frame rate and asserts the distance covered matches within 10 percent. It walks into the sea and asserts a respawn on the trail. It orbits the camera into the mountain and saves a screenshot showing no clipping.
