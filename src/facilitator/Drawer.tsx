import { useEffect, useId, useRef, useState } from 'react';
import { useClientStore } from '../app/clientStore';
import { useRetro } from '../app/store';
import { MiroCopies } from '../board/phases/summit/MiroCopies';
import { rejectionText } from '../board/rejections';
import { ranking, STANDING_LABEL, type Ranked } from '../board/phases/vote/vote';
import type { RoomError } from '../net/retroRoom';
import { reportFile } from '../report/reportFile';
import { finishedNotes } from '../retro/notes';
import { isPlantedTodo, LIMITS, prevPhase } from '../retro/rules';
import type { Check } from '../retro/runsheet';
import type { ThemeId } from '../retro/types';
import { allowed, Hands, RunNudge, WithLine, type BarActions, type Tool } from './parts';
import { asOf, BAR_COPY, FACILITATOR_LINK_ADVICE, fill } from './copy';
import { ExtrasToggles } from './ExtrasToggles';
import { download, notesFile, useCopy } from './files';
import { answered, heard, openDraft, sent, typed, unsaved, type NoteDraft } from './noteDraft';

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

/**
 * spec layouts.commandBar.drawer: what to do now (the line to say, the checks), then hands up and the room tools.
 * Once finished the only room tool left is the facilitator link, for a browser that holds it.
 */
export function Drawer({ actions, facilitatorLink }: { actions: BarActions; facilitatorLink: string | null }) {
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
        <RunNudge actions={actions} />
        <PickChooser actions={actions} />
        <PhaseTools actions={actions} />
      </div>
      {(actions.view.phase !== 'done' || facilitatorLink !== null) && (
        <div>
          <Hands actions={actions} heading={<h3>{BAR_COPY.drawer.handsHeading}</h3>} />
          <RoomColumn actions={actions} facilitatorLink={facilitatorLink} />
        </div>
      )}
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
        {check.countedAt !== null && ` ${asOf(check.countedAt)}`}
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

const NOTE_SAVE_MS = 600;

/** The running topic's note (T85), saved as the facilitator types. Mounted per theme, so what is unsaved when it goes is saved to its own. */
function TopicNote({ theme, name, room, disabled }: { theme: ThemeId; name: string; room: string; disabled: boolean }) {
  const dispatch = useRetro((s) => s.dispatch);
  const hintId = useId();
  const [draft, setDraft] = useState(() => openDraft(room));
  const [refused, setRefused] = useState<RoomError | null>(null);
  // The timer, the answer and the unmount all act on the newest text, not the render they were made in.
  const now = useRef({ draft, room });
  const timer = useRef<number>(undefined);
  const mounted = useRef(false);
  const change = (next: NoteDraft) => {
    now.current.draft = next;
    setDraft(next);
  };
  const saveSoon = () => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => save(), NOTE_SAVE_MS);
  };
  const save = () => {
    window.clearTimeout(timer.current);
    const text = unsaved(now.current.draft);
    if (text === null) return;
    change(sent(now.current.draft, text));
    void dispatch({ type: 'topic/note', theme, text }).then((error) => {
      change(answered(now.current.draft, now.current.room, error !== null));
      setRefused(error);
      // Nothing else sends it once the box is left, so keep trying until the room is back.
      if (error?.code === 'offline' && mounted.current) saveSoon();
    });
  };
  useEffect(() => {
    now.current.room = room;
    change(heard(now.current.draft, room));
  }, [room]);
  const flush = useRef(save);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      flush.current();
    };
  }, []);
  return (
    <div>
      <label className="command-field">
        {fill(X.topicNote, { name })}
        <textarea
          rows={4}
          maxLength={LIMITS.longText}
          value={draft.text}
          disabled={disabled}
          aria-describedby={hintId}
          data-command-field="topic-note"
          onChange={(e) => {
            change(typed(now.current.draft, e.target.value));
            saveSoon();
          }}
          onBlur={save}
        />
      </label>
      <p className="command-note" id={hintId}>
        {fill(X.topicNoteHint, { max: LIMITS.longText })}
      </p>
      <p className="command-note" role="alert" data-topic-note-refused={refused?.code}>
        {refused && rejectionText(refused)}
      </p>
    </div>
  );
}

/** Every theme once voting closes, each startable: the agenda suggests an order but does not limit the topics (D21). Names only (D5). */
function RunTopics({ actions }: { actions: BarActions }) {
  const { view } = actions;
  const rows = ranking(view);
  if (rows === null) return null;
  const topic = view.themes.find((t) => t.id === view.topic?.theme);
  return (
    <>
      {topic && <TopicNote key={topic.id} theme={topic.id} name={topic.name} room={view.topicNotes[topic.id] ?? ''} disabled={!allowed(view, 'topic/note')} />}
      <TopicList actions={actions} id="suggested" heading={X.suggestedTopics} rows={rows.filter((r) => r.suggested)} />
      <TopicList actions={actions} id="more" heading={X.moreThemes} rows={rows.filter((r) => !r.suggested)} />
    </>
  );
}

function TopicList({ actions, id, heading, rows }: { actions: BarActions; id: 'suggested' | 'more'; heading: string; rows: readonly Ranked[] }) {
  const { view, send } = actions;
  const headingId = useId();
  if (rows.length === 0) return null;
  return (
    <div>
      <span className="command-eyebrow" id={headingId}>
        {heading}
      </span>
      <ul className="command-people" aria-labelledby={headingId} data-run-topics={id}>
        {rows.map((r) => (
          <li key={r.theme}>
            <span className="command-name">{r.name}</span>
            {(r.standing === 'running' || r.standing === 'discussed') && <span className="command-note">{STANDING_LABEL[r.standing]}</span>}
            {r.standing !== 'running' && (
              <button
                type="button"
                className="btn sm"
                aria-label={`${X.startTopic} ${r.name}`}
                data-command="start-topic"
                data-theme={r.theme}
                disabled={!allowed(view, 'topic/start')}
                onClick={() => void send({ type: 'topic/start', theme: r.theme })}
              >
                {X.startTopic}
              </button>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Controls the dock had that the spec draws nowhere: the Miro copies in the wrap-up and once finished, and with them the report and notes copy. */
export function PhaseTools({ actions }: { actions: BarActions }) {
  const nobody = useRetro((s) => s.rejection?.code === 'nobody-to-pick');
  const { view, sheet, state } = actions;
  // Cluster still takes cards and their reveal, which the vote does not; the spec's strip has no slot for it.
  if (view.phase === 'cluster') {
    if (sheet.waiting === 0) return null;
    return (
      <WithLine line={BAR_COPY.irreversible['cards/reveal']}>
        <button type="button" className="btn" data-command="reveal-waiting" disabled={!allowed(view, 'cards/reveal')} onClick={() => void actions.reveal()}>
          {fill(X.revealWaiting, { waiting: sheet.waiting })}
          {sheet.countedAt !== null && ` ${asOf(sheet.countedAt)}`}
        </button>
      </WithLine>
    );
  }
  if (view.phase === 'vote') return <RunTopics actions={actions} />;
  if (view.phase === 'actions') {
    return (
      <>
        {nobody && <p className="command-note">{X.nobodyToPick}</p>}
        <CloseReads actions={actions} />
        <WithLine line={BAR_COPY.toolLines.downloadDraft}>
          <button type="button" className="btn" data-command="downloadNotes" onClick={actions.downloadNotes}>
            {T.downloadNotes}
          </button>
        </WithLine>
        <MiroCopies view={view} />
      </>
    );
  }
  const notes = finishedNotes(view);
  if (notes === null) return null;
  return (
    <>
      <div className="command-row">
        <button type="button" className="btn" data-command="download-report" onClick={() => void reportFile(notes).then((page) => download(page, `retro-report-${notes.date}.html`, 'text/html'))}>
          {X.downloadReport}
        </button>
        <CopyButton id="copy-notes" label={X.copyNotes} text={notesFile(view, state.header, Date.now()).text} />
      </div>
      <MiroCopies view={view} />
    </>
  );
}

/** The two wrap-up reads' closes (T84), with how many have answered each. One row and one line, so the drawer stays short. */
function CloseReads({ actions }: { actions: BarActions }) {
  const { view, send } = actions;
  const count = (read: 'confidence' | 'rating') => (view[read].kind === 'open' ? view[read].answered : X.closed);
  const button = (read: 'confidence' | 'rating', label: string, ready: boolean) => {
    const type = `${read}/close` as const;
    return (
      <button type="button" className="btn" data-command={type} disabled={!ready || view[read].kind === 'closed' || !allowed(view, type)} onClick={() => void send({ type })}>
        {label}
      </button>
    );
  };
  return (
    <WithLine line={fill(X.answered, { confidence: count('confidence'), rating: count('rating'), moodHistogramMin: LIMITS.moodHistogramMin })}>
      <div className="command-row">
        {button('confidence', X.closeConfidence, view.actions.some(isPlantedTodo))}
        {button('rating', X.closeRating, true)}
      </div>
    </WithLine>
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

function RoomColumn({ actions, facilitatorLink }: { actions: BarActions; facilitatorLink: string | null }) {
  const { view, state, set } = actions;
  const gather = useRetro((s) => s.gather);
  const consoleHook = useClientStore((s) => s.console);
  const prev = prevPhase(view.phase);
  const present = view.players.filter((p) => p.present).length;
  const toggle = (tool: Tool) => () => set({ tool: state.tool === tool ? null : tool });

  // spec.more, in order, plus the facilitator link, which the spec does not draw. Back needs an earlier phase; Open console needs T78's console.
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
    facilitatorLink === null
      ? null
      : { key: 'facilitatorLink', label: X.facilitatorLink, line: null, disabled: false, pressed: state.tool === 'facilitatorLink', onClick: toggle('facilitatorLink') },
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
  const tools = all.filter((t): t is RoomTool => t !== null && (view.phase !== 'done' || t.key === 'facilitatorLink'));
  const button = (t: RoomTool, danger: boolean) => (
    <button key={t.key} type="button" className={`btn${danger ? ' danger' : ''}`} data-command={t.key} aria-pressed={t.pressed} disabled={t.disabled} onClick={t.onClick}>
      {t.label}
    </button>
  );
  return (
    <>
      <h3>{BAR_COPY.drawer.roomHeading}</h3>
      <div className="command-row">{tools.filter((t) => t.line === null).map((t) => button(t, false))}</div>
      {state.tool === 'people' && <PeoplePanel actions={actions} />}
      {/* Keyed on the length, so +1 or a set from elsewhere refills the field. */}
      {state.tool === 'timerLength' && <TimerPanel key={view.timer.durationMs} actions={actions} />}
      {state.tool === 'extras' && <ExtrasPanel />}
      {state.tool === 'facilitatorLink' && facilitatorLink !== null && <FacilitatorLinkPanel link={facilitatorLink} />}
      {tools
        .filter((t) => t.line !== null)
        .map((t) => (
          <WithLine key={t.key} line={t.line}>
            {button(t, true)}
          </WithLine>
        ))}
    </>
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

function FacilitatorLinkPanel({ link }: { link: string }) {
  return (
    <div className="command-link" data-command-panel="facilitatorLink">
      <p className="command-note">{FACILITATOR_LINK_ADVICE}</p>
      <code data-command-facilitator-link="">{link}</code>
      <CopyButton id="copy-facilitator-link" label={X.copyFacilitatorLink} text={link} />
    </div>
  );
}

/** The command bar's Extras panel: the room's extras, switchable mid-retro (T67). */
export function ExtrasPanel() {
  return (
    <div data-command-panel="extras">
      <ExtrasToggles />
    </div>
  );
}
