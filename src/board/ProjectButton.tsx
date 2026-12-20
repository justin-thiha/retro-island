import { useRetro } from '../app/store';
import type { CardId } from '../retro/types';

/** Puts a revealed card on the crystal, or says it is already there. */
export function ProjectButton({ card, describedBy }: { card: CardId; describedBy?: string }) {
  const projected = useRetro((s) => s.view.crystal === card);
  const dispatch = useRetro((s) => s.dispatch);
  if (projected) {
    return (
      <span className="crystal-on" data-crystal-on={card} aria-describedby={describedBy}>
        On the crystal
      </span>
    );
  }
  return (
    <button
      type="button"
      className="btn small"
      aria-describedby={describedBy}
      data-card-project={card}
      onClick={() => dispatch({ type: 'crystal/place', card })}
    >
      Project
    </button>
  );
}
