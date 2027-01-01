// The command bar's confirms (spec.json confirm), as one table: what each says and the
// event its yes sends. Replacing signposts is setup's confirm (T63), raised from Edit setup.

import type { PlayerView } from '../retro/project';
import { leftoverDrafts, LIMITS, prevPhase } from '../retro/rules';
import type { RunSheet } from '../retro/runsheet';
import type { PlayerEvent, PlayerId } from '../retro/types';
import { BAR_COPY, fill } from './copy';
import { finishHeader, notesContent } from './files';
import type { BarState } from './parts';

export type Confirm =
  | { readonly kind: 'advanceNotReady' }
  | { readonly kind: 'back' }
  | { readonly kind: 'finish' }
  | { readonly kind: 'revealAuthors' }
  | { readonly kind: 'closeRoom' }
  | { readonly kind: 'removePlayer'; readonly player: PlayerId; readonly name: string }
  | { readonly kind: 'revealAnyway' };

export interface ConfirmBox {
  readonly text: string;
  /** A second line under the question. */
  readonly sub: string | null;
  /** The Finish confirm's notes header field. */
  readonly field: { readonly label: string; readonly hint: string; readonly value: string } | null;
  readonly yes: string;
  readonly no: string;
  /** The irreversible line under the yes button, when yes is itself an irreversible action. */
  readonly line: string | null;
  /** What yes sends. `header` is the Finish confirm's field. */
  readonly event: (header: string) => PlayerEvent;
}

const C = BAR_COPY.confirm;

export function confirmBox(c: Confirm, sheet: RunSheet, view: PlayerView, { header, downloaded }: Pick<BarState, 'header' | 'downloaded'>): ConfirmBox {
  const plain = { sub: null, field: null, line: null };
  switch (c.kind) {
    case 'advanceNotReady':
      return { ...plain, ...C.advanceNotReady, text: fill(C.advanceNotReady.text, { notReady: sheet.ready ? '' : sheet.notReady }), event: () => ({ type: 'phase/advance' }) };
    case 'back': {
      const prev = prevPhase(view.phase);
      return {
        ...plain,
        yes: C.back.yes,
        no: C.back.no,
        text: fill(C.back.text, { prevLabel: prev === null ? '' : BAR_COPY.phases[prev] }),
        sub: view.topic === null ? null : C.back.topicRunning,
        event: () => ({ type: 'phase/back' }),
      };
    }
    case 'finish': {
      const { planted, dropped } = leftoverDrafts(view.actions);
      return {
        ...plain,
        text: C.finish.text,
        sub: planted + dropped === 0 ? null : fill(C.finish.drafts, { toPlant: planted, toDrop: dropped }),
        yes: C.finish.yes,
        no: C.finish.no,
        field: { label: C.finish.field, hint: C.finish.fieldHint, value: finishHeader(view, header) },
        event: (typed) => ({ type: 'retro/finish', header: typed }),
      };
    }
    case 'revealAuthors':
      return { ...plain, ...C.revealAuthors, event: () => ({ type: 'authors/reveal' }) };
    case 'closeRoom': {
      const { text, yes, no, notDownloaded, changed, unchanged } = C.closeRoom;
      const sub = downloaded === null ? notDownloaded : downloaded === notesContent(view, header) ? unchanged : changed;
      return { ...plain, text, sub, yes, no, event: () => ({ type: 'room/close' }) };
    }
    case 'removePlayer':
      return {
        ...plain,
        ...C.removePlayer,
        text: fill(C.removePlayer.text, { name: c.name }),
        line: BAR_COPY.irreversible['player/remove'],
        event: () => ({ type: 'player/remove', player: c.player }),
      };
    case 'revealAnyway':
      return {
        ...plain,
        ...C.revealAnyway,
        text: fill(C.revealAnyway.text, { revealMinCards: LIMITS.revealMinCards, revealMinAuthors: LIMITS.revealMinAuthors }),
        line: BAR_COPY.irreversible['cards/reveal'],
        event: () => ({ type: 'cards/reveal', force: true }),
      };
  }
}

/** spec confirm.back.when: Back asks first only while a topic runs or this phase's timer has started. */
export function backAsks(sheet: RunSheet): boolean {
  const clock = sheet.clock;
  return clock !== null && (clock.of === 'topic' || clock.state !== 'idle');
}
