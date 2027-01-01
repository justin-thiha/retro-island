import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from 'react';
import { useRetro } from '../../../app/store';
import { can, LIMITS } from '../../../retro/rules';
import { columnOf, type ColumnId, type Format } from '../../../retro/formats';
import type { PublicCard } from '../../../retro/project';
import type { Author, CardRef } from '../../../retro/types';
import { PALETTE, roleOf } from '../../../world/look/palette';
import { AuthorPlate } from '../../AuthorPlate';
import { columnStyle } from '../../columnStyle';
import { ProjectButton } from '../../ProjectButton';
import { flyFrom } from '../../scene/fly';
import { Scene } from '../../scene/Scene';
import { restoreRefused, useSingleFlight } from '../pending';
import { gatherColumns, type GatherColumn } from './columns';
import { Crystal, Foot, Meadow } from './Meadow';
import { blocksDrawn, monolithColumns, settleEdits, type LostEdit, type OpenEdits } from './monolith';
import { MOTION_VARS, playReveal } from './reveal';
import './gather.css';

/** How far above their place new blocks start, in px. The same for every block (D5). */
const BLOCK_DROP = { x: 0, y: -90 };

interface Allowed {
  readonly add: boolean;
  readonly edit: boolean;
  readonly remove: boolean;
}

/** The editors open on the viewer's cards. The panel holds their text, because a reveal takes the card away. */
interface Editing {
  readonly edits: OpenEdits;
  readonly set: (id: string, column: ColumnId, next: (typed: string | null) => string | null) => void;
}

/** The meadow of monoliths (art/gather/lab.html): one stone per column of the room's format. */
export function GatherPanel() {
  const view = useRetro((s) => s.view);
  const columns = useMemo(() => gatherColumns(view), [view]);
  const [edits, setEdits] = useState<OpenEdits>(() => new Map());
  const [lost, setLost] = useState<readonly LostEdit[]>([]);
  const root = useRef<HTMLDivElement>(null);
  const seen = useRef(view);
  const stopReveal = useRef(() => {});
  const perRow = monolithColumns(columns.length, useWidth(root));
  const allowed: Allowed = {
    add: can(view, 'card/add').ok,
    edit: can(view, 'card/edit').ok,
    remove: can(view, 'card/delete').ok,
  };

  useLayoutEffect(() => {
    const was = seen.current;
    if (was === view) return;
    seen.current = view;
    const revealed = view.batches > was.batches;
    const settled = settleEdits(edits, was.myCards, view.myCards);
    if (settled.open.size < edits.size) setEdits(settled.open);
    if (revealed && settled.lost.length > 0) setLost((notes) => [...notes, ...settled.lost]);
    if (revealed && root.current) {
      const before = new Set(was.cards.map((c) => c.id));
      stopReveal.current();
      stopReveal.current = playReveal(root.current, view.cards.filter((c) => !before.has(c.id)), view.format.columns);
    }
  }, [view, edits]);
  useEffect(() => () => stopReveal.current(), []);

  const editing: Editing = {
    edits,
    set: (id, column, next) =>
      setEdits((was) => {
        const open = new Map(was);
        const text = next(was.get(id)?.text ?? null);
        if (text === null) open.delete(id);
        else open.set(id, { column, text });
        return open;
      }),
  };
  const write = (column: ColumnId) => root.current?.querySelector<HTMLElement>(`[data-composer="${column}"]`)?.focus();

  return (
    <Scene backdrop={null}>
      <Meadow />
      <div ref={root} className="gather" data-gather style={{ ...MOTION_VARS, '--per-row': perRow } as CSSProperties}>
        <div className="gather-signs">
          <section className="scene-sign" aria-label="How this works">
            <h3>{view.batches === 0 ? 'Face down until the reveal' : 'Waiting for the next reveal'}</h3>
            <p>
              Others only see a block count, which updates every {LIMITS.pendingStepMs / 1000} seconds. A revealed card is locked unless the facilitator shows
              who wrote each card.
            </p>
          </section>
          <CrystalSign format={view.format} card={view.cards.find((c) => c.id === view.crystal)} />
        </div>
        {perRow === 1 && (
          <nav className="gather-jump" aria-label="Write a card">
            {columns.map(({ spec }) => (
              <button key={spec.id} type="button" className="btn" style={columnStyle(view.format, spec.id)} data-gather-jump={spec.id} onClick={() => write(spec.id)}>
                {spec.label}
              </button>
            ))}
          </nav>
        )}
        <div className="gather-row">
          {columns.map((data) => (
            <Monolith key={data.spec.id} data={data} format={view.format} batches={view.batches} allowed={allowed} editing={editing}>
              {lost
                .filter((e) => e.column === data.spec.id)
                .map((e) => (
                  <LostEditNote
                    key={e.id}
                    edit={e}
                    locked={!view.authorsRevealed}
                    canAdd={allowed.add}
                    onDone={(focused) => {
                      setLost((notes) => notes.filter((n) => n.id !== e.id));
                      if (focused) write(e.column);
                    }}
                  />
                ))}
            </Monolith>
          ))}
        </div>
      </div>
    </Scene>
  );
}

/** The width of `ref` as last seen on screen; a closed board measures nothing. */
function useWidth(ref: RefObject<HTMLElement | null>): number {
  const [width, setWidth] = useState(() => window.innerWidth);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => {
      if (el.offsetWidth > 0) setWidth(el.offsetWidth);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [ref]);
  return width;
}

function CrystalSign({ format, card }: { format: Format; card: PublicCard | undefined }) {
  return (
    <section className="scene-sign gather-crystal" aria-label="The crystal">
      <Crystal />
      <div>
        <h3>{card ? `On the crystal: ${columnOf(format, card.column).question}` : 'Crystal'}</h3>
        <p className={card ? 'gather-text' : undefined}>{card ? card.text : 'Project a revealed card and the whole room sees it here.'}</p>
      </div>
    </section>
  );
}

const blockLine = (count: number, batches: number) =>
  count > 0 ? `${count} ${count === 1 ? 'block' : 'blocks'} from others` : batches > 0 ? 'Next blocks land here' : 'No blocks from others yet';

function Monolith({
  data,
  format,
  batches,
  allowed,
  editing,
  children,
}: {
  data: GatherColumn;
  format: Format;
  batches: number;
  allowed: Allowed;
  editing: Editing;
  children: ReactNode;
}) {
  const { id: column, question } = data.spec;
  const headingId = useId();
  const drawn = blocksDrawn(data.faceDown);
  const blocks = useRef<HTMLDivElement>(null);
  const landed = useRef(drawn);
  // Blocks are all alike, so the first ones stand for the new: they drop onto the pile together.
  useLayoutEffect(() => {
    const more = drawn - landed.current;
    landed.current = drawn;
    for (const el of [...(blocks.current?.children ?? [])].slice(0, Math.max(0, more))) flyFrom(el as HTMLElement, BLOCK_DROP);
  }, [drawn]);

  return (
    <div className="gather-stone" style={{ ...columnStyle(format, column), '--stone': PALETTE[roleOf(format, column)] } as CSSProperties}>
      <Foot />
      <section className="gather-column" data-gather-column={column} aria-labelledby={headingId}>
        <h3 id={headingId}>{question}</h3>
        <Composer column={column} question={question} enabled={allowed.add} />
        {children}
        <div className="gather-core">
          <ul className="gather-cards">
            {data.revealed.map(({ card, own }) =>
              own ? (
                <OwnCard key={card.id} cardRef={own} column={column} text={card.text} author={card.author ?? null} status={null} allowed={allowed} editing={editing} />
              ) : (
                <li key={card.id} className="gather-card" data-card-revealed={card.id}>
                  <div className="gather-flip">
                    <div className="gather-face">
                      {card.author && <AuthorPlate author={card.author} />}
                      <p className="gather-text" id={`gather-text-${card.id}`}>
                        {card.text}
                      </p>
                      <div className="gather-actions">
                        <ProjectButton card={card.id} describedBy={`gather-text-${card.id}`} />
                      </div>
                    </div>
                  </div>
                </li>
              ),
            )}
            {data.drafts.map((d) => (
              <OwnCard
                key={d.ref.id}
                cardRef={d.ref}
                column={column}
                text={d.text}
                author={null}
                status={batches === 0 ? 'Face down until the reveal' : 'Waiting for the next reveal'}
                allowed={allowed}
                editing={editing}
              />
            ))}
          </ul>
          <p className="gather-block-count">{blockLine(data.faceDown, batches)}</p>
          {drawn > 0 && (
            <div ref={blocks} className="gather-blocks" role="img" aria-label={`${data.faceDown} face-down ${data.faceDown === 1 ? 'card' : 'cards'}`}>
              {Array.from({ length: drawn }, (_, i) => (
                <span key={i} className="gather-block" data-face-down="" />
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}

/** What was typed in an editor whose card was revealed under it. Kept until it is added or dismissed, or the phase moves on, like any half-typed card. */
function LostEditNote({ edit, locked, canAdd, onDone }: { edit: LostEdit; locked: boolean; canAdd: boolean; onDone: (focused: boolean) => void }) {
  const dispatch = useRetro((s) => s.dispatch);
  const [adding, setAdding] = useState(false);
  const note = useRef<HTMLDivElement>(null);
  const text = useRef<HTMLTextAreaElement>(null);
  // Someone who has moved on while the room answered keeps their focus where they are typing.
  const done = () => onDone(document.activeElement === document.body || !!note.current?.contains(document.activeElement));
  // The editor was removed from under the player's hands: keep their focus here rather than on nothing.
  useEffect(() => {
    if (document.activeElement === document.body) text.current?.focus({ preventScroll: true });
  }, []);
  // The note stays until the room takes the card, so a refusal loses nothing.
  const add = () => {
    setAdding(true);
    void dispatch({ type: 'card/add', column: edit.column, text: edit.text.trim() }).then((refused) => (refused ? setAdding(false) : done()));
  };
  return (
    <div ref={note} className="gather-lost" role="group" aria-label="Unsaved edit" data-edit-lost="">
      <p role="status">
        {locked ? 'The card you were editing was revealed and is now locked.' : 'The card you were editing was revealed.'} Your change was not saved.
      </p>
      <textarea ref={text} readOnly rows={3} value={edit.text} aria-label="Your unsaved text" data-edit-lost-text="" />
      <div className="gather-actions">
        <button type="button" className="btn small" data-edit-lost-action="add" disabled={!canAdd || adding} onClick={add}>
          Add as a new card
        </button>
        <button type="button" className="btn small" data-edit-lost-action="dismiss" onClick={done}>
          Dismiss
        </button>
      </div>
    </div>
  );
}

function Composer({ column, question, enabled }: { column: ColumnId; question: string; enabled: boolean }) {
  const dispatch = useRetro((s) => s.dispatch);
  const [text, setText] = useState('');
  return (
    <CardField
      value={text}
      onChange={setText}
      label={`Add a card: ${question}`}
      placeholder={enabled ? 'Write a card' : 'Cards are closed in this phase'}
      disabled={!enabled}
      field={{ 'data-composer': column }}
      submitLabel="Add card"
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
  column,
  text,
  author,
  status,
  allowed,
  editing: { edits, set },
}: {
  cardRef: CardRef;
  column: ColumnId;
  text: string;
  author: Author | null;
  status: string | null;
  allowed: Allowed;
  editing: Editing;
}) {
  const dispatch = useRetro((s) => s.dispatch);
  const draft = edits.get(cardRef.id)?.text ?? null;
  const setDraft = (next: (typed: string | null) => string | null) => set(cardRef.id, column, next);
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
    setDraft(() => null);
  };
  const pending = cardRef.kind === 'draft';
  return (
    <li
      className={pending ? 'gather-draft' : 'gather-card'}
      data-card-own=""
      data-card-draft={pending ? cardRef.id : undefined}
      data-card-revealed={pending ? undefined : cardRef.id}
    >
      <div className="gather-flip">
        <div className="gather-face">
          {status !== null && (
            <p className="gather-mine">
              Only you see this. <span data-card-status="">{status}</span>
            </p>
          )}
          {author && <AuthorPlate author={author} />}
          {editing ? (
            <CardField
              value={draft}
              onChange={(t) => setDraft(() => t)}
              label="Edit card"
              focusOnMount
              onSubmit={save}
              onCancel={cancel}
              field={{ 'data-card-editor': '' }}
            />
          ) : (
            <p className="gather-text">{text}</p>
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
                  onClick={() => setDraft(() => text)}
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
        </div>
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
  submitLabel,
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
  /** Shows a button that submits, for the mouse. */
  submitLabel?: string;
  field: Record<`data-${string}`, string>;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const countId = useId();
  const trimmed = value.trim();
  // Restored text can run past the limit; the count shows how far, and the room would refuse it.
  const ready = trimmed !== '' && trimmed.length <= LIMITS.cardText;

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
    <div className={submitLabel ? 'gather-composer' : 'gather-editor'}>
      <textarea
        ref={ref}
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
            if (ready) onSubmit(trimmed);
          } else if (e.key === 'Escape' && onCancel && !e.nativeEvent.isComposing) {
            // Escape cancels the edit only; the board must not read it as closing.
            e.stopPropagation();
            onCancel();
          }
        }}
      />
      <div className="gather-under">
        <p id={countId} data-card-remaining="">
          {LIMITS.cardText - value.length} left
        </p>
        {submitLabel && (
          <button
            type="button"
            className="btn small"
            data-composer-add=""
            disabled={disabled || !ready}
            onClick={() => {
              onSubmit(trimmed);
              ref.current?.focus();
            }}
          >
            {submitLabel}
          </button>
        )}
      </div>
    </div>
  );
}
