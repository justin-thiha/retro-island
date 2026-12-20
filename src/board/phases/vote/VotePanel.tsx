import type { CSSProperties } from 'react';
import { useRetro } from '../../../app/store';
import { tieRule } from '../../../retro/agenda';
import type { PlayerView } from '../../../retro/project';
import type { Column } from '../../../retro/types';
import { COLUMN_INFO } from '../../phases';
import { mineOn, picksLeft, ranking, STANDING_LABEL } from './vote';
import './vote.css';

const pebbleWord = (n: number) => (n === 1 ? 'pebble' : 'pebbles');
/** Today's rules read "more than one on a theme if you like", as they always have. */
function stackCopy({ pebbles, maxOnOneTheme }: PlayerView['rules']): string {
  if (maxOnOneTheme === 1) return 'one on a theme at most';
  if (maxOnOneTheme >= pebbles) return 'more than one on a theme if you like';
  return `up to ${maxOnOneTheme} on one theme`;
}
const COLUMN_LABEL: Readonly<Record<Column, string>> = { well: 'Went well', improve: 'To improve', ask: 'Question' };

function Casting({ view }: { view: PlayerView }) {
  const dispatch = useRetro((s) => s.dispatch);
  const left = view.you.pebblesLeft;
  return (
    <>
      <p className="vote-note">
        You have {view.rules.pebbles} {pebbleWord(view.rules.pebbles)}. Drop them on the themes worth discussing, {stackCopy(view.rules)}. Take one back any time until the facilitator closes voting. Nobody sees your pebbles but you until then.
      </p>
      <p className="vote-left" data-vote-left={left}>
        {left} {pebbleWord(left)} left
      </p>
      <ul className="vote-themes">
        {view.themes.map((t) => {
          const mine = mineOn(view, t.id);
          return (
            <li key={t.id} className="vote-theme" data-vote-theme={t.id}>
              <span className="vote-name">{t.name}</span>
              <span className="vote-mine" aria-label={`Your pebbles on ${t.name}`} data-vote-mine={mine}>
                {'●'.repeat(mine)}
                <span className="vote-count">{mine}</span>
              </span>
              <span className="vote-buttons">
                <button type="button" className="btn primary" data-vote-cast disabled={left === 0 || mine >= view.rules.maxOnOneTheme} onClick={() => dispatch({ type: 'vote/cast', theme: t.id })}>
                  Drop a pebble<span className="sr-only"> on {t.name}</span>
                </button>
                <button type="button" className="btn" data-vote-take disabled={mine === 0} onClick={() => dispatch({ type: 'vote/take', theme: t.id })}>
                  Take one back<span className="sr-only"> from {t.name}</span>
                </button>
              </span>
            </li>
          );
        })}
      </ul>
    </>
  );
}

function Ranking({ view }: { view: PlayerView }) {
  const rows = ranking(view) ?? [];
  const picks = picksLeft(view);
  return (
    <div className="vote-ranking-wrap">
      <ol className="vote-ranking" data-vote-ranking>
        {rows.map((r) => (
          <li key={r.theme} className="vote-rank" data-rank-theme={r.theme} data-standing={r.standing}>
            <span className="vote-name">{r.name}</span>
            <span className="vote-tally" data-rank-tally={r.tally}>
              {r.tally} {pebbleWord(r.tally)}
            </span>
            <span className="vote-standing">{STANDING_LABEL[r.standing]}</span>
            {r.standing === 'running' && (
              <ul className="vote-topic-cards" aria-label={`Cards in ${r.name}`} data-topic-cards={r.theme}>
                {view.cards
                  .filter((c) => c.theme === r.theme)
                  .map((c) => (
                    <li key={c.id} style={{ '--col': COLUMN_INFO[c.column].colour } as CSSProperties} data-topic-card={c.id}>
                      <span className="vote-topic-column">{COLUMN_LABEL[c.column]}</span>
                      {c.text}
                    </li>
                  ))}
              </ul>
            )}
          </li>
        ))}
      </ol>
      <p className="vote-rule" data-tie-rule>
        {tieRule(view.rules)}
      </p>
      {picks !== null && picks > 0 && (
        <p className="vote-note">
          The facilitator picks {picks} more of the tied themes.
        </p>
      )}
    </div>
  );
}

export function VotePanel() {
  const view = useRetro((s) => s.view);
  const ungrouped = view.cards.filter((c) => c.theme === null).length;
  return (
    <div className="vote" data-vote={view.votes.kind}>
      {ungrouped > 0 && (
        <p className="vote-note" data-vote-ungrouped={ungrouped}>
          {ungrouped === 1 ? '1 card is' : `${ungrouped} cards are`} not in a theme, so {ungrouped === 1 ? 'it cannot' : 'they cannot'} get pebbles.
        </p>
      )}
      {view.votes.kind === 'open' ? <Casting view={view} /> : <Ranking view={view} />}
    </div>
  );
}
