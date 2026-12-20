/poteto-mode Build ticket T78 (Facilitator console in a second tab or screen) in this repo.

Playbook: Feature with the project playbook `.agents/playbooks/retro-ticket.md`.
Architect: yes. How the console reaches the room is a contract across the room server (D16), and `architect` settles it at the start of this ticket.
Branch: `t78-facilitator-console` off `main`, after T64 and T72.
Read first: `CLAUDE.md`, `tickets.md` sections T78, T64, T69 and T63, `docs/open-decisions.md` D3, D5, D16 and D19, T61's hand-off (`art/facilitator/spec.json`, the console renders in `art/facilitator/reference/`, and `variantC` in `art/facilitator/lab.html` lines 336 to 357), T62's `src/retro/runsheet.ts`, T64's `src/facilitator/`, then `server/core.ts` and `src/net/room.ts`.

Context. The console is the hand-off's layout C: a full-page view for a second tab or screen with the agenda and its planned times, the run sheet, the room and the hands-up queue. The command bar stays; while a console is open it collapses to its pill. The cut order in `tickets.md` drops it last, because the command bar alone runs a retro; keep it to the checkboxes.

The transport, for `architect` to settle first. Record the pick and why in the build log before writing code.

- Relay through the island tab: a `BroadcastChannel` named per room. The island tab posts its `PlayerView` and the bar's open state; the console posts the facilitator's events back and the island tab dispatches them through its own `Room`. No server change. Same browser only, and the console dies with the island tab.
- Its own facilitator connection: a second socket the server accepts for the facilitator. Today a socket is a player: `join` maps the token to a `PlayerId`, and a second socket with the same token replaces the first (`server/core.ts` lines 327 to 346, `refused: replaced`). A console socket would be a new session kind, authenticated by the facilitator token (the `claim` check, lines 197 to 202), that receives the facilitator's projection (`project(state, facilitatorId)`, `src/retro/project.ts` line 151), may send the facilitator's events, and is never a player: no pose, no roster entry, no presence. It works from another device and outlives the island tab, and both hosts (the Worker and T72's Node host) must accept it.

Whichever wins, D5 holds: the console receives only what the facilitator's own view holds, and its feed shows room totals, joins and leaves only.

Data shape after the pick. The console is a second view of `runSheet(view)` plus the time plan:

```ts
interface ConsoleAgendaRow { readonly phase: OpenPhase; readonly plannedStart: number; readonly minutes: number; readonly state: 'past' | 'now' | 'next' }
function consoleAgenda(view: PlayerView, now: number): { readonly rows: readonly ConsoleAgendaRow[]; readonly overByMs: number }
```

Planned starts come from T63's `plan.minutes` and `view.startedAt`; over or under is now against the current phase's planned end. Put `consoleAgenda` in `src/retro/` with a test, since the guide (T75) reads it too.

Files. `src/facilitator/Console.tsx` and its entry (a route such as `#/r/<roomId>/console`, which `src/net/links.ts` `parseRoomHash` lines 13 to 20 must parse), the pill in T64's bar, `src/retro/` for `consoleAgenda`, and, for the socket option only, `server/core.ts`, `src/net/protocol.ts`, `src/net/room.ts`, `server/node/`, and the contract suite from T72.

Out of scope. The hands-up queue's data (T69 builds it; render its slot only if T69 has merged). Any per-person activity in the feed.

Verify.

- `npm test`, `npm run typecheck`; for the socket option, the contract suite against both hosts.
- A verify feature, `console`, with its doc: the facilitator opens the console from the bar, the bar collapses to its pill, the console drives one full phase (for example Gather: reveal, then Next) while the island tab stays open, both show the same `sheet.primary` and readiness at every step, closing the console expands the bar, and no console frame or DOM holds per-person card or mood activity.

      node .claude/skills/verify/scripts/verify.mjs console
      node .claude/skills/verify/scripts/verify.mjs console --gpu
      node .claude/skills/verify/scripts/verify.mjs command-bar

  With the socket option, the playbook's frame capture applies to the console's socket too.

Traps.

- A console socket that joins as a player would add a duplicate to the roster and the next-facilitator spin, the exact defect QA finding 14 reports for reclaim. It must never call `admit`.
- `BroadcastChannel` delivers to every tab of the origin, including another room's. Scope the channel name to the room ID, and ignore messages for other rooms.
- The pill's "Console open" must follow the console's real state. A console tab closed without a goodbye must expand the bar again (a heartbeat, or the socket's close).
