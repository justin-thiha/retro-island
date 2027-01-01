import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { useRetro } from '../../../app/store';
import type { RoomError } from '../../../net/retroRoom';
import { signpostAge, waitedText } from '../../../retro/carry';
import { DATE } from '../../../retro/ownerDue';
import { can, LIMITS } from '../../../retro/rules';
import type { PreviousAction, PrevId, PrevStatus } from '../../../retro/types';
import { Scene } from '../../scene/Scene';
import { useSingleFlight } from '../pending';
import { actionOf, CHOICES, KIND_LABEL, MarkIcon, ownerAndDue, said, statusLabel, wording, type Action } from './marks';
import { SKY, TrailScene } from './TrailScene';
import { markChanges, nextUnmarked } from './trail';
import './review.css';

export { KIND_LABEL, statusLabel };

/** The review phase as a trail of signposts (art/review/lab.html), one per action from last retro. */
export function ReviewPanel() {
  const previous = useRetro((s) => s.view.previous);
  if (previous.length === 0) {
    return (
      <p className="placeholder" data-signposts-empty>
        Nothing to review: no actions were pasted at setup.
      </p>
    );
  }
  return <Signposts previous={previous} />;
}

const firstUnmarked = (previous: readonly PreviousAction[]): PrevId => (previous.find((p) => p.status.kind === 'open') ?? previous[0]!).id;

function Signposts({ previous }: { previous: readonly PreviousAction[] }) {
  const allowed = useRetro((s) => can(s.view, 'previous/mark').ok);
  const dispatch = useRetro((s) => s.dispatch);
  // This player's own choice: no mark in the view ever moves it, only the list losing its post.
  const [chosen, setChosen] = useState(() => firstUnmarked(previous));
  const selected = previous.some((p) => p.id === chosen) ? chosen : firstUnmarked(previous);
  if (selected !== chosen) setChosen(selected);
  const [rescoping, setRescoping] = useState<ReadonlySet<PrevId>>(new Set());
  const [hint, setHint] = useState<Action | null>(null);

  // The last post anyone marked while this panel was up. Never who.
  const [was, setWas] = useState(previous);
  const [lastMarked, setLastMarked] = useState<PrevId | null>(null);
  if (previous !== was) {
    setWas(previous);
    const last = markChanges(was, previous).at(-1);
    if (last) setLastMarked(last.id);
  }

  // What an answer from the room acts on: the state when it arrives, not when the mark was sent.
  const latest = useRef({ previous, selected, rescoping });
  useLayoutEffect(() => {
    latest.current = { previous, selected, rescoping };
  });

  const tray = useRef<HTMLElement>(null);
  // Another post is read from its top.
  useLayoutEffect(() => {
    tray.current?.scrollTo({ top: 0 });
  }, [selected]);
  const detail = () => tray.current?.querySelector<HTMLElement>('[data-signpost-detail]:not([hidden])');
  /** Runs an update that takes the focused control away, and puts focus on the same mark's button. */
  const keepFocus = (action: Action, update: () => void) => {
    const held = document.activeElement === document.body || detail()?.contains(document.activeElement);
    flushSync(update);
    // The next post may offer other marks, or have its form open where they would stand.
    if (!held) return;
    const here = detail();
    const same = here?.querySelector<HTMLElement>(`[data-signpost-action="${action}"]`);
    (same ?? here?.querySelector<HTMLElement>('[data-signpost-action], [data-rescope-field]'))?.focus({ preventScroll: true });
  };
  const select = (id: PrevId) => {
    setHint(null);
    setChosen(id);
  };
  /** After an accepted first mark: on to the next unmarked post, unless the player has already gone elsewhere. */
  const moveOn = (id: PrevId) => {
    if (latest.current.selected === id) select(nextUnmarked(latest.current.previous, id) ?? id);
  };
  const closeForm = (id: PrevId) => setRescoping((open) => new Set([...open].filter((x) => x !== id)));

  const send = (id: PrevId, status: PrevStatus) => dispatch({ type: 'previous/mark', id, status });
  const mark = async (prev: PreviousAction, action: Action, status: PrevStatus) => {
    const first = prev.status.kind === 'open';
    const refused = await send(prev.id, status);
    // Re-scope pressed before the answer came: the player is in that form now, and stays there.
    if (!refused && first && !latest.current.rescoping.has(prev.id)) keepFocus(action, () => moveOn(prev.id));
  };

  const step = (by: number) => select(previous[(previous.findIndex((p) => p.id === selected) + by + previous.length) % previous.length]!.id);

  return (
    <Scene backdrop={SKY}>
      <div className="review" data-review>
        <TrailScene previous={previous} selected={selected} hint={hint} tray={tray} editing={rescoping.has(selected)} onSelect={select} />
        <section ref={tray} className="scene-tray review-tray" aria-label="Selected signpost">
          <div className="review-bar">
            <p className="review-count" role="status" data-review-count>
              <Count previous={previous} lastMarked={lastMarked} />
            </p>
            {previous.length > 1 && (
              <>
                <button type="button" className="btn review-nav" aria-label="Previous signpost" data-review-step="previous" onClick={() => step(-1)}>
                  ‹
                </button>
                <button type="button" className="btn review-nav" aria-label="Next signpost" data-review-step="next" onClick={() => step(1)}>
                  ›
                </button>
              </>
            )}
          </div>
          {/* A post with an open re-scope form stays mounted while another is selected, so its text and its answer are kept. */}
          {previous.map(
            (p, i) =>
              (p.id === selected || rescoping.has(p.id)) && (
                <Detail
                  key={p.id}
                  prev={p}
                  number={i + 1}
                  hidden={p.id !== selected}
                  allowed={allowed}
                  rescoping={rescoping.has(p.id)}
                  onHint={setHint}
                  onMark={(action, status) => void mark(p, action, status)}
                  onRescope={() => {
                    setHint(null);
                    setRescoping((open) => new Set(open).add(p.id));
                  }}
                  onSend={(status) => send(p.id, status)}
                  onSaved={(first) => {
                    const close = () => {
                      closeForm(p.id);
                      if (first) moveOn(p.id);
                    };
                    if (latest.current.selected === p.id) keepFocus('rescope', close);
                    else close();
                  }}
                  onCancel={() => keepFocus('rescope', () => closeForm(p.id))}
                />
              ),
          )}
        </section>
      </div>
    </Scene>
  );
}

function Count({ previous, lastMarked }: { previous: readonly PreviousAction[]; lastMarked: PrevId | null }) {
  const marked = previous.filter((p) => p.status.kind !== 'open').length;
  const last = previous.findIndex((p) => p.id === lastMarked);
  return (
    <>
      {marked === previous.length ? (
        <>
          <b>Trail clear.</b> All {marked} marked.
        </>
      ) : (
        <>
          <b>
            {marked} of {previous.length}
          </b>{' '}
          signposts marked.
        </>
      )}
      {last !== -1 && ` Signpost ${last + 1}: ${statusLabel(previous[last]!).toLowerCase()}.`}
    </>
  );
}

const NOTE: Record<PrevStatus['kind'], string> = {
  open: '',
  done: ' The post is down. This one is finished.',
  carried: ' A draft flag waits at the summit.',
  rescoped: ' A draft flag waits at the summit.',
};

/** One signpost up close: its full text, its marks and its re-scope form. */
function Detail({ prev, number, hidden, allowed, rescoping, onHint, onMark, onRescope, onSend, onSaved, onCancel }: {
  prev: PreviousAction;
  number: number;
  hidden: boolean;
  allowed: boolean;
  rescoping: boolean;
  onHint: (action: Action | null) => void;
  onMark: (action: Action, status: PrevStatus) => void;
  onRescope: () => void;
  onSend: (status: PrevStatus) => Promise<RoomError | null>;
  onSaved: (first: boolean) => void;
  onCancel: () => void;
}) {
  const { kind } = prev.status;
  return (
    <div className="review-detail" data-signpost-detail={prev.id} hidden={hidden}>
      <div className="review-post">
        <h3>Signpost {number}</h3>
        <p className="signpost-text">{wording(prev)}</p>
        <p data-signpost-meta>{ownerAndDue(prev)}</p>
        {kind === 'rescoped' && (
          <p data-signpost-was>
            Was: {prev.text}, {said(prev.ownerHint, 'no owner')}, {said(prev.due, 'no date')}
          </p>
        )}
        <p>
          <b>{statusLabel(prev)}.</b>
          {NOTE[kind]}
        </p>
        <p className="review-kind">
          <span data-signpost-kind={prev.kind} data-signpost-waited={signpostAge(prev)}>
            {KIND_LABEL[prev.kind]}, {waitedText(signpostAge(prev))}
          </span>
          {prev.kind === 'experiment' && <b className="signpost-ask">Did it work?</b>}
        </p>
      </div>
      {rescoping ? (
        <RescopeForm prev={prev} allowed={allowed} onSave={onSend} onSaved={onSaved} onCancel={onCancel} />
      ) : (
        <div className="signpost-choices" role="group" aria-label={prev.kind === 'experiment' ? `Did signpost ${number} work?` : `Mark signpost ${number}`}>
          {CHOICES[prev.kind].map((c) => (
            <button
              key={c.action}
              type="button"
              className="btn"
              data-signpost-action={c.action}
              aria-pressed={actionOf(prev.status) === c.action}
              disabled={!allowed}
              onPointerEnter={() => onHint(c.action)}
              onPointerLeave={() => onHint(null)}
              onFocus={() => onHint(c.action)}
              onBlur={() => onHint(null)}
              // A double click or a held key must not run on into the next signpost.
              onKeyDown={(e) => {
                if (e.repeat && (e.key === 'Enter' || e.key === ' ')) e.preventDefault();
              }}
              onClick={(e) => {
                if (e.detail > 1) return;
                if (c.status === null) onRescope();
                else onMark(c.action, c.status);
              }}
            >
              <MarkIcon action={c.action} />
              {c.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function RescopeForm({
  prev,
  allowed,
  onSave,
  onSaved,
  onCancel,
}: {
  prev: PreviousAction;
  allowed: boolean;
  onSave: (status: PrevStatus) => Promise<RoomError | null>;
  /** The room took the re-scope and nothing changed since it was sent. */
  onSaved: (first: boolean) => void;
  onCancel: () => void;
}) {
  // Cancel unmounts the form, which abandons a re-scope in flight: its answer cannot close a form opened again.
  const flight = useSingleFlight();
  // The re-scope in flight, cleared by any change made after it was sent.
  const sent = useRef<PrevStatus | null>(null);
  const start = prev.status.kind === 'rescoped' ? prev.status : { outcome: prev.text, ownerHint: prev.ownerHint, due: DATE.test(prev.due) ? prev.due : null };
  const [outcome, setOutcome] = useState(start.outcome);
  const [ownerHint, setOwnerHint] = useState(start.ownerHint);
  const [due, setDue] = useState(start.due ?? '');
  const wordingField = useRef<HTMLInputElement>(null);
  useEffect(() => {
    wordingField.current?.focus({ preventScroll: true });
    wordingField.current?.form?.scrollIntoView({ block: 'nearest' });
  }, []);
  const valid = outcome.trim() !== '';
  const edit = (set: (value: string) => void, value: string) => {
    sent.current = null;
    set(value);
  };
  return (
    <form
      className="signpost-rescope"
      data-signpost-rescope
      // The Enter that opened the form, still held down, must not save it.
      onKeyDown={(e) => {
        if (e.repeat && e.key === 'Enter') e.preventDefault();
      }}
      onSubmit={(e) => {
        e.preventDefault();
        if (!allowed || !valid) return;
        const first = prev.status.kind === 'open';
        const status: PrevStatus = { kind: 'rescoped', outcome, ownerHint, due: due === '' ? null : due };
        // The form stays open with its text until the room accepts the re-scope, and after that
        // too if anything was changed while it was on its way.
        flight.run(
          () => ((sent.current = status), onSave(status)),
          (refused) => {
            if (!refused && sent.current === status) onSaved(first);
          },
        );
      }}
    >
      <label>
        New wording
        <input ref={wordingField} type="text" maxLength={LIMITS.longText} value={outcome} data-rescope-field="outcome" onChange={(e) => edit(setOutcome, e.target.value)} />
      </label>
      <label>
        Owner
        <input type="text" maxLength={LIMITS.longText} value={ownerHint} data-rescope-field="owner" onChange={(e) => edit(setOwnerHint, e.target.value)} />
      </label>
      <label>
        Due (optional)
        <input type="date" value={due} data-rescope-field="due" onChange={(e) => edit(setDue, e.target.value)} />
      </label>
      <div className="signpost-form-actions">
        <button type="submit" className="btn primary" data-rescope-action="save" disabled={!allowed || !valid}>
          Save re-scope
        </button>
        <button type="button" className="btn" data-rescope-action="cancel" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}
