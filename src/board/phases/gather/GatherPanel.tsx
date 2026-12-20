import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { useRetro } from '../../../app/store';
import { can, LIMITS } from '../../../retro/rules';
import { COLUMNS, type Author, type CardRef, type Column } from '../../../retro/types';
import { AuthorPlate } from '../../AuthorPlate';
import { COLUMN_INFO } from '../../phases';
import { ProjectButton } from '../../ProjectButton';
import { restoreRefused, useSingleFlight } from '../pending';
import { gatherColumns, type GatherColumn } from './columns';
import './gather.css';

const LANDS_FACE_DOWN =
  'Lands face down. Once its text is revealed, a card is locked: nobody can edit or delete it unless the facilitator chooses to show who wrote each card.';

interface Allowed {
  readonly add: boolean;
  readonly edit: boolean;
  readonly remove: boolean;
}

export function GatherPanel() {
  const view = useRetro((s) => s.view);
  const columns = useMemo(() => gatherColumns(view), [view]);
  const allowed: Allowed = {
    add: can(view, 'card/add').ok,
    edit: can(view, 'card/edit').ok,
    remove: can(view, 'card/delete').ok,
  };
  const status = view.batches === 0 ? 'Face down until the reveal' : 'Waiting for the next reveal';
  return (
    <div className="gather" data-gather>
      <p className="gather-note">{LANDS_FACE_DOWN}</p>
      <div className="gather-columns">
        {COLUMNS.map((column) => (
          <ColumnView key={column} column={column} data={columns[column]} status={status} allowed={allowed} />
        ))}
      </div>
    </div>
  );
}

function ColumnView({
  column,
  data,
  status,
  allowed,
}: {
  column: Column;
  data: GatherColumn;
  status: string;
  allowed: Allowed;
}) {
  const info = COLUMN_INFO[column];
  const headingId = useId();
  const style = { '--col': info.colour, '--shade': info.shade } as CSSProperties;
  return (
    <section className="gather-column" data-gather-column={column} aria-labelledby={headingId} style={style}>
      <h3 id={headingId}>{info.question}</h3>
      <Composer column={column} question={info.question} enabled={allowed.add} />
      <ul className="gather-cards">
        {data.revealed.map(({ card, own }) =>
          own ? (
            <OwnCard key={card.id} cardRef={own} text={card.text} author={card.author ?? null} status={null} allowed={allowed} />
          ) : (
            <li key={card.id} className="gather-card" data-card-revealed="">
              {card.author && <AuthorPlate author={card.author} />}
              <p className="gather-text" id={`gather-text-${card.id}`}>
                {card.text}
              </p>
              <div className="gather-actions">
                <ProjectButton card={card.id} describedBy={`gather-text-${card.id}`} />
              </div>
            </li>
          ),
        )}
        {data.drafts.map((d) => (
          <OwnCard key={d.ref.id} cardRef={d.ref} text={d.text} author={null} status={status} allowed={allowed} />
        ))}
      </ul>
      {data.faceDown > 0 && (
        <div className="gather-face-down" role="img" aria-label={`${data.faceDown} face-down ${data.faceDown === 1 ? 'card' : 'cards'}`}>
          {Array.from({ length: data.faceDown }, (_, i) => (
            <span key={i} className="gather-tile" data-face-down="" />
          ))}
        </div>
      )}
    </section>
  );
}

function Composer({ column, question, enabled }: { column: Column; question: string; enabled: boolean }) {
  const dispatch = useRetro((s) => s.dispatch);
  const [text, setText] = useState('');
  return (
    <CardField
      value={text}
      onChange={setText}
      label={`Add a card: ${question}`}
      placeholder={enabled ? 'Type a card, Enter to drop' : 'Cards are closed in this phase'}
      disabled={!enabled}
      field={{ 'data-composer': column }}
      onSubmit={(t) => {
        // Cleared at once so the next card can be typed; a refused card comes back.
        setText('');
        void dispatch({ type: 'card/add', column, text: t }).then((refused) => {
          if (refused) setText((typed) => restoreRefused(t, typed, '\n'));
        });
      }}
    />
  );
}

function OwnCard({
  cardRef,
  text,
  author,
  status,
  allowed,
}: {
  cardRef: CardRef;
  text: string;
  author: Author | null;
  status: string | null;
  allowed: Allowed;
}) {
  const dispatch = useRetro((s) => s.dispatch);
  const [draft, setDraft] = useState<string | null>(null);
  const flight = useSingleFlight();
  const editButton = useRef<HTMLButtonElement>(null);
  const wasEditing = useRef(false);
  const editing = draft !== null;

  // Leaving the editor unmounts the focused control; hand focus back so Tab continues from this card.
  useEffect(() => {
    if (wasEditing.current && !editing) editButton.current?.focus();
    wasEditing.current = editing;
  }, [editing]);

  // The editor stays open with its text until the room accepts the edit. While a save is in
  // flight a further save is dropped, even one back to the old text, so the edit cannot land after it.
  const save = (t: string) =>
    flight.run(
      () => (t === text ? Promise.resolve(null) : dispatch({ type: 'card/edit', card: cardRef, text: t })),
      (refused) => {
        // Anything typed since the save was sent is not saved yet, so the editor stays open for it.
        if (!refused) setDraft((typed) => (typed?.trim() === t ? null : typed));
      },
    );
  // Cancelling abandons a save in flight, so its answer cannot close an editor opened again.
  const cancel = () => {
    flight.cancel();
    setDraft(null);
  };
  const pending = cardRef.kind === 'draft';
  return (
    <li
      className={pending ? 'gather-card own pending' : 'gather-card own'}
      data-card-own=""
      data-card-draft={pending ? '' : undefined}
      data-card-revealed={pending ? undefined : ''}
    >
      {author && <AuthorPlate author={author} />}
      {editing ? (
        <CardField
          value={draft}
          onChange={setDraft}
          label="Edit card"
          focusOnMount
          onSubmit={save}
          onCancel={cancel}
          field={{ 'data-card-editor': '' }}
        />
      ) : (
        <p className="gather-text">{text}</p>
      )}
      {status !== null && (
        <p className="gather-status" data-card-status="">
          {status}
        </p>
      )}
      <div className="gather-actions">
        {editing ? (
          <>
            <button
              type="button"
              className="btn small"
              data-card-action="save"
              disabled={!allowed.edit || draft.trim() === '' || draft.trim().length > LIMITS.cardText}
              onClick={() => save(draft.trim())}
            >
              Save
            </button>
            <button type="button" className="btn small" data-card-action="cancel" onClick={cancel}>
              Cancel
            </button>
          </>
        ) : (
          <>
            <button
              ref={editButton}
              type="button"
              className="btn small"
              data-card-action="edit"
              disabled={!allowed.edit}
              onClick={() => setDraft(text)}
            >
              Edit
            </button>
            <button
              type="button"
              className="btn small"
              data-card-action="delete"
              disabled={!allowed.remove}
              onClick={() => dispatch({ type: 'card/delete', card: cardRef })}
            >
              Delete
            </button>
            {cardRef.kind === 'revealed' && <ProjectButton card={cardRef.id} />}
          </>
        )}
      </div>
    </li>
  );
}

/** A 140 character card text box: Enter submits trimmed non-empty text, Shift+Enter breaks the line. */
function CardField({
  value,
  onChange,
  onSubmit,
  onCancel,
  label,
  placeholder,
  disabled = false,
  focusOnMount = false,
  field,
}: {
  value: string;
  onChange: (text: string) => void;
  onSubmit: (text: string) => void;
  onCancel?: () => void;
  label: string;
  placeholder?: string;
  disabled?: boolean;
  focusOnMount?: boolean;
  field: Record<`data-${string}`, string>;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const countId = useId();

  useEffect(() => {
    const el = ref.current;
    if (!focusOnMount || !el) return;
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
  }, [focusOnMount]);

  // Firefox sends no focusout when a focused element is removed, which would leave the
  // input mode stuck in typing. Blur while the node is still attached.
  useLayoutEffect(() => {
    const el = ref.current;
    return () => {
      if (el && document.activeElement === el) el.blur();
    };
  }, []);

  return (
    <div className="gather-field">
      <textarea
        ref={ref}
        rows={2}
        maxLength={LIMITS.cardText}
        value={value}
        aria-label={label}
        aria-describedby={countId}
        placeholder={placeholder}
        disabled={disabled}
        {...field}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            const t = value.trim();
            // Restored text can run past the limit; the count shows how far, and the room would refuse it.
            if (t !== '' && t.length <= LIMITS.cardText) onSubmit(t);
          } else if (e.key === 'Escape' && onCancel) {
            // Escape cancels the edit only; the board must not read it as closing.
            e.stopPropagation();
            onCancel();
          }
        }}
      />
      <p className="gather-count" id={countId} data-card-remaining="">
        {LIMITS.cardText - value.length} left
      </p>
    </div>
  );
}
