# Aim reach

Backend: either. Passes on SwiftShader and on Metal (`--gpu`).

Every frame one ray goes from the camera through the screen centre against the interactable layer (layer 1). The nearest hit within 4 m of the player's eye becomes the aim, `{ kind, id, distance }`, with distance measured from the eye; anything further is ignored and the aim is null. Later tickets (T35, T13, T37, T39) read this one result. What happens when something is aimed at is out of scope here.

## Sub-features

- `near-only` with targets at 3 m and 6 m straight ahead, the aim is the 3 m one.
- `reach` a target more than 4 m from the eye is never aimed at.
- `distance` the reported distance is from the eye to the hit point on the target's surface.
- `orbit` in orbit the ray starts at the camera but reach and distance are measured from the eye (covered by the Vitest suite).

## How to get to it (user POV)

- No interactables exist in the world yet. Dev builds accept `?probes=3,6`, which places one 0.6 by 1.6 by 0.6 box per listed distance straight ahead of the spawn along the spawn yaw, at the spawn's eye height, facing the player, tagged `{ kind: 'probe', id: 'probe-<d>' }`.

## Driving it with verify.mjs

Preconditions:

- No instance needed; the script launches its own and opens `/?probes=3,6`.

- **Launch and doctor.** Run `node .claude/skills/verify/scripts/verify.mjs aim-reach`.
- **Spawn.** It clicks the canvas to lock, reads the start position and yaw, samples `__aim()` on 20 consecutive frames and saves `spawn.png`.
- **Back off.** It holds S until the player is more than 1.5 m behind the start along the spawn facing, samples 10 frames and saves `out-of-reach.png`.
- **Walk past.** It holds W until the player is more than 3.6 m ahead of the start (through the 3 m box, which has no collider), samples 10 frames and saves `past-the-near-probe.png`.
- **Proof.** At spawn every sample is `probe-3` at 2.7 m (3 minus the 0.3 half-depth) within 0.05. Backed off, probe-3 is more than 4 m away and every sample is null. Past the near box every sample is `probe-6` at 5.7 minus the distance walked, within 0.1.

## Gotchas

- The store only takes a new aim when kind, id or the distance rounded to 0.05 changes, so samples are stable rather than jittering per frame.
- The probes stand at the spawn's eye height; the beach rises gently, so the 1.6 tall box still meets the horizontal ray after a few metres of walking.
