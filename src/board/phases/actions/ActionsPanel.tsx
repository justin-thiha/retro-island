import { useState, type ReactNode } from 'react';
import { useRetro } from '../../../app/store';
import { ownerName } from '../../../retro/export';
import type { PlayerView } from '../../../retro/project';
import { can, LIMITS, missingForPlant } from '../../../retro/rules';
import { SUGGESTED_OWNER, type Action, type ActionId, type ActionOwner, type ActionPatch, type PlayerId, type Progress } from '../../../retro/types';
import { restoreRefused, useSingleFlight } from '../pending';
import { pastDue } from './due';
import './actions.css';

type Missing = ReturnType<typeof missingForPlant>[number];
const NEEDS: Record<Missing, string> = { outcome: 'an outcome', owner: 'an owner', due: 'a date' };
const needs = (missing: readonly Missing[]) => `Needs ${missing.map((m) => NEEDS[m]).join(', ')}.`;
const PROGRESS: readonly Progress[] = ['not started', 'in progress'];

function nameOf(view: PlayerView, id: PlayerId | null): string | null {
  return id === null ? null : (view.players.find((p) => p.id === id)?.name ?? 'someone who left');
}

export function ActionsPanel() {
  const view = useRetro((s) => s.view);
  const dispatch = useRetro((s) => s.dispatch);
  // The store keeps only the latest rejection, so the panel remembers which flag sent the last plant or save.
  const [tried, setTried] = useState<ActionId | null>(null);
  const [outcome, setOutcome] = useState('');
  const drafts = view.actions.filter((a) => a.stage === 'draft');
  const planted = view.actions.filter((a) => a.stage === 'planted');
  const next = nameOf(view, view.nextFacilitator);
  const allowed = can(view, 'action/draft').ok;
  // Text that came back after a refusal can run past the limit; it is shown, not cut.
  const tooLong = outcome.length > LIMITS.longText;
  return (
    <div className="actions" data-actions>
      <p className="actions-note">
        Plant a flag for each action: a clear outcome, one owner who is here, and a date to do or review it by.
      </p>
      <form
        className="actions-add"
        onSubmit={(e) => {
          e.preventDefault();
          if (!allowed || outcome.trim() === '' || tooLong) return;
          // Cleared at once so the next draft can be typed; a refused draft comes back.
          setOutcome('');
          void dispatch({ type: 'action/draft', outcome }).then((refused) => {
            if (refused) setOutcome((typed) => restoreRefused(outcome, typed, ' '));
          });
        }}
      >
        <label>
          New draft flag
          <input type="text" maxLength={LIMITS.longText} placeholder="What will be true when this is done?" value={outcome} data-draft-new onChange={(e) => setOutcome(e.target.value)} />
        </label>
        <button type="submit" className="btn" data-draft-add disabled={!allowed || outcome.trim() === '' || tooLong}>
          Add draft
        </button>
        {tooLong && (
          <p className="flag-meta flag-warning" role="status" data-draft-too-long>
            {outcome.length - LIMITS.longText} characters over the limit.
          </p>
        )}
      </form>

      <h3>Drafts</h3>
      {drafts.length === 0 ? (
        <p className="placeholder">No drafts. Add one above.</p>
      ) : (
        <ol className="actions-list">
          {drafts.map((a) => (
            <Flag key={a.id} action={a} tried={tried === a.id} onTry={() => setTried(a.id)} />
          ))}
        </ol>
      )}

      <h3>Planted flags</h3>
      {planted.length === 0 ? (
        <p className="placeholder">No flags planted yet.</p>
      ) : (
        <ol className="actions-list">
          {planted.map((a) => (
            <Flag key={a.id} action={a} tried={tried === a.id} onTry={() => setTried(a.id)} />
          ))}
        </ol>
      )}

      <p className="actions-next" data-next-facilitator={view.nextFacilitator ?? ''}>
        Next facilitator: <strong>{next ?? 'not chosen yet'}</strong>
      </p>
    </div>
  );
}

function Flag({ action, tried, onTry }: { action: Action; tried: boolean; onTry: () => void }) {
  const view = useRetro((s) => s.view);
  const dispatch = useRetro((s) => s.dispatch);
  const rejection = useRetro((s) => s.rejection);
  const [editing, setEditing] = useState(false);
  // Kept here because the form below remounts on every accepted save.
  const [draftProgress, setDraftProgress] = useState<Progress>('not started');
  const flight = useSingleFlight();
  const canEdit = can(view, 'action/edit').ok;
  const canRemove = can(view, 'action/remove').ok;
  const missing = action.stage === 'draft' ? missingForPlant(action) : [];
  const verb = action.stage === 'draft' ? 'planted' : 'saved';
  const rejected =
    !tried || rejection === null
      ? null
      : rejection.code === 'not-plantable'
        ? `Not ${verb}. ${needs(rejection.missing)}`
        : rejection.code === 'owner-not-present'
          ? `Not ${verb}. The owner has to be in the room.`
          : null;
  const remove = (
    <button type="button" className="btn" data-flag-action="remove" disabled={!canRemove} onClick={() => dispatch({ type: 'action/remove', id: action.id })}>
      Remove
    </button>
  );
  return (
    <li className="flag" data-flag={action.id} data-flag-stage={action.stage}>
      {action.stage === 'planted' && !editing ? (
        <>
          <p className="flag-outcome">{action.outcome}</p>
          <p className="flag-meta">
            {ownerName(view.players, action)} · {action.due} · {action.link || 'No link'} · <strong>{action.progress}</strong>
          </p>
          <div className="flag-buttons">
            <button type="button" className="btn" data-flag-action="edit" disabled={!canEdit} onClick={() => setEditing(true)}>
              Edit
            </button>
            {remove}
          </div>
        </>
      ) : (
        <>
          {action.ownerHint !== '' && <p className="flag-meta">Suggested: {action.ownerHint}</p>}
          <FlagForm
            // Remounts when the saved flag changes, so another player's edit replaces stale local fields.
            key={[action.outcome, action.owner, action.due, action.link, action.stage === 'planted' ? action.progress : ''].join('\n')}
            action={action}
            allowed={canEdit}
            remove={remove}
            draftProgress={draftProgress}
            onDraftProgress={setDraftProgress}
            // Save and Plant share one request at a time, so a save cannot slip in between a plant's edit and the plant.
            onSave={(patch) => {
              onTry();
              flight.run(() => dispatch({ type: 'action/edit', id: action.id, patch }));
            }}
            onPlant={(patch, progress) => {
              onTry();
              // Plant only what the room accepted: after a refused edit it would plant the old saved values.
              flight.run(() =>
                dispatch({ type: 'action/edit', id: action.id, patch }).then(
                  (refused) => refused ?? dispatch({ type: 'action/plant', id: action.id, progress }),
                ),
              );
            }}
            onClose={action.stage === 'planted' ? () => setEditing(false) : null}
          />
          {missing.length > 0 && (
            <p className="flag-meta" data-flag-missing={missing.join(' ')}>
              {needs(missing)}
            </p>
          )}
        </>
      )}
      {rejected && (
        <p className="flag-rejected" data-flag-rejected={rejection?.code}>
          {rejected}
        </p>
      )}
    </li>
  );
}

function FlagForm({
  action,
  allowed,
  remove,
  draftProgress,
  onDraftProgress,
  onSave,
  onPlant,
  onClose,
}: {
  action: Action;
  allowed: boolean;
  remove: ReactNode;
  draftProgress: Progress;
  onDraftProgress: (progress: Progress) => void;
  onSave: (patch: ActionPatch) => void;
  onPlant: (patch: ActionPatch, progress: Progress) => void;
  onClose: (() => void) | null;
}) {
  const players = useRetro((s) => s.view.players);
  const canPlant = useRetro((s) => can(s.view, 'action/plant').ok);
  const [outcome, setOutcome] = useState(action.outcome);
  const [owner, setOwner] = useState<string>(action.owner ?? '');
  const [due, setDue] = useState(action.due ?? '');
  const [link, setLink] = useState(action.link);
  const [progress, setProgress] = useState<Progress>(action.stage === 'planted' ? action.progress : draftProgress);
  // An owner who stepped away stays selectable, so saving other fields does not silently drop them.
  const choices = players.filter((p) => p.present || p.id === action.owner);
  // A chosen person who has since left is no longer an option, so the select shows no one: send no one.
  const listed = owner === SUGGESTED_OWNER ? action.ownerHint !== '' : choices.some((p) => p.id === owner);
  const shownOwner = listed ? owner : '';
  const patch = (): ActionPatch => ({
    outcome,
    owner: shownOwner === '' ? null : (shownOwner as ActionOwner),
    due: due === '' ? null : due,
    link,
    ...(action.stage === 'planted' ? { progress } : {}),
  });
  return (
    <form
      className="flag-form"
      onSubmit={(e) => {
        e.preventDefault();
        if (allowed) onSave(patch());
      }}
    >
      <label className="flag-wide">
        Outcome
        <input type="text" maxLength={LIMITS.longText} value={outcome} data-flag-field="outcome" onChange={(e) => setOutcome(e.target.value)} />
      </label>
      <label>
        Owner
        <select value={shownOwner} data-flag-field="owner" onChange={(e) => setOwner(e.target.value)}>
          <option value="">Choose one person</option>
          {action.ownerHint !== '' && (
            // Carried from last retro: the person it named may not be in the room today.
            <option value={SUGGESTED_OWNER}>{action.ownerHint} (suggested)</option>
          )}
          {choices.map((p) => (
            <option key={p.id} value={p.id}>
              {p.present ? p.name : `${p.name} (away)`}
            </option>
          ))}
        </select>
      </label>
      <label>
        Due or review by
        <input type="date" value={due} data-flag-field="due" onChange={(e) => setDue(e.target.value)} />
      </label>
      {action.dueHint !== '' && due === '' && (
        <p className="flag-meta flag-wide" data-flag-due-hint={action.dueHint}>
          Last retro said: {action.dueHint}. Pick a date to plant it.
        </p>
      )}
      {pastDue(due, Date.now()) && (
        <p className="flag-meta flag-wide flag-warning" role="status" data-flag-past={due}>
          That date has already passed. Plant it anyway, or pick a later one.
        </p>
      )}
      <label className="flag-wide">
        Link (optional)
        <input type="text" maxLength={LIMITS.longText} value={link} data-flag-field="link" onChange={(e) => setLink(e.target.value)} />
      </label>
      <label>
        Status
        <select
          value={progress}
          data-flag-field="progress"
          onChange={(e) => {
            const chosen = e.target.value as Progress;
            setProgress(chosen);
            if (action.stage === 'draft') onDraftProgress(chosen);
          }}
        >
          {PROGRESS.map((p) => (
            <option key={p} value={p}>
              {p}
            </option>
          ))}
        </select>
      </label>
      <div className="flag-buttons flag-wide">
        <button type="submit" className="btn" data-flag-action="save" disabled={!allowed}>
          Save
        </button>
        {action.stage === 'draft' && (
          <button type="button" className="btn primary" data-flag-action="plant" disabled={!allowed || !canPlant} onClick={() => onPlant(patch(), progress)}>
            Plant flag
          </button>
        )}
        {onClose ? (
          <button type="button" className="btn" data-flag-action="close" onClick={onClose}>
            Close
          </button>
        ) : (
          remove
        )}
      </div>
    </form>
  );
}
