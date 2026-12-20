// What the command bar's strip, drawer and confirm share.

import type { ReactNode } from 'react';
import type { PlayerView } from '../retro/project';
import { can } from '../retro/rules';
import type { Primary, RunSheet } from '../retro/runsheet';
import type { PlayerEvent, PlayerEventType, ThemeId } from '../retro/types';
import type { Confirm } from './confirm';

/** The room tools that open a panel in the drawer instead of acting at once. */
export type Tool = 'people' | 'timerLength' | 'extras';

/** The UI state the bar owns. Everything else is the run sheet's (D16). */
export interface BarState {
  readonly drawer: boolean;
  readonly confirm: Confirm | null;
  /** Which room tool's panel is open in the drawer. */
  readonly tool: Tool | null;
  /** The Finish confirm's notes header, which Copy export uses too. Kept while the board opens and closes. */
  readonly header: string;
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
  /** Reveals the waiting cards, raising Reveal anyway when the batch is too small. */
  reveal(): Promise<void>;
}

export const allowed = (view: PlayerView, type: PlayerEventType) => can(view, type).ok;

/** A button with its irreversible line directly under it (spec rules.irreversibleLine). */
export function WithLine({ line, why, children }: { line: string | null; why?: string | null; children: ReactNode }) {
  if (!line && !why) return <div>{children}</div>;
  return (
    <div className="command-irr">
      {children}
      {why && <span className="command-line why">{why}</span>}
      {line && <span className="command-line">{line}</span>}
    </div>
  );
}
