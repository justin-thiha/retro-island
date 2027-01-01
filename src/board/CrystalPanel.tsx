import { useId } from 'react';
import { useRetro } from '../app/store';
import type { Format } from '../retro/formats';
import type { PublicCard } from '../retro/project';
import { AuthorPlate } from './AuthorPlate';
import { columnStyle } from './columnStyle';
import { clusterGroups } from './phases/cluster/cluster';
import { ProjectButton } from './ProjectButton';
import { Reactions } from './Reactions';

/** Every revealed card, grouped by theme, each one a click from the crystal. */
export function CrystalPanel() {
  const view = useRetro((s) => s.view);
  const dispatch = useRetro((s) => s.dispatch);
  const groups = clusterGroups(view);
  const projected = view.cards.find((c) => c.id === view.crystal);
  const sections = [
    ...groups.themes.map((t) => ({ key: t.id as string, name: t.name, cards: t.cards })),
    ...(groups.loose.length > 0 ? [{ key: 'loose', name: 'No theme', cards: groups.loose }] : []),
  ];
  return (
    <div className="crystal-panel" data-crystal-panel>
      <div className="crystal-now">
        <p data-crystal-now={projected?.id ?? ''}>
          {projected ? (
            <>
              On the crystal: <strong>{projected.text}</strong> {projected.author && <AuthorPlate author={projected.author} />}
            </>
          ) : (
            'The crystal is empty. Project a card so everyone on the island can read it.'
          )}
        </p>
        {/* While a topic runs, reactions count for it, in the banner. */}
        {view.topic === null && <Reactions />}
        <button
          type="button"
          className="btn small"
          data-crystal-clear
          disabled={view.crystal === null}
          onClick={() => dispatch({ type: 'crystal/clear' })}
        >
          Clear
        </button>
      </div>
      {sections.length === 0 ? (
        <p className="placeholder">No cards have been revealed yet.</p>
      ) : (
        sections.map((g) => (
          <section key={g.key} className="crystal-group" aria-label={g.name} data-crystal-group={g.key}>
            <h3>{g.name}</h3>
            <ul>
              {g.cards.map((c) => (
                <PickerCard key={c.id} card={c} format={view.format} />
              ))}
            </ul>
          </section>
        ))
      )}
    </div>
  );
}

function PickerCard({ card, format }: { card: PublicCard; format: Format }) {
  const textId = useId();
  return (
    <li className="crystal-card" data-picker-card={card.id} style={columnStyle(format, card.column)}>
      <p id={textId}>{card.text}</p>
      {card.author && <AuthorPlate author={card.author} />}
      <ProjectButton card={card.id} describedBy={textId} />
    </li>
  );
}
