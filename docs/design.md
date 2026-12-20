# Design plan

## Principle

The retro state machine is the product, and the world is one view of it. If the 3D world were the only way to add a card or vote, every weak laptop, dropped frame or lost teammate would cost minutes out of a 60-minute timebox. So there are two renderers over one shared state: the island, and a flat board anyone can toggle into with Tab.

## References

- Big Walk: chunky saturated blocks, lanky characters, co-op wandering.
- Peak: pastel scouts, stylised mountain, campfire rests.

Aim for the feel of both, not their actual designs or assets.

## World

A compact island, about 20 seconds to cross on foot, laid out as an ascending trail so that geography encodes the agenda. You know the phase by where the group is standing. The sky tracks the hour, dawn at the campfire and golden hour at the summit, as an ambient timer.

| Stop | Phase | Interaction | Min |
|---|---|---|---|
| Campfire (beach) | Set the context | Sit, toss a coloured log as a mood check. The fire shows the aggregate so nobody is singled out. | 5 |
| Signposts (trail) | Review previous actions | One signpost per prior action: knock it down (done), carry it uphill (still relevant), re-carve it (re-scope). | 5 |
| Monoliths (meadow) | Gather reflections | Three giant monoliths: went well (green), could be improved (coral), questions (blue). Press E, type a card, it lands as a face-down block. | 10 |
| Stacking ground | Cluster and clarify | Group cards on the board; the world stacks the blocks into one tower per theme. Tower height shows theme weight. | 10 |
| Ridge | Vote and discuss | Three pebbles each. Tallies stay hidden until voting closes. The top voted towers are discussed (`src/retro/agenda.ts` holds the tie rule), each with a brazier that burns down its timebox. | 20 |
| Summit | Agree actions | Plant a flag per action or experiment. A flag needs only its outcome; owner (the team by default) and due (next retro by default) are optional (D21). Insights are recorded without a flag. Spin the compass for the next facilitator. | 10 |

## Characters

Chibi figures whose head is a small house: windows are the eyes, the door is the mouth, with a roof and chimney on top. One pastel colour per person and a floating name tag.

## Facilitator layer

Controls only the facilitator sees: advance the phase, add time, reveal cards, close voting, gather everyone (soft-teleports stragglers), and at the end the full notes, copied or downloaded as Markdown or an HTML report, to keep wherever the team keeps its actions.

## HUD rules

- Four persistent elements: phase strip, timer, pebble count, contextual interact prompt.
- Typing always happens in a 2D overlay.
- Board mode is always one key away. It is also the accessibility path, the low-GPU path and the late-joiner path.
- Onboarding fits in 30 seconds: walk, interact, board.
- Voice stays on the team's existing call in v1.

## Known risks

1. Data governance. Retro content is candid internal commentary. Hosting it on Vercel plus a realtime provider puts it outside the team's existing tools. See D1.
2. Realtime. Vercel's serverless model is not a home for persistent rooms. A room provider has to hold authoritative retro state. Positions can be lossy; cards and votes cannot.
3. Novelty decay. The walk is delightful in the first retro and friction by the fourth. Mitigations: gather horn, board mode, seasonal variation.
4. Hardware. Target 60 fps on integrated graphics.
5. Art ceiling. The prototype is built from primitives in code. Matching the references needs authored assets. See D7.

## What the prototype did (history)

Single-player, in one file: procedural island, house-head characters with walk animation, five bots, all six stations interactive, face-down cards with reveal, towers, pebble voting, parking cave, flag validation, board mode, paste-ready action export, per-phase timer and sky.

## What it did not do

Multiplayer, persistence, a real facilitator role (everyone sees the dock), phase gating (every stop works in any phase), drag clustering, hidden vote tallies, per-topic timeboxes, re-scoping an old action, emotes, sitting, carrying.
