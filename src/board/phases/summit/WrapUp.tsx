// The board's half of the two wrap-up reads (T84): five buttons for each, and what they came to once closed.

import { useRetro } from '../../../app/store';
import { answersText } from '../../../retro/notes';
import { can, LIMITS } from '../../../retro/rules';
import type { ActionId } from '../../../retro/types';
import { Scores } from '../../Scores';

/** On the pole under one planted flag: how sure you are that it happens. The finished scene is the same for everyone, so it leaves your own number out. */
export function Confidence({ action, outcome, readOnly }: { action: ActionId; outcome: string; readOnly: boolean }) {
  const confidence = useRetro((s) => s.view.confidence);
  const allowed = useRetro((s) => can(s.view, 'confidence/vote').ok);
  const dispatch = useRetro((s) => s.dispatch);
  const mine = confidence.mine[action] ?? null;
  return (
    <div className="flag-sure" data-confidence={confidence.kind}>
      {confidence.kind === 'open' ? (
        <>
          <p>How sure are you?</p>
          <Scores label={`How sure are you that this happens, from 1, not at all, to 5, certain: ${outcome}`} mine={mine} allowed={allowed} onScore={(score) => dispatch({ type: 'confidence/vote', action, score })} />
        </>
      ) : (
        <p data-confidence-total>
          How sure we are: <strong>{answersText(confidence.totals[action] ?? 'too few')}</strong>
          {!readOnly && mine !== null && `. You said ${mine}.`}
        </p>
      )}
    </div>
  );
}

/** The scene's tray: was the retro worth it. `asksConfidence` explains the numbers under the flags once, not on each. */
export function Rating({ asksConfidence }: { asksConfidence: boolean }) {
  const rating = useRetro((s) => s.view.rating);
  const allowed = useRetro((s) => can(s.view, 'rating/give').ok);
  const dispatch = useRetro((s) => s.dispatch);
  return (
    <section className="scene-tray summit-tray" data-rating={rating.kind}>
      {asksConfidence && <p>Under each flag, say how sure you are that it happens: 1 is not at all, 5 is certain. Only you see your numbers.</p>}
      <h3>Was this retro worth the time?</h3>
      {rating.kind === 'open' ? (
        <>
          <Scores label="Was this retro worth the time" mine={rating.mine} allowed={allowed} onScore={(score) => dispatch({ type: 'rating/give', score })} />
          <p>
            1 is not at all, 5 is well worth it. {rating.answered} answered. Only you see your number. The average shows once the facilitator closes the rating, if {LIMITS.moodHistogramMin} or more answered.
          </p>
        </>
      ) : (
        <p data-rating-total>
          Worth the time: <strong>{answersText(rating.total ?? 'too few')}</strong>
          {rating.mine !== null && `. You said ${rating.mine}.`}
        </p>
      )}
    </section>
  );
}
