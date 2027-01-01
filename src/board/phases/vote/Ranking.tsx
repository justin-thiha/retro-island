import { useId, type CSSProperties } from 'react';
import { useRetro } from '../../../app/store';
import { useRunsRoom } from '../../../app/useRunsRoom';
import { BAR_COPY } from '../../../facilitator/copy';
import { tieRule } from '../../../retro/agenda';
import type { PlayerView } from '../../../retro/project';
import { can } from '../../../retro/rules';
import type { ThemeId } from '../../../retro/types';
import { AuthorPlate } from '../../AuthorPlate';
import { columnStyle } from '../../columnStyle';
import { Brazier, Pebble } from './art';
import { pebbleWord } from './Casting';
import { picksLeft, plinthColumns, ranking, stackHeight, STANDING_LABEL, type Ranked } from './vote';

function RankedPlinth({ view, row: r, rank }: { view: PlayerView; row: Ranked; rank: number }) {
  const runsRoom = useRunsRoom();
  const dispatch = useRetro((s) => s.dispatch);
  return (
    <li className="vote-plinth" data-rank-theme={r.theme} data-standing={r.standing}>
      <span className="vote-block">
        <span className="vote-rank">{rank}</span>
        <span className="vote-name">{r.name}</span>
        <span className="vote-standing">{STANDING_LABEL[r.standing]}</span>
      </span>
      <span className="vote-zone">
        {Array.from({ length: stackHeight(r.tally) }, (_, i) => (
          <Pebble key={i} at={i} />
        ))}
        <span className="vote-tally" data-rank-tally={r.tally}>
          {r.tally}
          <span className="sr-only"> {pebbleWord(r.tally)}</span>
        </span>
      </span>
      {runsRoom && r.standing !== 'running' && can(view, 'topic/start').ok && (
        <button type="button" className="btn vote-start" data-start-topic onClick={() => dispatch({ type: 'topic/start', theme: r.theme })}>
          {BAR_COPY.extra.startTopic}
          <span className="sr-only"> {r.name}</span>
        </button>
      )}
    </li>
  );
}

/** The stacks in ranked order: the agenda the votes made, then every other theme. */
export function Ranking({ view, width }: { view: PlayerView; width: number }) {
  const moreId = useId();
  const rows = ranking(view) ?? [];
  const suggested = rows.filter((r) => r.suggested);
  const more = rows.filter((r) => !r.suggested);
  const tallest = Math.max(1, ...rows.map((r) => stackHeight(r.tally)));
  const list = (group: readonly Ranked[], first: number) => ({
    className: 'vote-plinths',
    start: first,
    style: { '--cols': plinthColumns(group.length, width) } as CSSProperties,
    children: group.map((r, i) => <RankedPlinth key={r.theme} view={view} row={r} rank={first + i} />),
  });
  return (
    <div className="vote-ranking" style={{ '--tallest': tallest } as CSSProperties} data-vote-ranking>
      {suggested.length > 0 && <ol aria-label={BAR_COPY.extra.suggestedTopics} {...list(suggested, 1)} />}
      {more.length > 0 && (
        <>
          <h3 id={moreId} className="scene-sign vote-more">
            {BAR_COPY.extra.moreThemes}
          </h3>
          <ol aria-labelledby={moreId} data-more-themes {...list(more, suggested.length + 1)} />
        </>
      )}
    </div>
  );
}

export function RuleTray({ view }: { view: PlayerView }) {
  const picks = picksLeft(view);
  return (
    <section className="scene-tray vote-tray" aria-label="How topics are picked">
      <p className="vote-rule" data-tie-rule>
        {tieRule(view.rules)} The facilitator can start any other theme too.
      </p>
      {picks !== null && picks > 0 && <p className="vote-picks">The facilitator picks {picks} more of the tied themes.</p>}
    </section>
  );
}

/** The running topic with its cards by column. Its clock and its note are the banner's (Topic.tsx). */
export function TopicStage({ view, theme }: { view: PlayerView; theme: ThemeId }) {
  const cards = view.cards.filter((c) => c.theme === theme);
  return (
    <section className="vote-topic" aria-label="Now discussing">
      <header>
        <Brazier heat={1} />
        <div>
          <p>Now discussing</p>
          <h3>{view.themes.find((t) => t.id === theme)?.name}</h3>
        </div>
      </header>
      <div className="vote-topic-columns" data-topic-cards={theme}>
        {view.format.columns.map(({ id, label }) => {
          const inColumn = cards.filter((c) => c.column === id);
          if (inColumn.length === 0) return null;
          return (
            <div key={id} style={columnStyle(view.format, id)}>
              <h4>{label}</h4>
              <ul>
                {inColumn.map((c) => (
                  <li key={c.id} data-topic-card={c.id}>
                    {c.author && (
                      <div>
                        <AuthorPlate author={c.author} />
                      </div>
                    )}
                    {c.text}
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </div>
    </section>
  );
}
