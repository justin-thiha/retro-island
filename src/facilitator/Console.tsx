import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { assetUrl } from '../app/config';
import { RetroProvider, useRetro } from '../app/store';
import { useNow } from '../board/Timer';
import { consoleAgenda, type ConsoleAgenda } from '../retro/consoleAgenda';
import type { PlayerView } from '../retro/project';
import { totalMinutes } from '../retro/plan';
import { prevPhase } from '../retro/rules';
import { PHASES, type Phase, type PlayerId } from '../retro/types';
import { suns, useFacilitatorActions } from './actions';
import { ClockFace, ConfirmCard, DoneTools } from './CommandBar';
import { BAR_COPY, CONSOLE_COPY, fill } from './copy';
import { CheckRow, ExtrasPanel, PhaseTools, PickChooser, TimerPanel } from './Drawer';
import { feedEvents, type FeedEvent } from './feed';
import { allowed, Hands, RunNudge, WithLine, type BarActions, type Tool } from './parts';
import type { RelayRoom } from './relay';
import '../board/board.css';
import './commandBar.css';
import './console.css';

const MINUTE = 60_000;
const K = CONSOLE_COPY;
const T = BAR_COPY.tools;
/**
 * The island at each stop: the hand-off lab's backdrops, shrunk to 540 px WebP and served from
 * stops/ beside models/, so they never weigh on the script another site embeds.
 */
const STOP_PICTURE: Record<Phase, string> = { context: 'fire', review: 'signs', gather: 'meadow', cluster: 'stack', vote: 'ridge', actions: 'summit', done: 'summit' };
/** spec layouts.console.roomCopy.more: the room column lists this many people before "and N more", fewer while hands are up, as in the lab. */
const PEOPLE_SHOWN = 5;
const PEOPLE_SHOWN_WITH_HANDS = 2;
const FEED_KEPT = 8;

/**
 * T78's console (D16, T61 layout C): a full page in a second tab or screen, driving the room
 * through the island tab. It renders the facilitator's own view through the same run sheet and
 * moves as the command bar, so the two never disagree about readiness or the next action.
 */
export function ConsoleApp({ relay }: { relay: RelayRoom }) {
  const status = useSyncExternalStore(
    (l) => relay.subscribe(l),
    () => relay.status(),
  );
  // The island hosts only while it is the facilitator; a non-facilitator view never reaches here.
  if (status !== 'live' || !relay.view().you.isFacilitator) return <Waiting copy={status === 'blocked' ? K.blocked : K.waiting} state={status === 'blocked' ? 'blocked' : 'waiting'} />;
  return (
    <RetroProvider room={relay}>
      <Console relay={relay} />
    </RetroProvider>
  );
}

function Chrome() {
  return (
    <div className="console-chrome">
      {/* Brings back the island tab that opened this one, where the browser allows it. */}
      <button type="button" className="console-tab off" data-console-tab="island" onClick={() => window.opener?.focus()}>
        {K.chrome.islandTab}
      </button>
      <span className="console-tab">{K.chrome.tab}</span>
      <span className="console-hint">{K.chrome.hint}</span>
    </div>
  );
}

function Waiting({ copy, state }: { copy: { readonly heading: string; readonly body: string }; state: 'blocked' | 'waiting' }) {
  return (
    <div className="console" data-console={state}>
      <Chrome />
      <div className="console-waiting">
        <section className="chip console-pane">
          <h3>{copy.heading}</h3>
          <p>{copy.body}</p>
        </section>
      </div>
    </div>
  );
}

function Console({ relay }: { relay: RelayRoom }) {
  // Once a second is enough for an m:ss clock and minute agenda times, and this tab shares the
  // island's thread when the island opened it.
  const view = useRetro((s) => s.view);
  const now = useNow(view.phase !== 'done', 1000);
  const actions = useFacilitatorActions(now);
  const { state } = actions;
  const agenda = consoleAgenda(view, useAgendaNow(view, now));
  const feed = useFeed();
  return (
    <div className="console" data-console="live" data-console-phase={view.phase}>
      <Chrome />
      <div className="console-cols">
        <AgendaColumn agenda={agenda} phase={view.phase} minutes={totalMinutes(view.plan.minutes)} />
        <SheetColumn actions={actions} feed={feed} />
        <RoomColumn actions={actions} relay={relay} />
      </div>
      {state.confirm && (
        <>
          <div className="console-scrim" />
          <div className="console-dialog">
            <ConfirmCard confirm={state.confirm} actions={actions} />
          </div>
        </>
      )}
    </div>
  );
}

/**
 * Before the trail starts, an idle or paused context timer plans review for "now plus what is
 * left", which would slide every minute. The plan is read at the moment the console first saw
 * the timer as it is, so its times stand still until the timer changes.
 */
function useAgendaNow(view: PlayerView, now: number): number {
  const key = view.startedAt === null ? `${view.phase}:${JSON.stringify(view.timer)}` : null;
  const [seen, setSeen] = useState<{ key: string | null; at: number }>({ key, at: now });
  if (seen.key !== key) setSeen({ key, at: now });
  return key === null ? now : seen.key === key ? seen.at : now;
}

const clockTime = (ms: number) => {
  const d = new Date(ms);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};

/** The status line and its kind, from one rounding, so the attribute and the words agree. */
function agendaStatus(agenda: ConsoleAgenda): { readonly kind: 'over' | 'under' | 'on-time'; readonly text: string } | null {
  // Nothing has started to be over or under while the retro is still at the campfire.
  if (agenda.startedAt === null) return null;
  const minutes = Math.round(Math.abs(agenda.overByMs) / MINUTE);
  const time = clockTime(agenda.startedAt);
  if (minutes === 0) return { kind: 'on-time', text: fill(K.agenda.onTime, { time }) };
  const over = agenda.overByMs > 0;
  return { kind: over ? 'over' : 'under', text: fill(over ? K.agenda.over : K.agenda.under, { minutes, time }) };
}

function AgendaColumn({ agenda, phase, minutes }: { agenda: ConsoleAgenda; phase: Phase; minutes: number }) {
  const status = agendaStatus(agenda);
  return (
    <section className="chip console-pane" data-console-agenda="">
      <h3>{fill(K.agenda.heading, { minutes })}</h3>
      <ol className="console-agenda">
        {agenda.rows.map((r, i) => (
          <li key={r.phase} className={`console-ag ${r.state}`} data-agenda-row={r.phase} data-agenda-state={r.state}>
            <span className="console-n" aria-hidden="true">
              {r.state === 'past' ? '✓' : i + 1}
            </span>
            <span>{BAR_COPY.phases[r.phase]}</span>
            <span className="console-m" data-agenda-start="">
              {clockTime(r.plannedStart)}
            </span>
          </li>
        ))}
      </ol>
      {status && (
        <div className="command-eyebrow" data-agenda-status={status.kind}>
          {status.text}
        </div>
      )}
      <div className="console-thumb" style={{ backgroundImage: `url(${assetUrl(`stops/${STOP_PICTURE[phase]}.webp`)})` }}>
        <span>{fill(K.agenda.islandThumb, { stop: K.stops[phase] })}</span>
      </div>
    </section>
  );
}

interface FeedLine {
  readonly key: number;
  readonly at: number;
  readonly event: FeedEvent;
}

/** Feed lines read off successive views, newest first. Starts empty: the console shows what it saw happen. */
function useFeed(): readonly FeedLine[] {
  const view = useRetro((s) => s.view);
  const prev = useRef(view);
  const next = useRef(0);
  const [lines, setLines] = useState<readonly FeedLine[]>([]);
  useEffect(() => {
    if (prev.current === view) return;
    const events = feedEvents(prev.current, view);
    prev.current = view;
    if (events.length === 0) return;
    const at = Date.now();
    setLines((l) => [...events.map((event) => ({ key: next.current++, at, event })).reverse(), ...l].slice(0, FEED_KEPT));
  }, [view]);
  return lines;
}

function feedText(e: FeedEvent): string {
  switch (e.kind) {
    case 'joined':
    case 'left':
      return fill(K.feed[e.kind], { name: e.name });
    case 'moods':
      return fill(K.feed.moods, { logged: e.logged, everyone: e.everyone });
    case 'cards':
      return fill(K.feed.cards, { written: e.written });
  }
}

function SheetColumn({ actions, feed }: { actions: BarActions; feed: readonly FeedLine[] }) {
  const { view, sheet, state } = actions;
  const primary = sheet.primary;
  const sun = suns(sheet, state.confirm !== null);
  // A tie pick starts the theme chosen just above it; with none chosen yet it says so.
  const needsPick = primary !== null && primary.type === 'topic/start' && primary.event === null && state.pick === null;
  const step = PHASES.indexOf(view.phase) + 1;
  const primaryButton =
    primary !== null ? (
      <WithLine line={primary.irreversible}>
        <button
          type="button"
          className={`btn big${sun.primary ? ' primary' : ''}`}
          data-command="primary"
          data-primary-type={primary.type}
          disabled={needsPick || !allowed(view, primary.type)}
          title={needsPick ? BAR_COPY.pickChooser : undefined}
          onClick={() => void actions.primary(primary)}
        >
          {primary.label}
        </button>
      </WithLine>
    ) : (
      sheet.primaryDone !== null && (
        <div>
          <button type="button" className="btn big" data-command="primary" data-primary-done="" disabled>
            ✓ {sheet.primaryDone}
          </button>
        </div>
      )
    );
  return (
    <section className="chip console-pane console-sheet" data-console-sheet="">
      <div className="console-head">
        <div>
          <div className="command-eyebrow" data-console-step="">
            {fill(K.stepOf, { n: step, of: PHASES.length })}
          </div>
          <div className="console-title" data-command-phase={view.phase}>
            {BAR_COPY.phases[view.phase]}
          </div>
        </div>
        {sheet.clock && <ConsoleTimer actions={actions} />}
      </div>
      <div className="command-say console-say" data-run-say="">
        {sheet.say}
      </div>
      <div className="console-checks">
        {sheet.checks.map((c) => (
          <CheckRow key={c.id} check={c} />
        ))}
      </div>
      <RunNudge actions={actions} />
      <PhaseTools actions={actions} />
      <div className="console-actions">
        {sheet.pick.length > 0 ? (
          <div className="command-irr">
            <PickChooser actions={actions} />
            {primaryButton}
          </div>
        ) : (
          primaryButton
        )}
        {view.phase === 'done' && <DoneTools actions={actions} size=" big" />}
        {sheet.finish !== null ? (
          <WithLine line={sheet.finish.irreversible}>
            <button
              type="button"
              className={`btn big${sun.next ? ' primary' : ''}`}
              data-command="finish"
              disabled={!allowed(view, 'retro/finish')}
              onClick={() => actions.ask({ kind: 'finish' })}
            >
              {sheet.finish.label}
            </button>
          </WithLine>
        ) : (
          sheet.next !== null && (
            <div className="command-irr">
              <button
                type="button"
                className={`btn big${sun.next ? ' primary' : ''}`}
                data-command="next"
                data-ready={sheet.ready}
                disabled={!allowed(view, 'phase/advance')}
                onClick={actions.advance}
              >
                {BAR_COPY.strip.next}
              </button>
              <span className="command-line" data-next-line="">
                {sheet.ready ? (sheet.readyLine ?? '') : sheet.notReady}
              </span>
            </div>
          )
        )}
      </div>
      <div className="console-feed" data-feed="">
        {feed.map((l) => (
          <span key={l.key} data-feed-line={l.event.kind}>
            <b>{clockTime(l.at)}</b> {feedText(l.event)}
          </span>
        ))}
      </div>
    </section>
  );
}

/** spec runSheetColumn.timer: Pause, +1 and +5 on the one timer; a running topic has no pause and its +1 and +5 extend it. */
function ConsoleTimer({ actions }: { actions: BarActions }) {
  const { view, sheet, send } = actions;
  const clock = sheet.clock;
  if (clock === null) return null;
  const [pause, plusOne, plusFive] = K.timer;
  const toggleOk = allowed(view, 'timer/pause') || allowed(view, 'timer/resume');
  const extend = (minutes: number) => void send({ type: clock.extend, ms: minutes * MINUTE });
  return (
    <div className="console-timer">
      <ClockFace clock={clock} />
      {clock.of === 'phase' && (
        <button
          type="button"
          className="btn"
          data-command="timer-toggle"
          data-timer-action={clock.state === 'running' ? 'pause' : 'resume'}
          disabled={!toggleOk}
          onClick={() => void send({ type: clock.state === 'running' ? 'timer/pause' : 'timer/resume' })}
        >
          {clock.state === 'running' ? pause : clock.state === 'paused' ? BAR_COPY.timerPaused : BAR_COPY.timerIdle}
        </button>
      )}
      <button type="button" className="btn" data-command="extend" disabled={!allowed(view, clock.extend)} onClick={() => extend(1)}>
        {plusOne}
      </button>
      <button type="button" className="btn" data-command="extend-five" disabled={!allowed(view, clock.extend)} onClick={() => extend(5)}>
        {plusFive}
      </button>
    </div>
  );
}

function RoomColumn({ actions, relay }: { actions: BarActions; relay: RelayRoom }) {
  const { view, sheet, state, set } = actions;
  const gather = useRetro((s) => s.gather);
  const [everyone, setEveryone] = useState(false);
  const [menu, setMenu] = useState<PlayerId | null>(null);
  const done = view.phase === 'done';
  const here = view.players.filter((p) => p.present);
  const limit = sheet.hands.length > 0 ? PEOPLE_SHOWN_WITH_HANDS : PEOPLE_SHOWN;
  const shown = everyone ? here : here.slice(0, limit);
  const prev = prevPhase(view.phase);
  const toggle = (tool: Tool) => () => set({ tool: state.tool === tool ? null : tool });
  const [handOver, remove] = T.peopleMenu;
  return (
    <section className="chip console-pane" data-console-room="">
      <h3>{fill(K.room.heading, { present: here.length })}</h3>
      <ul className="console-people">
        {shown.map((p) => (
          <li key={p.id} data-person={p.id}>
            <div className="console-person">
              <span className="command-swatch" style={{ background: p.colour }} aria-hidden="true" />
              {p.name}
              {!done && p.id !== view.you.id && (
                <button
                  type="button"
                  className="btn"
                  aria-label={`${p.name}: ${T.peopleMenu.join(', ')}`}
                  aria-expanded={menu === p.id}
                  data-command="person-menu"
                  onClick={() => setMenu(menu === p.id ? null : p.id)}
                >
                  {K.room.personMenu}
                </button>
              )}
            </div>
            {menu === p.id && !done && (
              <div className="command-row console-menu">
                <button
                  type="button"
                  className="btn sm"
                  data-command="handover"
                  disabled={!allowed(view, 'facilitator/handover')}
                  onClick={() => void actions.send({ type: 'facilitator/handover', to: p.id })}
                >
                  {handOver}
                </button>
                <button
                  type="button"
                  className="btn sm"
                  data-command="remove"
                  disabled={!allowed(view, 'player/remove')}
                  onClick={() => {
                    setMenu(null);
                    actions.ask({ kind: 'removePlayer', player: p.id, name: p.name });
                  }}
                >
                  {remove}
                </button>
              </div>
            )}
          </li>
        ))}
      </ul>
      {here.length > limit && !everyone && (
        <button type="button" className="console-more command-eyebrow" data-command="more-people" onClick={() => setEveryone(true)}>
          {fill(K.room.more, { count: here.length - limit })}
        </button>
      )}
      <Hands actions={actions} heading={<h3>{BAR_COPY.drawer.handsHeading}</h3>} />
      {!done && (
        <div className="console-tools">
          {state.tool === 'timerLength' && <TimerPanel key={view.timer.durationMs} actions={actions} />}
          {state.tool === 'extras' && <ExtrasPanel />}
          {prev !== null && (
            <button type="button" className="btn sm" data-command="back" disabled={!allowed(view, 'phase/back')} onClick={actions.back}>
              {fill(T.back, { prevLabel: BAR_COPY.phases[prev] })}
            </button>
          )}
          <button type="button" className="btn sm" data-command="gather" onClick={() => void gather()}>
            {fill(K.gather, { stop: K.stops[view.phase] })}
          </button>
          <div className="console-grid">
            <button type="button" className="btn sm" data-command="timerLength" aria-pressed={state.tool === 'timerLength'} disabled={!allowed(view, 'timer/set')} onClick={toggle('timerLength')}>
              {T.timerLength}
            </button>
            <button
              type="button"
              className="btn sm"
              data-command="editSetup"
              disabled={!allowed(view, 'room/purpose')}
              onClick={() => {
                // Setup lives in the island tab: open it there and bring that tab forward.
                void relay.openSetup();
                window.opener?.focus();
              }}
            >
              {T.editSetup}
            </button>
            <button type="button" className="btn sm" data-command="extras" aria-pressed={state.tool === 'extras'} onClick={toggle('extras')}>
              {T.extras}
            </button>
          </div>
          <WithLine line={BAR_COPY.irreversible['authors/reveal']}>
            <button
              type="button"
              className="btn sm danger"
              data-command="revealAuthors"
              // spec roomTools.revealAuthors.enabledAfter: the first reveal.
              disabled={view.batches === 0 || !allowed(view, 'authors/reveal')}
              onClick={() => actions.ask({ kind: 'revealAuthors' })}
            >
              {T.revealAuthors}
            </button>
          </WithLine>
          <WithLine line={BAR_COPY.irreversible['room/close']}>
            <button type="button" className="btn sm danger" data-command="closeRoom" disabled={!allowed(view, 'room/close')} onClick={() => actions.ask({ kind: 'closeRoom' })}>
              {T.closeRoom}
            </button>
          </WithLine>
        </div>
      )}
    </section>
  );
}
