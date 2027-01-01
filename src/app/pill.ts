import { PHASE_INFO } from '../board/phases';
import type { Offer } from './useOffer';
import { WORDING } from './touch';

export interface Pill {
  readonly line: keyof typeof WORDING;
  readonly text: string;
  /** Tapping it does what E does. The rest only inform. */
  readonly acts: boolean;
}

const pill = (line: keyof typeof WORDING, fill: Readonly<Record<string, string | number>> = {}): Pill => ({
  line,
  acts: WORDING[line].acts,
  text: WORDING[line].text.replace(/\{(\w+)\}/g, (_, key: string) => String(fill[key] ?? '')),
});

/** What the interact pill says, the first line that applies in phone.json's order, or null with nothing to say. `whirlpool` is null away from it. */
export function pillOf(
  { view, following, target, reading, station, open, spot, here }: Pick<Offer, 'view' | 'following' | 'target' | 'reading' | 'station' | 'open' | 'spot' | 'here'>,
  whirlpool: 'open' | 'closed' | null,
): Pill | null {
  if (following) return pill('following');
  if (target !== null) {
    const left = view.you.pebblesLeft;
    return left === 0 ? pill('voteEmpty') : pill('vote', { left, theme: view.themes.find((t) => t.id === target)?.name ?? '' });
  }
  if (reading) return pill('notes');
  if (spot?.at === 'flag' && view.confidence.kind === 'open' && view.actions.some((a) => a.id === spot.action)) {
    const score = view.confidence.mine[spot.action];
    return score === undefined ? pill('flag') : pill('flagGiven', { score });
  }
  if (spot?.at === 'stone' && view.rating.kind === 'open') return pill(view.rating.mine === spot.score ? 'stoneGiven' : 'stone', { score: spot.score });
  if (station && open) {
    if (open.kind === 'crystal') return pill('crystal');
    return open.kind === 'board' ? pill('station', { phase: here }) : pill('closed', { phase: PHASE_INFO[open.opensIn].label });
  }
  if (whirlpool !== null) return pill(whirlpool === 'open' ? 'whirlpoolOpen' : 'whirlpoolShut');
  return null;
}
