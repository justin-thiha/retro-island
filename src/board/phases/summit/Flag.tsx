import { useLayoutEffect, useRef, useState, type ButtonHTMLAttributes, type CSSProperties, type ReactNode, type RefObject } from 'react';
import { useRetro } from '../../../app/store';
import type { RoomError } from '../../../net/retroRoom';
import { webLink } from '../../../report/Report';
import { dueText, ownerName } from '../../../retro/ownerDue';
import { can, hasOutcome, isPlantedTodo, isTodo, LIMITS } from '../../../retro/rules';
import type { Action, Progress } from '../../../retro/types';
import { useSingleFlight } from '../pending';
import { Cloth, Lantern, Mound, Roll } from './art';
import { flagFields, flagPatch, toSave, type FlagEdit, type FlagFields } from './flagForm';
import { useEscape, useFocusHandoff } from './hooks';
import { KIND, Kinds } from './kinds';
import { OutcomeField } from './OutcomeField';
import { DEFAULT_OWNER_DUE, fieldsOf, unfilled } from './ownerDueForm';
import { OwnerDueFields } from './OwnerDueFields';
import { Confidence } from './WrapUp';

/** What a refusal says on the flag that caused it. Any other reason shows only on the HUD's refusal line. */
const REFUSED: Partial<Record<RoomError['code'], string>> = {
  'invalid-text': 'It needs an outcome.',
  'owner-not-present': 'The owner has to be in the room.',
  'no-such-player': 'The owner has to be in the room.',
};
const PROGRESS: readonly Progress[] = ['not started', 'in progress'];

/** How a flag arrives: a new one drops in, a planted draft unfurls. The same whoever did it (D5). */
type Entrance = 'drop' | 'unfurl' | null;

export function Flag({ action, place, live, fresh, readOnly, edit, open, tried, onTry, onOpen, onEdit, onSaved, onClose }: {
  action: Action;
  place: CSSProperties;
  /** The board is on screen, so a change to this flag can be seen to happen. */
  live: boolean;
  /** Added since the scene opened. */
  fresh: boolean;
  readOnly: boolean;
  /** What this flag's form holds, once it has been opened. A status picked for a draft waits here until it is planted. */
  edit: FlagEdit | null;
  /** Its form is the one that shows. */
  open: boolean;
  tried: boolean;
  onTry: () => void;
  onOpen: () => void;
  /** Keeps what is in the form. */
  onEdit: (edit: FlagEdit) => void;
  /** The room accepted what the form sent. */
  onSaved: () => void;
  /** Closes the form and drops what is in it. */
  onClose: () => void;
}) {
  const view = useRetro((s) => s.view);
  const dispatch = useRetro((s) => s.dispatch);
  const rejection = useRetro((s) => s.rejection);
  const [entrance, setEntrance] = useState<Entrance>(live && fresh ? 'drop' : null);
  const [stage, setStage] = useState(action.stage);
  if (stage !== action.stage) {
    setStage(action.stage);
    if (live) setEntrance('unfurl');
  }
  // A closed board cancels the animation without its end event.
  if (entrance !== null && !live) setEntrance(null);
  const flight = useSingleFlight();
  const draft = action.stage === 'draft';
  const canPlant = can(view, 'action/plant').ok;
  const why = !readOnly && tried && rejection !== null ? REFUSED[rejection.code] : undefined;
  const refusal = why && (
    <p className="flag-rejected" role="alert" data-flag-rejected={rejection?.code}>
      Not {draft ? 'planted' : 'saved'}. {why}
    </p>
  );
  const unsent = edit !== null && toSave(edit);
  const words = action.outcome || 'No text yet';
  const title = readOnly ? (
    <p className="flag-outcome">{words}</p>
  ) : (
    <FlagButton
      flag={action.id}
      className="flag-outcome"
      data-flag-action="edit"
      aria-expanded={open}
      aria-label={`Edit ${draft ? 'draft' : action.kind}: ${words}`}
      onClick={() => {
        if (open) return onClose();
        if (!edit) onEdit({ action, fields: flagFields(action) });
        onOpen();
      }}
    >
      {words}
    </FlagButton>
  );
  const facts = isTodo(action) && (
    <p className="flag-facts">
      {ownerName(view.players, action.owner) ?? 'no owner'} · {dueText(action.due) ?? 'no date'}
      {draft && action.dueHint !== '' && ` (was: ${action.dueHint})`}
      {isPlantedTodo(action) && action.progress === 'in progress' && ' · in progress'}
      {action.link !== '' && <> · <Link text={action.link} /></>}
    </p>
  );
  const send = (request: () => Promise<RoomError | null>) => {
    onTry();
    flight.run(request, (refused) => {
      if (!refused) onSaved();
    });
  };
  return (
    <li
      className={`flag${open ? ' open' : ''}${entrance ? ` ${entrance}` : ''}`}
      style={place}
      data-flag={action.id}
      data-flag-stage={action.stage}
      data-flag-outcome-kind={action.kind}
      onAnimationEnd={(e) => {
        // The entrance is over with its last part, so opening the board again does not play it twice.
        if ((e.target as Element).matches('.flag-cloth, .flag-lamp, .flag-tag')) setEntrance(null);
      }}
    >
      <div className="flag-stand">
        {!draft && action.kind === 'insight' ? (
          <>
            <Lantern />
            <div className="flag-lamp">
              <span className="flag-kind">Insight</span>
              {title}
              {action.link !== '' && <p className="flag-facts"><Link text={action.link} /></p>}
            </div>
          </>
        ) : (
          <>
            <Mound />
            <span className="flag-pole" />
            {draft ? (
              <>
                <Roll />
                <div className="flag-tag">
                  <span className="flag-kind">
                    Draft{action.kind === 'action' ? '' : ` ${action.kind}`}
                    {action.from !== null && ', from last retro'}
                  </span>
                  {title}
                  {facts}
                  {!unsent && !readOnly && (
                    <FlagButton
                      flag={action.id}
                      className="btn"
                      data-flag-action="plant"
                      aria-label={`${KIND[action.kind].plant}: ${words}`}
                      disabled={!canPlant || !hasOutcome(action)}
                      onClick={() => send(() => dispatch({ type: 'action/plant', id: action.id, progress: isTodo(action) && edit ? edit.fields.progress : 'not started' }))}
                    >
                      {KIND[action.kind].plant}
                    </FlagButton>
                  )}
                </div>
              </>
            ) : (
              <div className="flag-cloth">
                <Cloth kind={action.kind === 'experiment' ? 'experiment' : 'action'} />
                <div className="flag-words">
                  <span className="flag-kind">{KIND[action.kind].label}</span>
                  {title}
                  {facts}
                </div>
              </div>
            )}
            {isPlantedTodo(action) && <Confidence action={action.id} outcome={action.outcome} readOnly={readOnly} />}
          </>
        )}
        {!open && refusal}
        {unsent && !open && !readOnly && (
          <p className="flag-rejected" data-flag-unsaved="">
            Your changes are not saved.
          </p>
        )}
      </div>
      {open && edit && (
        <FlagForm
          action={action}
          fields={edit.fields}
          live={live}
          refusal={refusal}
          onChange={(fields) => onEdit({ action, fields })}
          // Save and Plant share one request at a time, so a save cannot slip in between a plant's edit and the plant.
          onSave={(fields) => send(() => dispatch({ type: 'action/edit', id: action.id, patch: flagPatch(fields, action) }))}
          onPlant={(fields) =>
            send(
              () =>
                // Plant only what the room accepted: after a refused edit it would plant the old saved values.
                dispatch({ type: 'action/edit', id: action.id, patch: flagPatch(fields, action) }).then(
                  (refused) => refused ?? dispatch({ type: 'action/plant', id: action.id, progress: fields.kind === 'insight' ? 'not started' : fields.progress }),
                ),
            )
          }
          onRemove={() => {
            onClose();
            void dispatch({ type: 'action/remove', id: action.id }).then((refused) => refused && onEdit(edit));
          }}
          onClose={onClose}
        />
      )}
    </li>
  );
}

/** A button on a flag. When it goes, as a draft is planted or the retro finishes, the focus stays on the flag. */
function FlagButton({ flag, ...rest }: { flag: Action['id'] } & ButtonHTMLAttributes<HTMLButtonElement>) {
  const button = useRef<HTMLButtonElement>(null);
  useFocusHandoff(button, `[data-flag="${flag}"] [data-flag-field="outcome"]`, `[data-flag="${flag}"] [data-flag-action="edit"]`, '[data-finish-heading]', '[data-draft-new]');
  return <button ref={button} type="button" {...rest} />;
}

function Link({ text }: { text: string }) {
  const href = webLink(text);
  return href === null ? text : <a href={href} target="_blank" rel="noopener noreferrer">{text}</a>;
}

/**
 * Puts the form beside its flag, inside the scene and under the capture box, and keeps it there while either
 * changes size. The scene grows when the form is taller than the room under the box.
 */
function usePlaced(pop: RefObject<HTMLElement | null>): void {
  useLayoutEffect(() => {
    const el = pop.current;
    const scene = el?.closest<HTMLElement>('.summit');
    const stand = el?.parentElement?.querySelector('.flag-stand');
    if (!el || !scene || !stand) return;
    const place = () => {
      const capture = scene.querySelector('.summit-capture')?.getBoundingClientRect();
      const lowest = (capture?.bottom ?? 0) - scene.getBoundingClientRect().top + 12;
      scene.style.minHeight = `${lowest + el.offsetHeight + 18}px`;
      const box = scene.getBoundingClientRect();
      const flag = stand.getBoundingClientRect();
      el.style.top = `${Math.max(lowest, Math.min(flag.top - box.top - 10, box.height - el.offsetHeight - 18))}px`;
      el.style.left = `${Math.max(12, Math.min(flag.left - box.left - 14, box.width - el.offsetWidth - 12))}px`;
    };
    place();
    el.scrollIntoView({ block: 'nearest' });
    const watch = new ResizeObserver(place);
    watch.observe(el);
    watch.observe(scene);
    return () => {
      watch.disconnect();
      scene.style.minHeight = '';
    };
  }, [pop]);
}

function FlagForm({ action, fields, live, refusal, onChange, onSave, onPlant, onRemove, onClose }: {
  action: Action;
  fields: FlagFields;
  live: boolean;
  refusal: ReactNode;
  onChange: (fields: FlagFields) => void;
  onSave: (fields: FlagFields) => void;
  onPlant: (fields: FlagFields) => void;
  onRemove: () => void;
  onClose: () => void;
}) {
  const allowed = useRetro((s) => can(s.view, 'action/edit').ok);
  const canPlant = useRetro((s) => can(s.view, 'action/plant').ok);
  const canRemove = useRetro((s) => can(s.view, 'action/remove').ok);
  const form = useRef<HTMLFormElement>(null);
  usePlaced(form);
  useFocusHandoff(form, `[data-flag="${action.id}"] [data-flag-action="edit"]`, '[data-draft-new]', '[data-finish-heading]');
  useEscape(live, onClose);
  const draft = action.stage === 'draft';
  const insight = fields.kind === 'insight';
  const complete = insight || unfilled(fields.ownerDue) === null;
  const save = () => {
    if (allowed && complete) onSave(fields);
  };
  return (
    <form
      ref={form}
      className="scene-sign flag-form"
      role="dialog"
      aria-label={`Edit ${draft ? 'draft' : action.kind}`}
      data-flag-form=""
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <label className="flag-wide">
        Outcome
        <OutcomeField focusOnMount value={fields.outcome} data-flag-field="outcome" onChange={(outcome) => onChange({ ...fields, outcome })} onEnter={save} />
      </label>
      <div className="flag-wide">
        <Kinds
          field="data-flag-kind"
          value={fields.kind}
          onChange={(kind) => onChange({ ...fields, kind, ownerDue: insight && !isTodo(action) ? DEFAULT_OWNER_DUE : fields.ownerDue })}
        />
        <p className="flag-meta">{KIND[fields.kind].hint}</p>
      </div>
      {!insight && (
        <OwnerDueFields field="data-flag-field" value={fields.ownerDue} saved={fieldsOf(action.owner, action.due).owner} onChange={(ownerDue) => onChange({ ...fields, ownerDue })} />
      )}
      {!insight && action.dueHint !== '' && fields.ownerDue.due !== 'date' && (
        <p className="flag-meta flag-wide" data-flag-due-hint={action.dueHint}>
          Last retro said: {action.dueHint}
        </p>
      )}
      <label className="flag-wide">
        Link (optional)
        <input type="text" maxLength={LIMITS.longText} value={fields.link} data-flag-field="link" onChange={(e) => onChange({ ...fields, link: e.target.value })} />
      </label>
      {!insight && (
        <label>
          Status
          <select value={fields.progress} data-flag-field="progress" onChange={(e) => onChange({ ...fields, progress: e.target.value as Progress })}>
            {PROGRESS.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
        </label>
      )}
      {refusal && <div className="flag-wide">{refusal}</div>}
      <div className="flag-buttons flag-wide">
        <button type="submit" className={draft ? 'btn' : 'btn primary'} data-flag-action="save" disabled={!allowed || !complete}>
          Save
        </button>
        {draft && (
          <button type="button" className="btn primary" data-flag-action="plant" disabled={!allowed || !canPlant || !complete || fields.outcome.trim() === ''} onClick={() => onPlant(fields)}>
            {KIND[fields.kind].plant}
          </button>
        )}
        <button type="button" className="btn" data-flag-action="close" onClick={onClose}>
          Close
        </button>
        <button type="button" className="btn flag-remove" data-flag-action="remove" disabled={!canRemove} onClick={onRemove}>
          Remove
        </button>
      </div>
    </form>
  );
}
