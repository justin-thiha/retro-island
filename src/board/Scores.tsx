import { SCORES, type Score } from '../retro/types';

/** Five buttons for one 1 to 5 answer. The pressed one is the viewer's own, and only they see it. */
export function Scores({ label, mine, allowed, onScore }: { label: string; mine: Score | null; allowed: boolean; onScore: (score: Score) => void }) {
  return (
    <div className="scores" role="group" aria-label={label}>
      {SCORES.map((n) => (
        <button key={n} type="button" className="btn" data-score={n} aria-pressed={mine === n} disabled={!allowed} onClick={() => onScore(n)}>
          {n}
        </button>
      ))}
    </div>
  );
}
