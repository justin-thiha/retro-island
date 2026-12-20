/poteto-mode Build ticket T86 (Follow the facilitator) in this repo.

Playbook: Feature with the project playbook `.agents/playbooks/retro-ticket.md`.
Architect: no. Client only; the facilitator's pose already reaches every client.
Branch: `t86-follow` off `main`, after T64.
Read first: `CLAUDE.md`, `tickets.md` sections T86 and T64, `docs/open-decisions.md` D18, then `src/world/camera/CameraRig.tsx`, `src/world/camera/rig.ts`, `src/world/camera/firstPerson.ts`, `src/net/room.ts` (`sampleRemote`, line 67), `src/world/RemotePlayers.tsx` (lines 18 to 72), `src/world/stations/station.ts` (`stationAt`, line 45) and `src/board/Board.tsx`.

Context. A player can opt in to follow the facilitator: their camera trails the facilitator's view between stops, and the board follows the stop the facilitator is at. Nobody moves without choosing to (D18); gather stays the facilitator's one teleport.

Data shape.

```ts
// src/app/clientStore.ts
following: boolean;
setFollowing(on: boolean): void;
// src/world/camera/follow.ts, pure and tested
export function followTarget(fac: Pose, mode: 'first' | 'orbit'): { readonly eye: Vec3; readonly look: Vec3 };
export function facilitatorStop(fac: Pose): StationId | null;   // stationAt(fac, SPOTS)
```

- The facilitator's pose comes from `room.sampleRemote(view.facilitator, now, out)`, read in `useFrame`, as `RemotePlayers.tsx` does. Nothing new goes on the wire.
- Camera only. While following, `CameraRig` places the camera from `followTarget` and eases toward it; the player's own body and `window.__player` pose stay put, so the server sees no movement.
- First person: the camera sits behind and above the facilitator's head looking where they look. Orbit: the orbit rig's target becomes the facilitator's head.
- Stop following on any movement key, Escape, the view key, the facilitator leaving, or the role changing hands. The camera returns to the player's own rig from where it is.
- Board: when the facilitator stands at a station, the follower's board shows what that station opens (`stationById(id).open(view)` in `src/world/stations/registry.ts`) and scrolls it to the top. In Board only (T59) there is no camera, but the board still follows.
- The facilitator cannot follow themselves; the button is hidden for them.

Where the button goes. On the facilitator's name tag (the drei `Html` in `src/world/character/HouseHead.tsx` lines 373 to 378, or T58's tag overlay) and on the board header. The tag must accept a click only in pointer-unlocked modes.

Files. `src/app/clientStore.ts`; `src/world/camera/follow.ts` and test; `CameraRig.tsx`; `src/app/useInputMode.ts` or `src/app/controls.ts` for the stop keys; the name tag; `src/board/Board.tsx` (board follow); the verify feature below.

Out of scope. Following anyone but the facilitator. Moving the follower's body. A server-side follow list.

Verify.

- `npm test`, `npm run typecheck`. Unit tests for `followTarget` in both modes and for the stop conditions.
- A verify feature, `follow`, with its doc: two pages, B clicks Follow, A (the facilitator) walks from the campfire to the signposts; B's `__camera` moves with A while B's `__player` pose stays still; B's board shows the signposts panel when A arrives; B presses W and following stops. Repeat in orbit, and in `?quality=board` check only the board follows.

      node .claude/skills/verify/scripts/verify.mjs follow
      node .claude/skills/verify/scripts/verify.mjs follow --gpu
      node .claude/skills/verify/scripts/verify.mjs camera-clip

Traps.

- The camera must still respect the terrain and collider clamps (`clearReach`, `rig.ts` line 73), or a follower's camera passes through the ridge.
- The ticket says the board "scrolls to the stop the facilitator is at", but the board shows one phase panel and no map. The reading above (the panel the facilitator's station opens) is this prompt's choice; record it in the build log.
- A follower's own station prompt (`StationPrompt.tsx`) reads their own body's station, which has not moved. Hide it while following so E does not open a station the follower is not at.
