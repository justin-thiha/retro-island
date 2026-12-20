import { useState } from 'react';
import { useClientStore } from '../app/clientStore';
import { useRetro } from '../app/store';
import { reportFile } from '../report/reportFile';
import { formatExport } from '../retro/export';
import { finishedNotes, notesDate } from '../retro/notes';
import { prevPhase } from '../retro/rules';
import type { Check } from '../retro/runsheet';
import { allowed, WithLine, type BarActions, type Tool } from './parts';
import { BAR_COPY, fill } from './copy';
import { download, notesFile, useCopy } from './files';

const MINUTE = 60_000;
const T = BAR_COPY.tools;
const X = BAR_COPY.extra;

interface RoomTool {
  readonly key: string;
  readonly label: string;
  readonly line: string | null;
  readonly disabled: boolean;
  readonly pressed?: boolean;
  readonly onClick: () => void;
}

/** spec layouts.commandBar.drawer: what to do now (the line to say, the checks), then the room tools. Hands up waits for T69. */
export function Drawer({ actions }: { actions: BarActions }) {
  const { sheet } = actions;
  return (
    <div className="chip command-drawer" data-more="">
      <div>
        <h3>{BAR_COPY.drawer.sayHeading}</h3>
        <div className="command-say" data-run-say="">
          {sheet.say}
        </div>
        {sheet.checks.map((c) => (
          <CheckRow key={c.id} check={c} />
        ))}
        <PickChooser actions={actions} />
        <PhaseTools actions={actions} />
      </div>
      {actions.view.phase !== 'done' && <RoomColumn actions={actions} />}
    </div>
  );
}

export function CheckRow({ check }: { check: Check }) {
  // A count toward a total gets a meter; a yes-or-no check (of 1) does not, as in the lab.
  const meter = !check.ok && check.of !== null && check.of > 1 ? check.done / check.of : null;
  return (
    <div className="command-check" data-run-check={check.id} data-ok={check.ok}>
      <span className={`command-tick${check.ok ? ' on' : ''}`} aria-hidden="true">
        {check.ok ? '✓' : ''}
      </span>
      <span>
        {check.label}
        {check.sub && <small>{check.sub}</small>}
        {meter !== null && (
          <span className="command-meter" aria-hidden="true">
            <i style={{ width: `${Math.round(meter * 100)}%` }} />
          </span>
        )}
      </span>
    </div>
  );
}

/** spec phases.vote.primary.closedPick: the tied themes, one to choose before the pick primary starts it. */
export function PickChooser({ actions }: { actions: BarActions }) {
  const { sheet, state, set } = actions;
  if (sheet.pick.length === 0) return null;
  return (
    <>
      <span className="command-eyebrow">{BAR_COPY.pickChooser}</span>
      <div className="command-seg" role="group" aria-label={BAR_COPY.pickChooser}>
        {sheet.pick.map((c) => (
          <button key={c.theme} type="button" aria-pressed={state.pick === c.theme} data-command="pick" data-theme={c.theme} onClick={() => set({ pick: c.theme })}>
            {c.name}
          </button>
        ))}
      </div>
    </>
  );
}

/** Controls the dock had that the spec draws nowhere: the wrap-up export, and the report and notes copy once finished. */
export function PhaseTools({ actions }: { actions: BarActions }) {
  const nobody = useRetro((s) => s.rejection?.code === 'nobody-to-pick');
  const { view, sheet } = actions;
  // Cluster still takes cards and their reveal, which the vote does not; the spec's strip has no slot for it.
  if (view.phase === 'cluster') {
    if (sheet.waiting === 0) return null;
    return (
      <WithLine line={BAR_COPY.irreversible['cards/reveal']}>
        <button type="button" className="btn" data-command="reveal-waiting" disabled={!allowed(view, 'cards/reveal')} onClick={() => void actions.reveal()}>
          {fill(X.revealWaiting, { waiting: sheet.waiting })}
        </button>
      </WithLine>
    );
  }
  if (view.phase === 'actions') {
    return (
      <>
        {nobody && <p className="command-note">{X.nobodyToPick}</p>}
        <CopyButton id="copy-export" label={X.copyExport} text={formatExport(view, actions.state.header)} />
      </>
    );
  }
  const notes = finishedNotes(view);
  const finish = view.finish;
  if (view.phase !== 'done' || notes === null || finish === null) return null;
  const date = notesDate(finish.at);
  return (
    <div className="command-row">
      <button type="button" className="btn" data-command="download-report" onClick={() => download(reportFile(notes), `retro-report-${date}.html`, 'text/html')}>
        {X.downloadReport}
      </button>
      <CopyButton id="copy-notes" label={X.copyNotes} text={notesFile(view, finish.header, date)} />
    </div>
  );
}

/** Copies `text`; when the clipboard refuses, shows it selected for Ctrl+C. */
function CopyButton({ id, label, text }: { id: string; label: string; text: string }) {
  const { copy, label: done, fallback } = useCopy(text);
  return (
    <>
      <div className="command-row">
        <button type="button" className="btn" data-command={id} onClick={copy}>
          {done ?? label}
        </button>
      </div>
      {fallback && <textarea className="command-copy" readOnly rows={5} value={text} data-command-field={id} ref={(el) => el?.select()} />}
    </>
  );
}

function RoomColumn({ actions }: { actions: BarActions }) {
  const { view, state, set } = actions;
  const gather = useRetro((s) => s.gather);
  const consoleHook = useClientStore((s) => s.console);
  const prev = prevPhase(view.phase);
  const present = view.players.filter((p) => p.present).length;
  const toggle = (tool: Tool) => () => set({ tool: state.tool === tool ? null : tool });

  // spec.more, in order. Back needs an earlier phase; Open console needs T78's console.
  const all: readonly (RoomTool | null)[] = [
    prev === null ? null : { key: 'back', label: fill(T.back, { prevLabel: BAR_COPY.phases[prev] }), line: null, disabled: !allowed(view, 'phase/back'), onClick: actions.back },
    { key: 'people', label: fill(T.people, { present }), line: null, disabled: false, pressed: state.tool === 'people', onClick: toggle('people') },
    { key: 'timerLength', label: T.timerLength, line: null, disabled: !allowed(view, 'timer/set'), pressed: state.tool === 'timerLength', onClick: toggle('timerLength') },
    { key: 'gather', label: T.gather, line: null, disabled: false, onClick: () => void gather() },
    {
      key: 'editSetup',
      label: T.editSetup,
      line: null,
      disabled: !allowed(view, 'room/purpose'),
      onClick: () => {
        set({ drawer: false, tool: null });
        useClientStore.getState().setSetupOpen(true);
      },
    },
    { key: 'extras', label: T.extras, line: null, disabled: false, pressed: state.tool === 'extras', onClick: toggle('extras') },
    {
      key: 'revealAuthors',
      label: T.revealAuthors,
      line: BAR_COPY.irreversible['authors/reveal'],
      // spec roomTools.revealAuthors.enabledAfter: the first reveal.
      disabled: view.batches === 0 || !allowed(view, 'authors/reveal'),
      onClick: () => actions.ask({ kind: 'revealAuthors' }),
    },
    { key: 'closeRoom', label: T.closeRoom, line: BAR_COPY.irreversible['room/close'], disabled: !allowed(view, 'room/close'), onClick: () => actions.ask({ kind: 'closeRoom' }) },
    consoleHook === null ? null : { key: 'openConsole', label: T.openConsole, line: null, disabled: false, onClick: () => consoleHook.openConsole() },
  ];
  const tools = all.filter((t): t is RoomTool => t !== null);
  const button = (t: RoomTool, danger: boolean) => (
    <button key={t.key} type="button" className={`btn${danger ? ' danger' : ''}`} data-command={t.key} aria-pressed={t.pressed} disabled={t.disabled} onClick={t.onClick}>
      {t.label}
    </button>
  );
  return (
    <div>
      <h3>{BAR_COPY.drawer.roomHeading}</h3>
      <div className="command-row">{tools.filter((t) => t.line === null).map((t) => button(t, false))}</div>
      {state.tool === 'people' && <PeoplePanel actions={actions} />}
      {/* Keyed on the length, so +1 or a set from elsewhere refills the field. */}
      {state.tool === 'timerLength' && <TimerPanel key={view.timer.durationMs} actions={actions} />}
      {state.tool === 'extras' && <ExtrasPanel />}
      {tools
        .filter((t) => t.line !== null)
        .map((t) => (
          <WithLine key={t.key} line={t.line}>
            {button(t, true)}
          </WithLine>
        ))}
    </div>
  );
}

/** spec roomTools.people.menu. Hand over needs no confirm (the secret link reclaims the role); Remove… asks. */
function PeoplePanel({ actions }: { actions: BarActions }) {
  const { view, send } = actions;
  const others = view.players.filter((p) => p.id !== view.you.id && p.present);
  if (others.length === 0) return <p className="command-note">{X.nobody}</p>;
  const [handOver, remove] = T.peopleMenu;
  return (
    <ul className="command-people" data-command-panel="people">
      {others.map((p) => (
        <li key={p.id} data-person={p.id}>
          <span className="command-name">
            <span className="command-swatch" style={{ background: p.colour }} aria-hidden="true" />
            {p.name}
          </span>
          <button type="button" className="btn sm" data-command="handover" disabled={!allowed(view, 'facilitator/handover')} onClick={() => void send({ type: 'facilitator/handover', to: p.id })}>
            {handOver}
          </button>
          <button type="button" className="btn sm" data-command="remove" disabled={!allowed(view, 'player/remove')} onClick={() => actions.ask({ kind: 'removePlayer', player: p.id, name: p.name })}>
            {remove}
          </button>
        </li>
      ))}
    </ul>
  );
}

export function TimerPanel({ actions }: { actions: BarActions }) {
  const { view, send } = actions;
  const [minutes, setMinutes] = useState(String(Math.round(view.timer.durationMs / MINUTE)));
  const whole = Number(minutes);
  const valid = Number.isInteger(whole) && whole >= 1 && whole <= 120;
  return (
    <form
      className="command-row"
      data-command-panel="timerLength"
      onSubmit={(e) => {
        e.preventDefault();
        if (valid) void send({ type: 'timer/set', durationMs: whole * MINUTE });
      }}
    >
      <label className="command-field">
        {X.minutes}
        <input type="number" min={1} max={120} step={1} value={minutes} data-command-field="minutes" onChange={(e) => setMinutes(e.target.value)} />
      </label>
      <button type="submit" className="btn sm" data-command="timer-set" disabled={!valid || !allowed(view, 'timer/set')}>
        {X.setTimer}
      </button>
    </form>
  );
}

/** Until T67's extras set: the grabbing switch the dock had. */
export function ExtrasPanel() {
  const on = useRetro((s) => s.grabbing);
  const setGrabbing = useRetro((s) => s.setGrabbing);
  if (on === null) return <p className="command-note">{X.grabbingMissing}</p>;
  return (
    <div className="command-row" data-command-panel="extras">
      <button type="button" className="btn sm" data-command="grabbing" aria-pressed={on} data-on={String(on)} onClick={() => setGrabbing(!on)}>
        {on ? X.grabbingOn : X.grabbingOff}
      </button>
    </div>
  );
}
