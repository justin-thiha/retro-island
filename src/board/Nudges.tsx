import { useRetro } from '../app/store';
import type { CardId } from '../retro/types';

/** Clarify requests on the viewer's own cards. Names the card only when the room did, never who asked (D5). */
export function Nudges() {
  const nudges = useRetro((s) => s.nudges);
  const cards = useRetro((s) => s.view.cards);
  const dismiss = useRetro((s) => s.dismissNudge);
  const shown = nudges.flatMap((id): { id: CardId | null; about: string }[] =>
    id === null ? [{ id, about: 'one of your cards' }] : cards.filter((c) => c.id === id).map((c) => ({ id, about: `"${c.text}"` })),
  );
  return (
    <div className="nudges" aria-live="polite">
      {shown.map(({ id, about }) => (
        <p key={id ?? 'unnamed'} className="nudge" data-nudge={id ?? ''}>
          <span>Someone asked you to say more about {about}. Mention it when the group gets to it.</span>
          <button type="button" className="btn small" data-nudge-dismiss="" onClick={() => dismiss(id)}>
            Dismiss
          </button>
        </p>
      ))}
    </div>
  );
}
