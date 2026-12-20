import { useEffect, useState, type RefObject } from 'react';
import { useClientStore } from '../app/clientStore';
import { useRetro } from '../app/store';
import { formatClock } from '../board/clock';
import { finishedNotes, notesDate } from '../retro/notes';
import type { PlayerView } from '../retro/project';
import { LIMITS } from '../retro/rules';
import type { Clock } from '../retro/runsheet';
import { PHASES, type PlayerEvent } from '../retro/types';
import { suns, useFacilitatorActions } from './actions';
import { BAR_COPY, fill } from './copy';
import { confirmBox, type Confirm } from './confirm';
import { allowed, WithLine, type BarActions } from './parts';
import { Drawer } from './Drawer';
import { download, notesFile } from './files';
import './commandBar.css';

const MINUTE = 60_000;
const S = BAR_COPY.strip;

/** Publishes the strip's height as --command-bar-h, so the open board ends above it. */
function useBarHeight(ref: RefObject<HTMLDivElement | null>, hidden: boolean, pill: boolean) {
  useEffect(() => {
    const el = ref.current;
    const root = document.documentElement.style;
    if (!el || hidden) return;
    // The strip (or pill) only: the drawer and confirms float over the board.
    const measure = () => {
      const strip = el.lastElementChild ?? el;
      root.setProperty('--command-bar-h', `${Math.ceil(strip.getBoundingClientRect().height) + 16}px`);
    };
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => {
      observer.disconnect();
      root.removeProperty('--command-bar-h');
    };
  }, [ref, hidden, pill]);
}

/**
 * The facilitator's controls (D16, T61 layout B): one strip along the bottom of the island,
 * with the drawer, the ready toast and confirms stacked above it. Mounted once, outside the
 * board, so nothing typed is lost when the board opens or closes. Renders nothing, not even
 * hidden markup, for anyone else. `hidden` keeps its state while setup holds the screen.
 */
export function CommandBar({ hidden, rootRef }: { hidden: boolean; rootRef: RefObject<HTMLDivElement | null> }) {
  const facilitating = useRetro((s) => s.view.you.isFacilitator);
  if (!facilitating) return null;
  return <Bar hidden={hidden} rootRef={rootRef} />;
}

function Bar({ hidden, rootRef }: { hidden: boolean; rootRef: RefObject<HTMLDivElement | null> }) {
  const consoleHook = useClientStore((s) => s.console);
  const actions = useFacilitatorActions();
  const { view, sheet, state, send } = actions;
  const confirm = state.confirm;
  // Expand shows the bar while the console stays open; the next console opening collapses it again.
  const [expanded, setExpanded] = useState(false);
  const consoleOpen = consoleHook?.open ?? false;
  if (expanded && !consoleOpen) setExpanded(false);
  const pill = consoleOpen && !expanded;
  useBarHeight(rootRef, hidden, pill);

  if (pill && consoleHook !== null) {
    return (
      <div ref={rootRef} className="command-dock" data-command-bar="pill" hidden={hidden}>
        <div className="chip command-pill">
          <b>{phaseName(view)}</b>
          {sheet.clock && <ClockFace clock={sheet.clock} />}
          <span className="command-eyebrow">{BAR_COPY.pill.consoleOpen}</span>
          <button type="button" className="btn sm" data-command="expand" onClick={() => setExpanded(true)}>
            {BAR_COPY.pill.expand}
          </button>
          <button type="button" className="btn sm primary" data-command="go-to-console" onClick={() => consoleHook.focusConsole()}>
            {BAR_COPY.pill.goToConsole}
          </button>
        </div>
      </div>
    );
  }

  const toast = !confirm && !state.drawer && sheet.ready && sheet.next !== null && (sheet.primary === null || sheet.primary.soft);
  return (
    <div ref={rootRef} className="command-dock" data-command-bar="" hidden={hidden}>
      {confirm ? (
        <ConfirmCard confirm={confirm} actions={actions} />
      ) : (
        toast &&
        sheet.next !== null && (
          <div className="chip command-toast" role="status" data-toast="ready">
            {fill(BAR_COPY.toast.ready, { readyLine: sheet.ready ? (sheet.readyLine ?? '') : '' })}
            <button type="button" className="btn sm" data-command="toast-advance" onClick={() => void send({ type: 'phase/advance' })}>
              {fill(BAR_COPY.toast.readyButton, { nextLabel: BAR_COPY.phases[sheet.next] })}
            </button>
          </div>
        )
      )}
      {state.drawer && !confirm && <Drawer actions={actions} />}
      <Strip actions={actions} />
    </div>
  );
}


export const phaseName = (view: PlayerView) => fill(S.phase, { n: PHASES.indexOf(view.phase) + 1, phaseLabel: BAR_COPY.phases[view.phase] });


export function ClockFace({ clock }: { clock: Clock }) {
  return (
    <span className="command-time" role="timer" data-timer data-timer-of={clock.of} data-timer-kind={clock.of === 'phase' ? clock.state : 'topic'}>
      <span className="sr-only">Time left </span>
      {formatClock(clock.leftMs)}
    </span>
  );
}

/** Bolds a leading number, as the lab does: "5/8 moods". */
function Pulse({ text }: { text: string }) {
  const m = /^([\d:/]+)(.*)$/.exec(text);
  return (
    <div className="command-pulse" data-pulse>
      {m ? (
        <>
          <b>{m[1]}</b>
          {m[2]}
        </>
      ) : (
        text
      )}
    </div>
  );
}


function Strip({ actions }: { actions: BarActions }) {
  const { view, sheet, state, set, send } = actions;
  const primary = sheet.primary;
  const { primary: primarySun, next: nextSun } = suns(sheet, state.confirm !== null);
  const done = view.phase === 'done';
  return (
    <div className="chip command-strip" role="toolbar" aria-label="Facilitator command bar">
      <div>
        <span className="command-phase" data-command-phase={view.phase}>
          {phaseName(view)}
        </span>
      </div>
      {sheet.clock && <TimerCell clock={sheet.clock} view={view} send={send} />}
      {sheet.pulse !== null && <Pulse text={sheet.pulse} />}
      {primary !== null ? (
        <WithLine line={primary.irreversible}>
          <button
            type="button"
            className={`btn${primarySun ? ' primary' : ''}`}
            data-command="primary"
            data-primary-type={primary.type}
            disabled={primary.disabled !== null || !allowed(view, primary.type)}
            title={primary.disabled ?? undefined}
            onClick={() => void actions.primary(primary)}
          >
            {primary.label}
          </button>
        </WithLine>
      ) : (
        sheet.primaryDone !== null && (
          <div>
            <button type="button" className="btn" data-command="primary" data-primary-done="" disabled>
              ✓ {sheet.primaryDone}
            </button>
          </div>
        )
      )}
      {done && <DoneTools actions={actions} />}
      {sheet.finish !== null ? (
        <WithLine line={sheet.finish.irreversible} why={sheet.finish.disabled}>
          <button
            type="button"
            className={`btn${nextSun ? ' primary' : ''}`}
            data-command="finish"
            disabled={sheet.finish.disabled !== null || !allowed(view, 'retro/finish')}
            onClick={() => actions.ask({ kind: 'finish' })}
          >
            {sheet.finish.label}
          </button>
        </WithLine>
      ) : (
        sheet.next !== null && (
          <div>
            <button
              type="button"
              className={`btn${nextSun ? ' primary' : ''}`}
              data-command="next"
              data-ready={sheet.ready}
              disabled={!allowed(view, 'phase/advance')}
              onClick={actions.advance}
            >
              {S.next}
            </button>
          </div>
        )
      )}
      <div>
        <button type="button" className="btn" data-command="more" aria-expanded={state.drawer} onClick={() => set({ drawer: !state.drawer, confirm: null })}>
          {state.drawer ? S.less : S.more}
        </button>
      </div>
    </div>
  );
}

/** The one timer (rules.oneTimer). A topic has no pause; +1 extends whichever clock it shows (rules.topicTimer). */
function TimerCell({ clock, view, send }: { clock: Clock; view: PlayerView; send: (e: PlayerEvent) => unknown }) {
  const timerOk = allowed(view, 'timer/pause') || allowed(view, 'timer/resume');
  return (
    <div className="command-timer">
      <ClockFace clock={clock} />
      {clock.of === 'phase' && (
        <button
          type="button"
          className="btn sm"
          data-command="timer-toggle"
          data-timer-action={clock.state === 'running' ? 'pause' : 'resume'}
          disabled={!timerOk}
          onClick={() => void send({ type: clock.state === 'running' ? 'timer/pause' : 'timer/resume' })}
        >
          {clock.state === 'running' ? S.pause : clock.state === 'paused' ? BAR_COPY.timerPaused : BAR_COPY.timerIdle}
        </button>
      )}
      <button
        type="button"
        className="btn sm"
        data-command="extend"
        disabled={!allowed(view, clock.extend)}
        onClick={() => void send({ type: clock.extend, ms: MINUTE })}
      >
        {S.extend}
      </button>
    </div>
  );
}

/** spec phases.done.tools in the strip: Download notes takes the sun, Close room… carries its line. */
export function DoneTools({ actions, size = '' }: { actions: BarActions; size?: string }) {
  const { view, state } = actions;
  const notes = finishedNotes(view);
  const finish = view.finish;
  return (
    <>
      <div>
        <button
          type="button"
          className={`btn${size}${state.confirm === null ? ' primary' : ''}`}
          data-command="downloadNotes"
          disabled={notes === null || finish === null}
          onClick={() => {
            if (finish === null) return;
            const date = notesDate(finish.at);
            download(notesFile(view, finish.header, date), `retro-notes-${date}.md`, 'text/markdown');
          }}
        >
          {BAR_COPY.tools.downloadNotes}
        </button>
      </div>
      <WithLine line={BAR_COPY.irreversible['room/close']}>
        <button type="button" className={`btn${size} danger`} data-command="closeRoom" disabled={!allowed(view, 'room/close')} onClick={() => actions.ask({ kind: 'closeRoom' })}>
          {BAR_COPY.tools.closeRoom}
        </button>
      </WithLine>
    </>
  );
}

export function ConfirmCard({ confirm, actions }: { confirm: Confirm; actions: BarActions }) {
  const { sheet, view, state, set, send } = actions;
  const box = confirmBox(confirm, sheet, view);
  const close = () => set({ confirm: null });
  return (
    <div className="chip command-confirm" role="alertdialog" aria-label={box.text} data-confirm={confirm.kind}>
      <p>
        {box.text}
        {box.sub && <small>{box.sub}</small>}
      </p>
      {box.field && (
        <label>
          {box.field.label}
          <input type="text" maxLength={LIMITS.longText} value={state.header} data-confirm-field="header" onChange={(e) => set({ header: e.target.value })} />
          <span className="command-hint">{box.field.hint}</span>
        </label>
      )}
      <div className="command-row">
        <button
          type="button"
          className="btn primary"
          data-confirm-yes=""
          onClick={() => {
            close();
            void send(box.event(state.header));
          }}
        >
          {box.yes}
        </button>
        <button type="button" className="btn" data-confirm-no="" onClick={close}>
          {box.no}
        </button>
      </div>
      {box.line && <span className="command-line">{box.line}</span>}
    </div>
  );
}

