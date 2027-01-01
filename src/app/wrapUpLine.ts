import type { PlayerView } from '../retro/project';
import type { WrapUpSpot } from './clientStore';

const OUTCOME_CHARS = 48;
const clip = (s: string) => ([...s].length > OUTCOME_CHARS ? `${[...s].slice(0, OUTCOME_CHARS - 1).join('').trimEnd()}…` : s);

/** What the prompt says at an action's flag or on a rating stone, or null once that read has closed. */
export function wrapUpLine(view: PlayerView, spot: WrapUpSpot): string | null {
  if (spot.at === 'stone') {
    if (view.rating.kind === 'closed') return null;
    const said = view.rating.mine === spot.score ? `You gave the retro ${spot.score} of 5.` : `Stand here to give the retro ${spot.score} of 5.`;
    return `${said} Only you see these numbers.`;
  }
  const action = view.actions.find((a) => a.id === spot.action);
  if (view.confidence.kind === 'closed' || !action) return null;
  const mine = view.confidence.mine[spot.action];
  return `Press 1 to 5: how sure are you of "${clip(action.outcome)}"?${mine === undefined ? '' : ` You said ${mine}.`}`;
}
