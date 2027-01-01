import { type CSSProperties, type ReactNode } from 'react';
import { MOOD_INFO } from '../board/moods';
import { retrosText } from '../retro/carry';
import { answersText, noActionsText, votesText, type Notes, type NotesAction, type NotesCard, type NotesInsight, type NotesOpenItem, type NotesPrevious } from '../retro/notes';
import { MOODS } from '../retro/types';
import { COLUMN_LOOK, LOOK, PALETTE, type PaletteRole } from '../world/look/palette';
import { Cloud, EmptyCairn, ExperimentFlag, Flag, Island, Lantern, Monolith, MoodCairn, NumberStone, Pebbles, Plinth, Ridgeline, role, StationStone, type Station } from './art';
import { trailTile } from './stones';

const PREVIOUS_LABEL: Readonly<Record<NotesPrevious['status'], string>> = {
  open: 'Not reviewed',
  done: 'Done',
  dropped: 'Dropped',
  carried: 'Still relevant',
  rescoped: 'Re-scoped',
};

const ACTION_LABEL: Readonly<Record<NotesAction['status'], string>> = {
  draft: 'Draft',
  'not started': 'Not started',
  'in progress': 'In progress',
};

const THEME = {
  ...Object.fromEntries(Object.entries(PALETTE).map(([name, hex]) => [`--rr-${name}`, hex])),
  '--rr-ink': LOOK.outline.colour,
  '--rr-sky-top': LOOK.sky.day.top,
  '--rr-sky-horizon': LOOK.sky.day.horizon,
  '--rr-trail': trailTile(PALETTE.path, LOOK.outline.colour),
} as CSSProperties;

/** One stop on the trail: its marker stone, its ground and what was said there. */
function Stop({ station, ground, seed, children }: { station: Station; ground: PaletteRole; seed: number; children: ReactNode }) {
  return (
    <section className="rr-stop" style={{ '--rr-ground': role(ground) } as CSSProperties} data-report-stop={station}>
      <Ridgeline seed={seed} />
      <div className="rr-inner">
        <div className="rr-trail">
          <StationStone station={station} seed={seed} />
        </div>
        <div className="rr-content">{children}</div>
      </div>
    </section>
  );
}

const Title = ({ children }: { children: ReactNode }) => <h2 className="rr-title">{children}</h2>;
const Empty = ({ children }: { children: ReactNode }) => <p className="rr-empty">{children}</p>;

/** A player types the link, so only a plain web address becomes one that can be clicked. */
export function webLink(text: string): string | null {
  return /^https?:\/\//i.test(text) && URL.canParse(text) ? text : null;
}

function LinkText({ text }: { text: string }) {
  const href = webLink(text);
  return href === null ? <>{text}</> : <a href={href} target="_blank" rel="noopener noreferrer">{text}</a>;
}

function Tower({ name, votes, cards, seed }: { name: string; votes: number | null; cards: readonly NotesCard[]; seed: number }) {
  return (
    <li className="rr-tower">
      <h3 className="rr-subtitle">{name}</h3>
      {votes !== null && (
        <p className="rr-votes">
          <Pebbles count={votes} />
          {votesText(votes)}
        </p>
      )}
      <ul className="rr-cards">
        {cards.map((c, i) => (
          <li key={i} className="rr-card" style={{ '--rr-band': role(COLUMN_LOOK[c.column.colour].role), '--rr-label': COLUMN_LOOK[c.column.colour].shade } as CSSProperties}>
            <span className="rr-card-text">{c.text}</span>
            <span className="rr-card-column">{c.column.label}</span>
          </li>
        ))}
      </ul>
      <Plinth seed={seed} />
    </li>
  );
}

function Themes({ notes }: { notes: Notes }) {
  const cards = [...notes.themes.flatMap((t) => t.cards), ...notes.ungrouped];
  if (cards.length === 0 && notes.themes.length === 0) return <Empty>No cards were revealed.</Empty>;
  return (
    <>
      <ul className="rr-monoliths" style={{ '--rr-columns': notes.columns.length } as CSSProperties}>
        {notes.columns.map((column, i) => (
          <li key={column.id}>
            <Monolith paint={COLUMN_LOOK[column.colour].role} seed={i + 1} />
            <span className="rr-monolith-count">{cards.filter((c) => c.column.id === column.id).length}</span>
            <span className="rr-monolith-label">{column.label}</span>
          </li>
        ))}
      </ul>
      <ul className="rr-towers">
        {notes.themes.map((t, i) => (
          <Tower key={i} {...t} seed={i + 1} />
        ))}
        {notes.ungrouped.length > 0 && <Tower name="Ungrouped" votes={null} cards={notes.ungrouped} seed={30} />}
      </ul>
    </>
  );
}

function Todos({ list, flag }: { list: readonly NotesAction[]; flag: ReactNode }) {
  return (
    <ul className="rr-actions">
      {list.map((a, i) => (
        <li key={i} className="rr-block rr-action">
          {flag}
          <div>
            <h3 className="rr-subtitle">{a.outcome || 'Untitled'}</h3>
            <dl className="rr-facts">
              {(
                [
                  ['Owner', a.owner ?? '-'],
                  ['Due', a.due ?? '-'],
                  ['Status', ACTION_LABEL[a.status]],
                  ...(a.confidence === null ? [] : [['How sure we are', answersText(a.confidence)] as const]),
                ] as const
              ).map(([term, value]) => (
                <div key={term}>
                  <dt>{term}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
              {a.link !== null && (
                <div className="rr-fact-link">
                  <dt>Link</dt>
                  <dd>
                    <LinkText text={a.link} />
                  </dd>
                </div>
              )}
            </dl>
          </div>
        </li>
      ))}
    </ul>
  );
}

/** What the team waits on someone else for, longest first. */
function Waiting({ items }: { items: readonly NotesOpenItem[] }) {
  return (
    <ul className="rr-actions" data-report-waiting>
      {items.map((item, i) => (
        <li key={i} className="rr-block rr-action">
          {item.kind === 'experiment' ? <ExperimentFlag /> : <Flag />}
          <div>
            <h3 className="rr-subtitle">{item.outcome}</h3>
            <dl className="rr-facts">
              {[
                ['Owner', item.owner ?? '-'],
                ['Due', item.due ?? '-'],
                ['Waited', item.waited === 0 ? 'New this retro' : retrosText(item.waited)],
              ].map(([term, value]) => (
                <div key={term}>
                  <dt>{term}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
          </div>
        </li>
      ))}
    </ul>
  );
}

function Insights({ insights }: { insights: readonly NotesInsight[] }) {
  return (
    <ul className="rr-actions">
      {insights.map((n, i) => (
        <li key={i} className="rr-block rr-action">
          <Lantern />
          <div>
            <h3 className="rr-subtitle">{n.outcome || 'Untitled'}</h3>
            {n.link !== null && (
              <dl className="rr-facts">
                <div className="rr-fact-link">
                  <dt>Link</dt>
                  <dd>
                    <LinkText text={n.link} />
                  </dd>
                </div>
              </dl>
            )}
          </div>
        </li>
      ))}
    </ul>
  );
}

/**
 * The finished retro as a walk up the island: each stop of the trail holds what was said there,
 * on the ground it was said on. The board shows it and the facilitator's file is the same markup.
 */
export function Report({ notes }: { notes: Notes }) {
  const { mood } = notes;
  const waiting = notes.open.filter((i) => i.outside);
  return (
    <article className="rr" style={THEME} data-report>
      <header className="rr-head">
        <Cloud className="rr-cloud rr-cloud-a" />
        <Cloud className="rr-cloud rr-cloud-b" />
        <Island />
        <div className="rr-plaque">
          <h1 className="rr-name">Retro notes</h1>
          {notes.header !== '' && <p className="rr-for">{notes.header}</p>}
          <p className="rr-date">
            <time dateTime={notes.date}>{notes.date}</time>
          </p>
        </div>
      </header>

      <Stop station="fire" ground="sand" seed={1}>
        <Title>Purpose</Title>
        {notes.purpose === null ? <Empty>Not set.</Empty> : <p className="rr-purpose">{notes.purpose}</p>}
        {mood !== null && (
          <>
            <Title>Mood</Title>
            <ul className="rr-moods">
              {MOODS.map((m) => (
                <li key={m}>
                  {mood[m] === 0 ? <EmptyCairn /> : <MoodCairn count={mood[m]} colour={MOOD_INFO[m].colour} seed={m + 1} />}
                  <span className="rr-mood-count">{mood[m]}</span>
                  <span>{MOOD_INFO[m].label}</span>
                </li>
              ))}
            </ul>
          </>
        )}
        {notes.health !== null && (
          <>
            <Title>Health</Title>
            <dl className="rr-facts">
              {notes.health.map(({ text, total }) => (
                <div key={text}>
                  <dt>{text}</dt>
                  <dd>{answersText(total)}</dd>
                </div>
              ))}
            </dl>
          </>
        )}
      </Stop>

      <Stop station="signs" ground="grassLow" seed={2}>
        <Title>Previous actions</Title>
        {notes.previous.length === 0 ? (
          <Empty>None.</Empty>
        ) : (
          <ul className="rr-signs">
            {notes.previous.map((p, i) => (
              <li key={i} className="rr-sign" data-status={p.status}>
                <span className="rr-sign-status">{PREVIOUS_LABEL[p.status]}</span>
                <span className="rr-sign-text">
                  {p.text}
                  {p.detail !== '' && <span className="rr-detail">{p.detail}</span>}
                  {p.rescopedAs !== null && (
                    <span className="rr-detail">
                      Now: {p.rescopedAs.outcome}
                      {p.rescopedAs.detail !== '' && ` (${p.rescopedAs.detail})`}
                    </span>
                  )}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Stop>

      <Stop station="stack" ground="grassMid" seed={3}>
        <Title>Themes</Title>
        <Themes notes={notes} />
      </Stop>

      <Stop station="ridge" ground="cliff" seed={4}>
        <Title>Discussed</Title>
        {notes.discussed.length === 0 ? (
          <Empty>No topics discussed.</Empty>
        ) : (
          <ol className="rr-discussed">
            {notes.discussed.map((t, i) => (
              <li key={i}>
                <NumberStone n={i + 1} />
                <span>
                  {t.name}
                  {t.note !== null && <span className="rr-detail">{t.note}</span>}
                </span>
              </li>
            ))}
          </ol>
        )}
      </Stop>

      <Stop station="summit" ground="snow" seed={5}>
        {notes.experiments.length > 0 && (
          <>
            <Title>Experiments</Title>
            <Todos list={notes.experiments} flag={<ExperimentFlag />} />
          </>
        )}
        <Title>Actions</Title>
        {notes.actions.length === 0 ? <Empty>{noActionsText(notes)}</Empty> : <Todos list={notes.actions} flag={<Flag />} />}
        {waiting.length > 0 && (
          <>
            <Title>Waiting on others</Title>
            <Waiting items={waiting} />
          </>
        )}
        {notes.insights.length > 0 && (
          <>
            <Title>Insights</Title>
            <Insights insights={notes.insights} />
          </>
        )}
        {notes.rating !== null && (
          <>
            <Title>Worth the time</Title>
            <p className="rr-next">{answersText(notes.rating)}</p>
          </>
        )}
      </Stop>

      <Stop station="compass" ground="snow" seed={6}>
        <Title>Next facilitator</Title>
        {notes.nextFacilitator === null ? <Empty>Not chosen.</Empty> : <p className="rr-next">{notes.nextFacilitator}</p>}
      </Stop>
    </article>
  );
}
