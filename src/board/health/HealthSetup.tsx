// The health check in the facilitator's setup (T83): choosing its statements, and last retro's totals from
// the pasted notes beside this one's.

import { useId } from 'react';
import { HEALTH_BANK, HEALTH_STATEMENTS, parseStatements, STATEMENT_MAX } from '../../retro/health';
import { answersText, healthTotals, type NotesStatement } from '../../retro/notes';
import type { PlayerView } from '../../retro/project';
import { can } from '../../retro/rules';
import { fill, SETUP_COPY } from '../setup/copy';
import { averages, compare } from './shape';
import { Radar } from './Radar';
import './health.css';

const C = SETUP_COPY.health;

/** One statement being edited. The key outlives a reorder, so focus stays with its row. */
export interface DraftRow {
  readonly key: number;
  readonly text: string;
}
export type HealthDraft = readonly DraftRow[];

let nextKey = 0;
const rowOf = (text: string): DraftRow => ({ key: nextKey++, text });

/** The room's statements as rows. Read again on every render until an edit, so the keys go by place. */
export const healthDraft = (view: PlayerView): HealthDraft => (view.health.kind === 'off' ? [] : view.health.statements.map((s, i) => ({ key: -1 - i, text: s.text })));

/** The draft as the room would store it, or null when it is no valid check. */
export const draftStatements = (draft: HealthDraft): readonly string[] | null => parseStatements(draft.map((r) => r.text));

/** The room would take health/set now, as far as the view knows: the campfire, and nobody has answered. */
export const healthOpen = (view: PlayerView): boolean =>
  can(view, 'health/set').ok && (view.health.kind === 'off' || (view.health.kind === 'open' && view.health.answered === 0));

export const sameStatements = (texts: readonly string[], view: PlayerView): boolean => {
  const now = view.health.kind === 'off' ? [] : view.health.statements;
  return texts.length === now.length && texts.every((t, i) => t === now[i]!.text);
};

export function HealthPicker({ view, draft, onDraft }: { view: PlayerView; draft: HealthDraft; onDraft: (draft: HealthDraft) => void }) {
  const labelId = useId();
  const open = healthOpen(view);
  const on = open ? draft.length > 0 : view.health.kind !== 'off';
  const full = draft.length >= HEALTH_STATEMENTS.max;
  const used = new Set(draft.map((r) => r.text.trim().toLowerCase()));
  const swap = (i: number, j: number) => onDraft(draft.map((r, k) => (k === i ? draft[j]! : k === j ? draft[i]! : r)));
  return (
    <div className="health-setup" role="group" aria-labelledby={labelId} data-setup-health={open ? 'open' : 'locked'}>
      <div className="setup-row">
        <span className="setup-field" id={labelId}>
          {C.label}
        </span>
        <button
          type="button"
          className="btn sm"
          aria-pressed={on}
          disabled={!open}
          data-setup-action="health"
          onClick={() => onDraft(on ? [] : HEALTH_BANK.slice(0, HEALTH_STATEMENTS.min).map(rowOf))}
        >
          {on ? C.on : C.off}
        </button>
        <span className="setup-hint">{open ? C.hint : C.locked}</span>
      </div>
      {!open && view.health.kind !== 'off' && (
        <ol className="health-fixed">
          {view.health.statements.map((s) => (
            <li key={s.id}>{s.text}</li>
          ))}
        </ol>
      )}
      {open && on && (
        <>
          <ol className="health-rows">
            {draft.map((row, i) => (
              <li key={row.key} className="setup-row setup-grow">
                <input
                  type="text"
                  maxLength={STATEMENT_MAX}
                  aria-label={fill(C.statement, { n: i + 1 })}
                  value={row.text}
                  data-setup-statement={i}
                  onChange={(e) => onDraft(draft.map((r) => (r.key === row.key ? { ...r, text: e.target.value } : r)))}
                />
                <button type="button" className="btn sm" aria-label={fill(C.up, { n: i + 1 })} disabled={i === 0} data-setup-action={`health-up-${i}`} onClick={() => swap(i, i - 1)}>
                  ↑
                </button>
                <button type="button" className="btn sm" aria-label={fill(C.down, { n: i + 1 })} disabled={i === draft.length - 1} data-setup-action={`health-down-${i}`} onClick={() => swap(i, i + 1)}>
                  ↓
                </button>
                <button type="button" className="btn sm" aria-label={fill(C.remove, { n: i + 1 })} data-setup-action={`health-remove-${i}`} onClick={() => onDraft(draft.filter((r) => r.key !== row.key))}>
                  ✕
                </button>
              </li>
            ))}
          </ol>
          <span className="setup-hint" role={draftStatements(draft) === null ? 'alert' : undefined} data-setup-health-note={draftStatements(draft) === null ? 'invalid' : 'hint'}>
            {fill(draftStatements(draft) === null ? C.invalid : C.add, HEALTH_STATEMENTS)}
          </span>
          <div className="setup-row">
            {HEALTH_BANK.filter((t) => !used.has(t.toLowerCase())).map((text) => (
              <button key={text} type="button" className="btn sm" disabled={full} data-setup-bank={text} onClick={() => onDraft([...draft, rowOf(text)])}>
                + {text}
              </button>
            ))}
            <button type="button" className="btn sm" disabled={full} data-setup-action="health-own" onClick={() => onDraft([...draft, rowOf('')])}>
              {C.own}
            </button>
          </div>
        </>
      )}
    </div>
  );
}

/** Last retro's totals, read from the paste, and this retro's radar over them once its check closes. */
export function HealthHistory({ view, last }: { view: PlayerView; last: readonly NotesStatement[] }) {
  const now = healthTotals(view.health);
  const rows = compare(now ?? [], last);
  // With no totals of its own yet, the radar draws last retro's.
  const axes = now === null ? rows : rows.filter((r) => r.now !== null);
  return (
    <section className="health-history" aria-label={C.last} data-setup-last-health={now === null ? 'last' : 'both'}>
      <span className="setup-field">{C.last}</span>
      <div className="health-result">
        <Radar now={averages(axes.map((r) => (now === null ? null : r.now)))} last={averages(axes.map((r) => r.last))} label={now === null ? C.radarLast : C.radarBoth} />
        <ol className="health-list">
          {rows.map((r) => (
            <li key={r.text}>
              <span>{r.text}</span>
              <span data-health-compare>
                {now !== null && (
                  <strong>
                    {C.now}: {r.now === null ? C.notAsked : answersText(r.now.total)}
                  </strong>
                )}
                <span className="health-last">
                  {C.before}: {r.last === null ? C.notAsked : answersText(r.last.total)}
                </span>
              </span>
            </li>
          ))}
        </ol>
      </div>
      <span className="setup-hint">{now === null ? C.waiting : C.compared}</span>
    </section>
  );
}
