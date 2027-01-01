// What the command bar's strip, drawer and confirm share.

import type { ReactNode } from 'react';
import type { PlayerView } from '../retro/project';
import { can } from '../retro/rules';
import type { Primary, RunSheet } from '../retro/runsheet';
import type { PlayerEvent, PlayerEventType, ThemeId } from '../retro/types';
import type { Confirm } from './confirm';
import { BAR_COPY } from './copy';

/** The room tools that open a panel in the drawer instead of acting at once. */
export type Tool = 'people' | 'timerLength' | 'extras' | 'facilitatorLink';

/** The UI state the bar owns. Everything else is the run sheet's (D16). */
export interface BarState {
  readonly drawer: boolean;
  readonly confirm: Confirm | null;
  /** Which room tool's panel is open in the drawer. */
  readonly tool: Tool | null;
  /** The Finish confirm's notes header as typed, kept while the board opens and closes. Null until something is typed. */
  readonly header: string | null;
  /** What the notes last downloaded in this tab said (files.ts notesContent), which Close room compares with the notes now. */
  readonly downloaded: string | null;
  /** The tied theme chosen for a pick primary. */
  readonly pick: ThemeId | null;
}

/** What the strip, drawer and confirm share: the sheet, the bar's state and the moves that need both. */
export interface BarActions {
  readonly view: PlayerView;
  readonly sheet: RunSheet;
  readonly state: BarState;
  set(patch: Partial<BarState>): void;
  send(event: PlayerEvent): Promise<unknown>;
  ask(confirm: Confirm): void;
  advance(): void;
  back(): void;
  primary(p: Primary): Promise<void>;
  downloadNotes(): void;
  /** Reveals the waiting cards, raising Reveal anyway when the batch is too small. */
  reveal(): Promise<void>;
}

export const allowed = (view: PlayerView, type: PlayerEventType) => can(view, type).ok;

/**
 * The hands-up queue (T69), oldest first, each with a Lower button. Renders nothing while the
 * queue is empty, which it always is outside a running topic (spec rules.handsOnlyInTopic).
 * Names only: no card, check or count sits in it, so no hand is matched to a card (D5).
 */
export function Hands({ actions, heading }: { actions: BarActions; heading: ReactNode }) {
  const { sheet, view, send } = actions;
  if (sheet.hands.length === 0) return null;
  return (
    <>
      {heading}
      <ol className="command-hands" data-hands="">
        {sheet.hands.map((h, i) => (
          <li key={h.player} data-hand={h.player}>
            <span className="command-hand-n">{i + 1}</span>
            <span className="command-swatch" style={{ background: h.colour }} aria-hidden="true" />
            <span className="command-name">{h.name}</span>
            <button
              type="button"
              className="btn"
              aria-label={`${BAR_COPY.lowerHand} ${h.name}`}
              data-command="lower-hand"
              disabled={!allowed(view, 'hand/lower')}
              onClick={() => void send({ type: 'hand/lower', player: h.player })}
            >
              {BAR_COPY.lowerHand}
            </button>
          </li>
        ))}
      </ol>
    </>
  );
}

/** The note at the fourth action or experiment (T93), with its Dismiss for the whole room. */
export function RunNudge({ actions }: { actions: BarActions }) {
  const { sheet, view, send } = actions;
  if (sheet.nudge === null) return null;
  return (
    <div className="command-row" data-run-nudge="">
      <p className="command-note">{sheet.nudge}</p>
      <button type="button" className="btn sm" data-command="dismiss-nudge" disabled={!allowed(view, 'nudge/dismiss')} onClick={() => void send({ type: 'nudge/dismiss' })}>
        {BAR_COPY.extra.dismissNudge}
      </button>
    </div>
  );
}

/** A button with its line directly under it (spec rules.irreversibleLine). */
export function WithLine({ line, children }: { line: string | null; children: ReactNode }) {
  if (!line) return <div>{children}</div>;
  return (
    <div className="command-irr">
      {children}
      <span className="command-line">{line}</span>
    </div>
  );
}
