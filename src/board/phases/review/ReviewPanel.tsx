import { useRef, useState } from 'react';
import { useRetro } from '../../../app/store';
import { can, DATE, LIMITS } from '../../../retro/rules';
import type { PreviousAction, PrevStatus } from '../../../retro/types';
import type { RoomError } from '../../../net/retroRoom';
import { useSingleFlight } from '../pending';
import './review.css';

export const STATUS_LABEL: Record<PrevStatus['kind'], string> = {
  open: 'Not marked yet',
  done: 'Done',
  carried: 'Still relevant',
  rescoped: 'Re-scoped',
};

export function ReviewPanel() {
  const previous = useRetro((s) => s.view.previous);
  const allowed = useRetro((s) => can(s.view, 'previous/mark').ok);
  if (previous.length === 0) {
    return (
      <p className="placeholder" data-signposts-empty>
        Nothing to review: no actions were pasted at setup.
      </p>
    );
  }
  return (
    <div className="review" data-review>
      <p className="review-note">
        Walk the signposts from last retro. Mark each one done, still relevant, or re-scoped. Still relevant and
        re-scoped actions wait at the summit as draft flags.
      </p>
      <ol className="review-list">
        {previous.map((p) => (
          <Signpost key={p.id} prev={p} allowed={allowed} />
        ))}
      </ol>
    </div>
  );
}

function Signpost({ prev, allowed }: { prev: PreviousAction; allowed: boolean }) {
  const dispatch = useRetro((s) => s.dispatch);
  const [rescoping, setRescoping] = useState(false);
  const mark = (status: PrevStatus) => dispatch({ type: 'previous/mark', id: prev.id, status });
  const kind = prev.status.kind;
  // After a re-scope the header shows the new owner and date, not last retro's.
  const shown = prev.status.kind === 'rescoped' ? { owner: prev.status.ownerHint, due: prev.status.due ?? '' } : { owner: prev.ownerHint, due: prev.due };
  return (
    <li className="signpost" data-signpost={prev.id} data-signpost-status={kind}>
      <p className="signpost-text">{prev.text}</p>
      <p className="signpost-meta" data-signpost-meta>
        {shown.owner || 'No owner'} · {shown.due || 'No date'}
      </p>
      <p className="signpost-status">
        <strong>{STATUS_LABEL[kind]}</strong>
        {prev.status.kind === 'rescoped' &&
          `: "${prev.status.outcome}", ${prev.status.ownerHint || 'no owner'}, ${prev.status.due ?? 'no date'}.`}
        {(kind === 'carried' || kind === 'rescoped') && (
          <span className="signpost-flag"> A draft flag waits at the summit.</span>
        )}
      </p>
      {rescoping ? (
        <RescopeForm
          prev={prev}
          allowed={allowed}
          onDone={() => setRescoping(false)}
          onSave={mark}
        />
      ) : (
        <div className="signpost-choices" role="group" aria-label={`Mark "${prev.text}"`}>
          <button type="button" className="btn" data-signpost-action="done" aria-pressed={kind === 'done'} disabled={!allowed} onClick={() => mark({ kind: 'done' })}>
            Done
          </button>
          <button type="button" className="btn" data-signpost-action="carried" aria-pressed={kind === 'carried'} disabled={!allowed} onClick={() => mark({ kind: 'carried' })}>
            Still relevant
          </button>
          <button type="button" className="btn" data-signpost-action="rescope" aria-pressed={kind === 'rescoped'} disabled={!allowed} onClick={() => setRescoping(true)}>
            Re-scope
          </button>
        </div>
      )}
    </li>
  );
}

function RescopeForm({
  prev,
  allowed,
  onSave,
  onDone,
}: {
  prev: PreviousAction;
  allowed: boolean;
  onSave: (status: PrevStatus) => Promise<RoomError | null>;
  onDone: () => void;
}) {
  // Cancel unmounts the form, which abandons a re-scope in flight: its answer cannot close a form opened again.
  const flight = useSingleFlight();
  // The re-scope in flight, cleared by any change made after it was sent.
  const sent = useRef<PrevStatus | null>(null);
  const start = prev.status.kind === 'rescoped' ? prev.status : { outcome: prev.text, ownerHint: prev.ownerHint, due: DATE.test(prev.due) ? prev.due : null };
  const [outcome, setOutcome] = useState(start.outcome);
  const [ownerHint, setOwnerHint] = useState(start.ownerHint);
  const [due, setDue] = useState(start.due ?? '');
  const valid = outcome.trim() !== '';
  const edit = (set: (value: string) => void, value: string) => {
    sent.current = null;
    set(value);
  };
  return (
    <form
      className="signpost-rescope"
      data-signpost-rescope
      onSubmit={(e) => {
        e.preventDefault();
        if (!allowed || !valid) return;
        const status: PrevStatus = { kind: 'rescoped', outcome, ownerHint, due: due === '' ? null : due };
        // The form stays open with its text until the room accepts the re-scope, and after that
        // too if anything was changed while it was on its way.
        flight.run(
          () => ((sent.current = status), onSave(status)),
          (refused) => {
            if (!refused && sent.current === status) onDone();
          },
        );
      }}
    >
      <label>
        New wording
        <input type="text" maxLength={LIMITS.longText} value={outcome} data-rescope-field="outcome" onChange={(e) => edit(setOutcome, e.target.value)} />
      </label>
      <label>
        Owner
        <input type="text" maxLength={LIMITS.longText} value={ownerHint} data-rescope-field="owner" onChange={(e) => edit(setOwnerHint, e.target.value)} />
      </label>
      <label>
        Due (optional)
        <input type="date" value={due} data-rescope-field="due" onChange={(e) => edit(setDue, e.target.value)} />
      </label>
      <div className="signpost-choices">
        <button type="submit" className="btn primary" data-rescope-action="save" disabled={!allowed || !valid}>
          Save re-scope
        </button>
        <button type="button" className="btn" data-rescope-action="cancel" onClick={onDone}>
          Cancel
        </button>
      </div>
    </form>
  );
}
