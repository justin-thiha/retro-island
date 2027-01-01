import { useRef, type Dispatch, type SetStateAction } from 'react';
import { useRetro } from '../../../app/store';
import { useRunsRoom } from '../../../app/useRunsRoom';
import { nudgeOf } from '../../../retro/nudge';
import { can, LIMITS } from '../../../retro/rules';
import type { OutcomeKind } from '../../../retro/types';
import { restoreRefused } from '../pending';
import { useFocusHandoff } from './hooks';
import { KIND, Kinds } from './kinds';
import { OutcomeField } from './OutcomeField';
import { DEFAULT_OWNER_DUE, dueOf, ownerOf, unfilled, type OwnerDue } from './ownerDueForm';
import { OwnerDueFields } from './OwnerDueFields';

export interface CaptureFields {
  readonly kind: OutcomeKind;
  readonly outcome: string;
  readonly ownerDue: OwnerDue;
}
export const EMPTY_CAPTURE: CaptureFields = { kind: 'action', outcome: '', ownerDue: DEFAULT_OWNER_DUE };

/** The box at the top of the summit: type what was agreed, press Enter, and it is planted. */
export function Capture({ fields, onChange, onAdd }: {
  fields: CaptureFields;
  onChange: Dispatch<SetStateAction<CaptureFields>>;
  /** Something is being added, so an earlier refusal is no longer the latest. */
  onAdd: () => void;
}) {
  const allowed = useRetro((s) => can(s.view, 'action/draft').ok);
  const dispatch = useRetro((s) => s.dispatch);
  const form = useRef<HTMLFormElement>(null);
  useFocusHandoff(form, '[data-finish-heading]');
  const { kind, outcome, ownerDue } = fields;
  // Text that came back after a refusal can run past the limit; it is shown, not cut.
  const tooLong = outcome.length > LIMITS.longText;
  const ready = allowed && outcome.trim() !== '' && !tooLong && (kind === 'insight' || unfilled(ownerDue) === null);
  const add = (plant: boolean) => {
    if (!ready) return;
    onAdd();
    // Cleared at once so the next one can be typed; a refused one comes back.
    onChange(EMPTY_CAPTURE);
    const todo = kind === 'insight' ? {} : { owner: ownerOf(ownerDue), due: dueOf(ownerDue) };
    void dispatch({ type: 'action/draft', kind, outcome, ...todo, plant }).then((refused) => {
      if (!refused) return;
      onChange((now) => ({
        outcome: restoreRefused(outcome, now.outcome, ' '),
        kind: now.kind === 'action' ? kind : now.kind,
        ownerDue: now.ownerDue === DEFAULT_OWNER_DUE ? ownerDue : now.ownerDue,
      }));
    });
  };
  return (
    <form
      ref={form}
      className="scene-sign summit-capture"
      onSubmit={(e) => {
        e.preventDefault();
        add(true);
      }}
    >
      <div className="summit-capture-head">
        <h3>
          <label htmlFor="summit-outcome">What will we do next?</label>
        </h3>
        <p>{KIND[kind].hint}</p>
      </div>
      <div className="summit-capture-line">
        <OutcomeField
          id="summit-outcome"
          placeholder={KIND[kind].prompt}
          value={outcome}
          data-draft-new=""
          onChange={(text) => onChange((now) => ({ ...now, outcome: text }))}
          onEnter={() => add(true)}
        />
        <button type="submit" className="btn primary" data-draft-plant disabled={!ready}>
          {KIND[kind].plant}
        </button>
      </div>
      {tooLong && (
        <p className="flag-warning" role="status" data-draft-too-long>
          {outcome.length - LIMITS.longText} characters over the limit.
        </p>
      )}
      <div className="summit-capture-under">
        <Kinds field="data-draft-kind" value={kind} onChange={(next) => onChange((now) => ({ ...now, kind: next }))} />
        {kind !== 'insight' && <OwnerDueFields field="data-draft-field" value={ownerDue} onChange={(next) => onChange((now) => ({ ...now, ownerDue: next }))} />}
        <button type="button" className="summit-quiet" data-draft-add disabled={!ready} onClick={() => add(false)}>
          Keep as draft
        </button>
      </div>
      <Nudge />
    </form>
  );
}

/** The gentle note at the fourth action or experiment (D21). Everyone reads it; the facilitator puts it away for the room. */
function Nudge() {
  const view = useRetro((s) => s.view);
  const dispatch = useRetro((s) => s.dispatch);
  const runsRoom = useRunsRoom();
  const line = nudgeOf(view);
  if (line === null) return null;
  return (
    <div className="summit-nudge" role="status" data-actions-nudge="">
      <p>{line}</p>
      {runsRoom && can(view, 'nudge/dismiss').ok && (
        <button type="button" className="summit-quiet" data-actions-nudge-dismiss="" onClick={() => void dispatch({ type: 'nudge/dismiss' })}>
          Dismiss for everyone
        </button>
      )}
    </div>
  );
}
