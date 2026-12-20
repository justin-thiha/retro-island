import { useRetro } from '../app/store';
import type { Histogram } from '../retro/project';
import { can, LIMITS } from '../retro/rules';
import { MOODS } from '../retro/types';
import { MOOD_INFO } from './moods';

function MoodHistogram({ histogram }: { histogram: Histogram }) {
  const most = Math.max(1, ...histogram);
  return (
    <ul className="mood-histogram" data-mood-histogram={histogram.join(',')} aria-label="Team mood">
      {MOODS.map((m) => (
        <li key={m}>
          <span className="mood-track" aria-hidden="true">
            <span className="mood-bar" style={{ height: `${(histogram[m] / most) * 100}%`, background: MOOD_INFO[m].colour }} />
          </span>
          <span className="mood-count">{histogram[m]}</span>
          <span>{MOOD_INFO[m].label}</span>
        </li>
      ))}
    </ul>
  );
}

function MoodCheck() {
  const mood = useRetro((s) => s.view.mood);
  const allowed = useRetro((s) => can(s.view, 'mood/log').ok) && mood.kind === 'open';
  const dispatch = useRetro((s) => s.dispatch);
  return (
    <section className="context-block" aria-label="Mood check">
      <h3>How did the last stretch feel?</h3>
      <div className="mood-buttons" role="group" aria-label="Your mood">
        {MOODS.map((m) => (
          <button
            key={m}
            type="button"
            className="btn"
            data-mood={m}
            aria-pressed={mood.mine === m}
            disabled={!allowed}
            style={{ background: MOOD_INFO[m].colour }}
            onClick={() => dispatch({ type: 'mood/log', mood: m })}
          >
            {MOOD_INFO[m].label}
          </button>
        ))}
      </div>
      {mood.kind === 'open' ? (
        <p data-mood-count={mood.logged}>
          {mood.logged} {mood.logged === 1 ? 'log' : 'logs'} on the fire. Only the count shows until the facilitator closes the check.
        </p>
      ) : mood.histogram ? (
        <MoodHistogram histogram={mood.histogram} />
      ) : (
        <p className="placeholder" data-mood-histogram="">
          Fewer than {LIMITS.moodHistogramMin} people logged a mood, so the fire keeps it private.
        </p>
      )}
    </section>
  );
}

export function ContextPanel() {
  const purpose = useRetro((s) => s.view.purpose);
  const icebreaker = useRetro((s) => s.view.icebreaker);
  return (
    <div className="context-panel">
      <section className="context-block" aria-label="Purpose">
        <h3>Why we are here</h3>
        <p data-context-purpose className={purpose ? undefined : 'placeholder'}>
          {purpose || 'The facilitator has not set a purpose yet.'}
        </p>
      </section>
      <section className="context-block" aria-label="Icebreaker">
        <h3>Icebreaker</h3>
        <p data-context-icebreaker className={icebreaker ? undefined : 'placeholder'}>
          {icebreaker || 'The facilitator has not set an icebreaker yet.'}
        </p>
      </section>
      <MoodCheck />
    </div>
  );
}
