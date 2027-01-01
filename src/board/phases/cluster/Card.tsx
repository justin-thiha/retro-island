import { useEffect, useId, useState, type CSSProperties, type MouseEvent, type PointerEvent, type Ref } from 'react';
import { useRetro } from '../../../app/store';
import { columnOf } from '../../../retro/formats';
import type { PublicCard } from '../../../retro/project';
import { AuthorPlate } from '../../AuthorPlate';
import { columnStyle } from '../../columnStyle';
import { ProjectButton } from '../../ProjectButton';

const ASKED_MS = 3000;

function CardTags({ card }: { card: PublicCard }) {
  const format = useRetro((s) => s.view.format);
  return (
    <>
      <span className="cluster-column" data-card-column={card.column}>
        {columnOf(format, card.column).label}
      </span>
      {card.author && <AuthorPlate author={card.author} />}
    </>
  );
}

/** The whole card picks it up: the text button's ::after covers it, under the buttons above the text. */
export function CardItem({ card, held, over, pairLabel, onPick, onPair, onPointerDown }: {
  card: PublicCard;
  held: boolean;
  over: boolean;
  /** Set while another card is held that this one can pair with. */
  pairLabel: string | undefined;
  onPick: (e: MouseEvent<HTMLButtonElement>) => void;
  onPair: () => void;
  onPointerDown: (e: PointerEvent<HTMLLIElement>) => void;
}) {
  const format = useRetro((s) => s.view.format);
  const dispatch = useRetro((s) => s.dispatch);
  const [asked, setAsked] = useState(false);
  const textId = useId();

  useEffect(() => {
    if (!asked) return;
    const t = setTimeout(() => setAsked(false), ASKED_MS);
    return () => clearTimeout(t);
  }, [asked]);

  return (
    <li
      className={`cluster-card${held ? ' held' : ''}${over ? ' over' : ''}`}
      style={columnStyle(format, card.column)}
      data-card={card.id}
      onPointerDown={onPointerDown}
    >
      <div className="cluster-meta">
        <CardTags card={card} />
        {pairLabel !== undefined ? (
          <button type="button" className="btn small cluster-pair" aria-label={pairLabel} data-card-pair="" onClick={onPair}>
            Pair with this
          </button>
        ) : (
          <>
            <button
              type="button"
              className="btn small"
              aria-describedby={textId}
              data-card-clarify={asked ? 'asked' : ''}
              onClick={() => {
                void dispatch({ type: 'clarify/ping', card: card.id });
                setAsked(true);
              }}
            >
              {asked ? 'Asked' : 'Ask to clarify'}
            </button>
            <ProjectButton card={card.id} describedBy={textId} />
          </>
        )}
      </div>
      <button type="button" id={textId} className="cluster-text cluster-pick" aria-pressed={held} data-card-pick="" onClick={onPick}>
        {card.text}
      </button>
    </li>
  );
}

/** A picture of a card on the move. The real one is in its list. */
export function GhostCard({ card, className, style, ref }: {
  card: PublicCard;
  className: string;
  style: CSSProperties;
  ref: Ref<HTMLDivElement>;
}) {
  const format = useRetro((s) => s.view.format);
  return (
    <div ref={ref} className={`cluster-card cluster-ghost ${className}`} style={{ ...columnStyle(format, card.column), ...style }} aria-hidden="true">
      <div className="cluster-meta">
        <CardTags card={card} />
      </div>
      <p className="cluster-text">{card.text}</p>
    </div>
  );
}
