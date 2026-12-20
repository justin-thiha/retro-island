import {
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type DragEvent,
  type MutableRefObject,
} from 'react';
import { useRetro } from '../../../app/store';
import type { PlayerView, PublicCard } from '../../../retro/project';
import { LIMITS } from '../../../retro/rules';
import type { CardId, Column, ThemeId } from '../../../retro/types';
import { COLUMN_INFO } from '../../phases';
import { ProjectButton } from '../../ProjectButton';
import { clusterGroups, dropEvent, moveOptions, type DropTarget } from './cluster';
import './cluster.css';

const CARD_MIME = 'application/x-retro-card';
const ASKED_MS = 3000;

const COLUMN_LABEL: Readonly<Record<Column, string>> = { well: 'Went well', improve: 'To improve', ask: 'Question' };

interface Zone {
  readonly onDragOver: (e: DragEvent) => void;
  readonly onDragLeave: (e: DragEvent) => void;
  readonly onDrop: (e: DragEvent) => void;
}

interface Board {
  readonly view: PlayerView;
  /** False when the move would change nothing, so nothing was sent. */
  readonly move: (card: CardId, target: DropTarget) => boolean;
  readonly zone: (key: string, target: DropTarget) => Zone;
  readonly over: string | null;
  readonly clearOver: () => void;
  /** The card whose "Move to" menu should take focus when it remounts in its new place. */
  readonly refocus: MutableRefObject<CardId | null>;
}

export function ClusterPanel() {
  const view = useRetro((s) => s.view);
  const dispatch = useRetro((s) => s.dispatch);
  const groups = useMemo(() => clusterGroups(view), [view]);
  const [over, setOver] = useState<string | null>(null);
  const refocus = useRef<CardId | null>(null);

  const move = (card: CardId, target: DropTarget) => {
    const event = dropEvent(view, card, target);
    if (event) dispatch(event);
    return event !== null;
  };
  const zone = (key: string, target: DropTarget): Zone => ({
    onDragOver: (e) => {
      if (!e.dataTransfer.types.includes(CARD_MIME)) return;
      // The innermost zone wins: a card inside a theme box is its own target.
      e.preventDefault();
      e.stopPropagation();
      e.dataTransfer.dropEffect = 'move';
      setOver(key);
    },
    onDragLeave: (e) => {
      if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver((o) => (o === key ? null : o));
    },
    onDrop: (e) => {
      const card = e.dataTransfer.getData(CARD_MIME);
      if (card === '') return;
      e.preventDefault();
      e.stopPropagation();
      setOver(null);
      move(card as CardId, target);
    },
  });
  const board: Board = { view, move, zone, over, clearOver: () => setOver(null), refocus };

  return (
    <div className="cluster" data-cluster>
      <p className="cluster-note">
        Drag a card onto another to start a theme, or onto a theme to add it. Every card also has a Move to menu, where New theme gives a card a theme of its own. Only themes get pebbles.
      </p>
      <div className="cluster-groups">
        <section
          className={over === 'loose' ? 'cluster-loose over' : 'cluster-loose'}
          aria-label="Cards not in a theme"
          data-loose=""
          {...zone('loose', { kind: 'loose' })}
        >
          <h3>Not in a theme</h3>
          {groups.loose.length === 0 ? (
            <p className="cluster-empty">Every card is in a theme. Drop a card here to take it out.</p>
          ) : (
            <CardList cards={groups.loose} board={board} />
          )}
        </section>
        {groups.themes.map((t) => (
          <ThemeBox key={t.id} id={t.id} name={t.name} cards={t.cards} board={board} />
        ))}
      </div>
    </div>
  );
}

function ThemeBox({ id, name, cards, board }: { id: ThemeId; name: string; cards: readonly PublicCard[]; board: Board }) {
  const dispatch = useRetro((s) => s.dispatch);
  const others = board.view.themes.filter((t) => t.id !== id);
  const key = `theme:${id}`;
  return (
    <section
      className={board.over === key ? 'cluster-theme over' : 'cluster-theme'}
      aria-label={`Theme ${name}`}
      data-theme={id}
      {...board.zone(key, { kind: 'theme', id })}
    >
      <div className="cluster-theme-head">
        <ThemeName id={id} name={name} />
        <span className="cluster-count" data-theme-count={cards.length}>
          {cards.length} {cards.length === 1 ? 'card' : 'cards'}
        </span>
        {others.length > 0 && (
          <select
            className="cluster-select"
            aria-label={`Merge ${name} into another theme`}
            value=""
            data-theme-merge=""
            onChange={(e) => dispatch({ type: 'theme/merge', from: id, into: e.target.value as ThemeId })}
          >
            <option value="" disabled>
              Merge into
            </option>
            {others.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        )}
      </div>
      <CardList cards={cards} board={board} />
    </section>
  );
}

/** Edits locally while focused; commits on Enter or blur, reverts on Escape, follows the view otherwise. */
function ThemeName({ id, name }: { id: ThemeId; name: string }) {
  const dispatch = useRetro((s) => s.dispatch);
  const [value, setValue] = useState(name);
  const editing = useRef(false);
  const revert = useRef(false);
  const ref = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!editing.current) setValue(name);
  }, [name]);

  // Firefox sends no focusout when a focused element is removed, which would leave the
  // input mode stuck in typing. Blur while the node is still attached.
  useLayoutEffect(() => {
    const el = ref.current;
    return () => {
      if (el && document.activeElement === el) el.blur();
    };
  }, []);

  const commit = () => {
    editing.current = false;
    const t = value.trim();
    if (revert.current || t === '' || t === name) {
      revert.current = false;
      setValue(name);
      return;
    }
    dispatch({ type: 'theme/rename', theme: id, name: t });
  };

  return (
    <input
      ref={ref}
      type="text"
      className="cluster-name"
      aria-label="Theme name"
      maxLength={LIMITS.shortText}
      value={value}
      data-theme-name=""
      onFocus={() => (editing.current = true)}
      onChange={(e) => setValue(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
          e.preventDefault();
          e.currentTarget.blur();
        } else if (e.key === 'Escape') {
          // The typing-mode handler blurs the field on Escape; the blur must not commit.
          revert.current = true;
        }
      }}
    />
  );
}

function CardList({ cards, board }: { cards: readonly PublicCard[]; board: Board }) {
  return (
    <ul className="cluster-cards">
      {cards.map((c) => (
        <CardItem key={c.id} card={c} board={board} />
      ))}
    </ul>
  );
}

function CardItem({ card, board }: { card: PublicCard; board: Board }) {
  const dispatch = useRetro((s) => s.dispatch);
  const [asked, setAsked] = useState(false);
  const select = useRef<HTMLSelectElement>(null);
  const textId = useId();
  const options = moveOptions(board.view, card.id);
  const info = COLUMN_INFO[card.column];
  const key = `card:${card.id}`;

  useEffect(() => {
    if (board.refocus.current !== card.id) return;
    board.refocus.current = null;
    select.current?.focus();
    // Mount only: the card remounts in its new group after a move.
  }, []);

  useEffect(() => {
    if (!asked) return;
    const t = setTimeout(() => setAsked(false), ASKED_MS);
    return () => clearTimeout(t);
  }, [asked]);

  return (
    <li
      className={board.over === key ? 'cluster-card over' : 'cluster-card'}
      style={{ '--col': info.colour, '--shade': info.shade } as CSSProperties}
      draggable
      data-card={card.id}
      onDragStart={(e) => {
        e.dataTransfer.setData(CARD_MIME, card.id);
        e.dataTransfer.effectAllowed = 'move';
      }}
      onDragEnd={board.clearOver}
      {...board.zone(key, { kind: 'card', id: card.id })}
    >
      <span className="cluster-column" data-card-column={card.column}>
        {COLUMN_LABEL[card.column]}
      </span>
      <p className="cluster-text" id={textId}>
        {card.text}
      </p>
      <div className="cluster-actions">
        <select
          ref={select}
          className="cluster-select"
          aria-label="Move to"
          aria-describedby={textId}
          value=""
          data-card-move=""
          disabled={options.length === 0}
          onChange={(e) => {
            const option = options[Number(e.target.value)];
            if (!option) return;
            if (board.move(card.id, option.target)) board.refocus.current = card.id;
          }}
        >
          <option value="" disabled>
            Move to
          </option>
          {options.map((o, i) => (
            <option key={i} value={i}>
              {o.label}
            </option>
          ))}
        </select>
        <button
          type="button"
          className="btn small"
          aria-describedby={textId}
          data-card-clarify={asked ? 'asked' : ''}
          onClick={() => {
            dispatch({ type: 'clarify/ping', card: card.id });
            setAsked(true);
          }}
        >
          {asked ? 'Asked' : 'Ask to clarify'}
        </button>
        <ProjectButton card={card.id} describedBy={textId} />
      </div>
    </li>
  );
}
