import { REACTION_FACE, REACTIONS, type Reaction } from '../toys/reactions';
import { ringPoint } from './wheelPointer';
import './reactions.css';

/** The six reactions round a label. On the island they are a picture the mouse steers; on the board, with `onPick`, they are buttons. */
export function ReactionRing({
  where,
  picked,
  onPoint,
  onPick,
}: {
  where: 'island' | 'board';
  picked: Reaction | null;
  onPoint?: (reaction: Reaction | null) => void;
  onPick?: (reaction: Reaction) => void;
}) {
  return (
    <div className="reaction-ring" data-reaction-wheel={where}>
      <span className="reaction-label" aria-hidden={onPick ? true : undefined}>
        {picked ? REACTION_FACE[picked].label : 'Reactions'}
      </span>
      {REACTIONS.map((reaction, i) => {
        const { glyph, label } = REACTION_FACE[reaction];
        const { x, y } = ringPoint(reaction);
        const chip = {
          className: 'reaction-chip',
          style: { left: `calc(50% + ${x}px)`, top: `calc(50% + ${y}px)` },
          'data-reaction': reaction,
          'data-picked': reaction === picked ? '' : undefined,
          'aria-label': label,
        };
        return onPick ? (
          <button
            key={reaction}
            type="button"
            {...chip}
            onFocus={() => onPoint?.(reaction)}
            onPointerEnter={() => onPoint?.(reaction)}
            onClick={() => onPick(reaction)}
          >
            {glyph}
          </button>
        ) : (
          <span key={reaction} role="img" {...chip}>
            {glyph}
            <span className="reaction-number">{i + 1}</span>
          </span>
        );
      })}
    </div>
  );
}
