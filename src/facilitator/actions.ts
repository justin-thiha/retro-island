// The facilitator's moves, shared by the command bar and T78's console: one run sheet, one
// set of confirms, one pick. Each layout keeps its own UI state; neither decides readiness.

import { useState } from 'react';
import { useRetro } from '../app/store';
import { useNow } from '../board/Timer';
import type { PlayerView } from '../retro/project';
import { runSheet, type RunSheet } from '../retro/runsheet';
import type { PlayerEvent } from '../retro/types';
import { backAsks } from './confirm';
import { download, notesContent, notesFile } from './files';
import type { BarActions, BarState } from './parts';

const CLOSED: BarState = { drawer: false, confirm: null, tool: null, header: null, downloaded: null, pick: null };

/**
 * The facilitator's run sheet at render time. Re-renders every 250 ms while a clock runs, unless
 * the caller passes its own `now` and ticks itself (the console, once a second).
 */
export function useRunSheet(view: PlayerView, now?: number): RunSheet {
  const ticking = view.topic !== null || view.timer.kind === 'running';
  const own = useNow(ticking && now === undefined);
  return runSheet(view, now ?? own);
}

/** rules.onePrimary: the primary while it is to do and not soft, otherwise Next (or Finish) once the room is ready; none under a confirm. */
export function suns(sheet: RunSheet, confirmOpen: boolean): { readonly primary: boolean; readonly next: boolean } {
  const primary = !confirmOpen && sheet.primary !== null && !sheet.primary.soft;
  return { primary, next: !confirmOpen && sheet.ready && !primary };
}

/** The run sheet, the layout's state and every move that needs both, for the view in the nearest RetroProvider. `now` as for useRunSheet. */
export function useFacilitatorActions(now?: number): BarActions {
  const view = useRetro((s) => s.view);
  const dispatch = useRetro((s) => s.dispatch);
  const [state, setState] = useState<BarState>(CLOSED);
  // A new phase starts with the panels shut and no stale confirm or pick; the drawer stays, and so does the header until a finish has taken it.
  const [seenPhase, setSeenPhase] = useState(view.phase);
  if (seenPhase !== view.phase) {
    setSeenPhase(view.phase);
    setState((s) => ({ ...s, confirm: null, tool: null, pick: null, header: view.phase === 'done' ? null : s.header }));
  }
  const sheet = useRunSheet(view, now);
  const set = (patch: Partial<BarState>) => setState((s) => ({ ...s, ...patch }));

  // A not-ready confirm the room has caught up with has nothing left to name: drop it, so a later
  // card cannot bring back a question the facilitator never asked again.
  if (state.confirm?.kind === 'advanceNotReady' && sheet.ready) setState((s) => ({ ...s, confirm: null }));
  const confirm = state.confirm?.kind === 'advanceNotReady' && sheet.ready ? null : state.confirm;
  // A chosen tie that has started (or is no longer a choice) is spent.
  const pick = state.pick !== null && sheet.pick.some((c) => c.theme === state.pick) ? state.pick : null;
  if (pick !== state.pick) setState((s) => ({ ...s, pick: null }));
  const send = (event: PlayerEvent) => dispatch(event);
  const reveal = async (event: PlayerEvent) => {
    const refused = await send(event);
    // With nothing counted there is nothing to force. The count can lag a card just written, so the bar shows its age.
    if (refused?.code === 'batch-too-small' && sheet.waiting > 0) set({ confirm: { kind: 'revealAnyway' }, drawer: false });
  };

  return {
    view,
    sheet,
    state: { ...state, confirm, pick },
    set,
    send,
    ask: (c) => set({ confirm: c, drawer: false }),
    advance: () => (sheet.ready ? void send({ type: 'phase/advance' }) : set({ confirm: { kind: 'advanceNotReady' }, drawer: false })),
    back: () => (backAsks(sheet) ? set({ confirm: { kind: 'back' }, drawer: false }) : void send({ type: 'phase/back' })),
    primary: async (p) => {
      if (p.event === null) {
        // A pick needs its theme, chosen beside the checks.
        if (p.type === 'topic/start' && pick !== null) void send({ type: 'topic/start', theme: pick });
        else set({ drawer: true });
        return;
      }
      await reveal(p.event);
    },
    downloadNotes: () => {
      const { text, name } = notesFile(view, state.header, Date.now());
      download(text, name, 'text/markdown');
      set({ downloaded: notesContent(view, state.header) });
    },
    reveal: () => reveal({ type: 'cards/reveal', force: false }),
  };
}
