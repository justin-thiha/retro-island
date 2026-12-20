/poteto-mode Build ticket T68 (Emotes and reactions) in this repo.

Playbook: Feature with the project playbook `.agents/playbooks/retro-ticket.md`.
Architect: no. Decoration lives in the toys layer (D18); the two messages are below.
Branch: `t68-emotes` off `main`, after T67, T58 and T94.
Read first: `CLAUDE.md`, `tickets.md` sections T68 and T67, `docs/open-decisions.md` D5, D17 and D18, T67's `src/toys/extras.ts`, T58's `src/app/quality.ts`, then `server/toys.ts`, `server/core.ts` (the toy request path, lines 219 to 236) and `src/net/protocol.ts`.

Context. A quick wheel of six reactions (wave, clap, plus one, laugh, thinking, heart): shown over the sender's head on the island, and as a light, anonymous count on the board's current card or topic. It sits behind T67's `emotes` extra. It is early in the cut order; keep it small.

Data shape.

```ts
// src/toys/reactions.ts
export const REACTIONS = ['wave', 'clap', 'plusOne', 'laugh', 'thinking', 'heart'] as const;
export type Reaction = (typeof REACTIONS)[number];
// client to room
{ type: 'react'; id: EventId; reaction: Reaction }
// room to everyone: the over-head moment, which names its sender
{ type: 'reaction'; player: PlayerId; reaction: Reaction }
// toys frame gains room totals for the board, which name nobody
reactionCounts?: { readonly target: { kind: 'topic'; theme: ThemeId } | { kind: 'crystal'; card: CardId }; readonly counts: Readonly<Partial<Record<Reaction, number>>> }
```

- The server checks the rate: one reaction per second per player (`ToyAuthority` keeps a last-reaction time per player, the way it kept per-player state for T43), and refuses when `emotes` is off.
- The board's target is the running topic (`view.topic`) or, when none runs, the crystal's card (`view.crystal`). The count resets when the target changes. With neither, the board shows no count.
- Over the head: reuse the name tag's position (`inst.tagY` in `src/world/character/HouseHead.tsx` line 191, or T58's tag overlay) for a short icon.

Files. `src/toys/reactions.ts`; `src/net/protocol.ts` and test; `server/toys.ts`, `server/core.ts` and `server/toys.test.ts`; `src/net/room.ts` and `src/net/toys.ts`; a wheel component (hold R in explore, and a board button); the over-head icon in the world; the board count next to the topic banner (`src/board/Topic.tsx`) and the crystal panel.

Out of scope. Reactions on individual cards in the gather or cluster boards. Sound.

Verify.

- `npm test`, `npm run typecheck`, T72's contract suite. Server tests: a second reaction within a second is refused, `emotes` off refuses, counts follow the target and reset when it changes, and the frame's counts never name a player.
- A verify feature, `emotes`, with its doc: two players, R opens the wheel, a reaction shows over the sender's head in the other page, the board count rises on the running topic, the rate limit holds, and under `?quality=low` and emulated reduced motion the icon shows without motion.

      node .claude/skills/verify/scripts/verify.mjs emotes
      node .claude/skills/verify/scripts/verify.mjs emotes --gpu
      node .claude/skills/verify/scripts/verify.mjs voting

  The playbook's frame capture applies, and adds: no frame pairs a reaction with card text, and no `reactionCounts` entry holds a player ID.

Traps.

- Keep the two channels apart. The over-head broadcast names the sender and carries no target; the board count names a target and no sender. One message with both would tie a person to a card on every client.
- R must not fire while typing; route it through the input mode (`src/app/inputMode.ts`) as the other keys are.
- Reduced motion and the tier gates come from T94's shared helper (D22). Do not add a second copy; T70, T71 and T79 use the same one.
