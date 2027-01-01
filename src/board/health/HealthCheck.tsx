import { useRetro } from '../../app/store';
import { answersText, healthTotals } from '../../retro/notes';
import type { HealthView } from '../../retro/project';
import { can, LIMITS } from '../../retro/rules';
import { Scores } from '../Scores';
import { averages } from './shape';
import { Radar } from './Radar';
import './health.css';

/** The health check under the campfire (T83): five buttons per statement, then a radar of the totals once it closes. */
export function HealthCheck() {
  const health = useRetro((s) => s.view.health);
  if (health.kind === 'off') return null;
  return (
    <section className="scene-tray health" aria-label="Health check" data-health={health.kind}>
      <h3>{health.kind === 'open' ? 'How are we doing as a team?' : 'How we are doing as a team'}</h3>
      {health.kind === 'open' ? <Open health={health} /> : <Closed health={health} />}
    </section>
  );
}

function Open({ health }: { health: Extract<HealthView, { kind: 'open' }> }) {
  const everyone = useRetro((s) => s.view.players.length);
  const allowed = useRetro((s) => can(s.view, 'health/score').ok);
  const dispatch = useRetro((s) => s.dispatch);
  return (
    <>
      <p className="health-note" role="status" data-health-answered={health.answered}>
        <b>
          {health.answered} of {everyone}
        </b>{' '}
        answered. Only you see your scores. 1 is not at all, 5 is completely.
      </p>
      <ol className="health-list">
        {health.statements.map(({ id, text }) => (
          <li key={id} data-statement={id}>
            <span>{text}</span>
            <Scores label={text} mine={health.mine[id] ?? null} allowed={allowed} onScore={(score) => void dispatch({ type: 'health/score', statement: id, score })} />
          </li>
        ))}
      </ol>
      <p className="health-note">Totals show once the facilitator closes the check, for each statement {LIMITS.moodHistogramMin} or more people scored.</p>
    </>
  );
}

function Closed({ health }: { health: Extract<HealthView, { kind: 'closed' }> }) {
  const totals = healthTotals(health) ?? [];
  return (
    <div className="health-result">
      <Radar now={averages(totals)} label="The team's average for each statement, from 1 to 5" />
      <ol className="health-list">
        {health.statements.map(({ id, text }) => {
          const mine = health.mine[id];
          return (
            <li key={id} data-statement={id}>
              <span>{text}</span>
              <span data-health-total>
                <strong>{answersText(health.totals[id] ?? 'too few')}</strong>
                {mine !== undefined && `. You said ${mine}.`}
              </span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
