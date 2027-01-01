// The gentle note at the fourth action or experiment (D21). Derived from the outcomes, so nothing
// ever refuses a fifth, and read by the board and the run sheet so they never disagree.

import type { PlayerView } from './project';
import { hasOutcome, isTodo } from './rules';
import type { Action } from './types';

export const NUDGE = 'Teams that pick one to three get more of them done.';

/** Four or more actions and experiments, drafts with text included, since Finish plants those. Insights are nothing to get done. */
export const nudgeAtFour = (actions: readonly Action[]): boolean => actions.filter((a) => isTodo(a) && hasOutcome(a)).length >= 4;

/** The note to show now, or null: only while the room agrees its actions, and not once the facilitator has dismissed it. */
export const nudgeOf = (view: Pick<PlayerView, 'phase' | 'actions' | 'nudgeDismissed'>): string | null =>
  view.phase === 'actions' && !view.nudgeDismissed && nudgeAtFour(view.actions) ? NUDGE : null;
