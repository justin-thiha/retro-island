import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react';
import { flushSync } from 'react-dom';
import { useCoarsePointer } from '../../../app/device';
import { useRetro } from '../../../app/store';
import { isTextField } from '../../../app/useInputMode';
import type { PublicCard } from '../../../retro/project';
import type { CardId, ThemeId } from '../../../retro/types';
import { Scene } from '../../scene/Scene';
import { CardItem, GhostCard } from './Card';
import { clusterGroups, dropEvent, holdTargets, themeForKey, type DropEvent, type DropTarget } from './cluster';
import { countCards, Islet, LagoonArt, NewIslet, SEA } from './Lagoon';
import { cardOf, focusAt, focusCard, Settle, type ListName } from './Settle';
import { useCardDrag, type Aim } from './useCardDrag';
import './cluster.css';

const NOTHING_CHANGED = 'The card is already there, so nothing changed.';
const CARD_FIRST = 'A theme starts with a card. Pick one up first, then pick New theme.';

/** One of this player's placements. */
interface Placed {
  readonly event: DropEvent;
  readonly card: CardId;
  /** Where it was, so focus can go to the card that took its place. */
  readonly list: ListName;
  readonly at: number;
  readonly keyboard: boolean;
  readonly from: DOMRect | undefined;
}

const sameTarget = (a: DropTarget, b: DropTarget) => a.kind === b.kind && ('id' in a ? a.id : null) === ('id' in b ? b.id : null);
const usingKeyboard = () => document.activeElement?.matches(':focus-visible') ?? false;

/** The cluster phase as a lagoon (art/cluster/lab.html): loose cards on a beach, and an islet for each theme. */
export function ClusterPanel() {
  const view = useRetro((s) => s.view);
  const dispatch = useRetro((s) => s.dispatch);
  const touch = useCoarsePointer();
  const { themes, loose } = useMemo(() => clusterGroups(view), [view]);

  const [held, setHeld] = useState<CardId | null>(null);
  const [open, setOpen] = useState<ThemeId | null>(null);
  /** On a phone, the open theme's cards have the beach's place. */
  const [reading, setReading] = useState(false);
  const [hint, setHint] = useState('');
  const [said, setSaid] = useState({ n: 0, text: '' });

  const root = useRef<HTMLDivElement>(null);
  const openPane = useRef<HTMLElement>(null);
  /** Moves the room has not answered yet. */
  const sent = useRef<readonly Placed[]>([]);
  const [landed, setLanded] = useState<Placed | null>(null);
  /** The theme this player just made, while its sign waits for a name. */
  const made = useRef<ThemeId | null>(null);
  const settled = useRef(false);
  useEffect(() => {
    settled.current = true;
  }, []);

  const heldCard = view.cards.find((c) => c.id === held) ?? null;
  const openTheme = themes.find((t) => t.id === open) ?? null;
  if (reading && !openTheme) setReading(false);

  const say = (text: string) => setSaid((s) => ({ n: s.n + 1, text }));
  const explain = (text: string) => {
    setHint(text);
    say(text);
  };

  const hold = (card: CardId) => {
    setHeld(card);
    setHint('');
    say(touch ? 'Card picked up. Pick a theme.' : 'Card picked up. Pick a theme, or press its number.');
  };
  const putDown = () => {
    if (!heldCard || !root.current) return;
    setHeld(null);
    if (!focusCard(cardOf(root.current, heldCard.id), usingKeyboard())) root.current.focus({ preventScroll: true });
  };

  const place = (card: CardId, target: DropTarget, from?: DOMRect) => {
    setHeld(null);
    setHint('');
    const moving = view.cards.find((c) => c.id === card);
    if (!moving) return;
    const event = dropEvent(view, card, target);
    if (!event) return explain(NOTHING_CHANGED);
    const list = moving.theme !== null && moving.theme === openTheme?.id ? 'open' : 'loose';
    const move: Placed = {
      event,
      card,
      list,
      at: Math.max(0, (list === 'open' ? openTheme!.cards : loose).indexOf(moving)),
      keyboard: usingKeyboard(),
      from,
    };
    sent.current = [...sent.current, move];
    void dispatch(event).then((refused) => {
      sent.current = sent.current.filter((p) => p !== move);
      if (!refused) setLanded(move);
    });
  };

  // The room sends a move's view and then accepts it, so by now the view is the one this move made.
  // A teammate's move of the same card, even into a theme of the same name, is never taken for it.
  useLayoutEffect(() => {
    if (!landed) return;
    const at = view.cards.find((c) => c.id === landed.card)?.theme ?? null;
    if (landed.event.type === 'card/assign' && landed.event.theme !== at) return;
    const theme = view.themes.find((t) => t.id === at);
    say(theme ? `Card moved to ${theme.name}.` : 'Card is back on the beach.');
    const created = landed.event.type === 'theme/create' ? theme : undefined;
    if (created) setOpen(created.id);

    const scene = root.current!;
    const active = document.activeElement;
    const elsewhere = active !== document.body && !scene.contains(active);
    // Another card on its way, or in hand, is where the player is now.
    if (heldCard || sent.current.length > 0 || elsewhere || isTextField(active)) return;
    if (created) {
      made.current = created.id;
      const sign = scene.querySelector<HTMLTextAreaElement>(`[data-theme="${created.id}"] [data-theme-name]`);
      sign?.focus();
      sign?.select();
    } else if (!focusAt(scene, landed.list, landed.at, landed.keyboard)) {
      focusAt(scene, 'loose', 0, landed.keyboard);
    }
  }, [landed]);

  const aim = (card: CardId, x: number, y: number): Aim | null => {
    const under = document.elementFromPoint(x, y);
    if (!under || !root.current?.contains(under)) return null;
    const own = view.cards.find((c) => c.id === card)?.theme ?? null;
    const id = under.closest<HTMLElement>('[data-card]')?.dataset.card;
    const onto = view.cards.find((c) => c.id === id);
    if (onto && onto.id !== card && (onto.theme === null || onto.theme !== own)) return { mark: `card:${onto.id}`, target: { kind: 'card', id: onto.id } };
    const theme = under.closest<HTMLElement>('[data-theme]')?.dataset.theme as ThemeId | undefined;
    if (theme) return { mark: `theme:${theme}`, target: { kind: 'theme', id: theme } };
    if (under.closest('[data-theme-new]')) return { mark: 'new', target: { kind: 'new' } };
    if (under.closest('[data-loose]')) return { mark: 'loose', target: { kind: 'loose' } };
    if (openTheme && under.closest('[data-theme-cards]')) return { mark: 'open', target: { kind: 'theme', id: openTheme.id } };
    return null;
  };
  const drag = useCardDrag({
    root,
    aim,
    onStart: () => {
      setHeld(null);
      setHint('');
      // Escape cancels the drag only while focus is in the scene, and Safari does not focus a pressed button.
      if (!root.current?.contains(document.activeElement)) root.current?.focus({ preventScroll: true });
    },
    onDrop: place,
  });

  const draggedCard = view.cards.find((c) => c.id === drag.card) ?? null;
  const carried = draggedCard ?? heldCard;
  const offers = useMemo(() => (carried ? holdTargets(view, carried.id) : []), [view, carried]);
  const offerFor = (target: DropTarget) => offers.find((o) => sameTarget(o.target, target))?.label;
  const beachOffer = heldCard && offerFor({ kind: 'loose' });

  const pickCard = (card: PublicCard, e: MouseEvent<HTMLButtonElement>) => {
    if (drag.endedWith(e)) return;
    // Safari does not focus a button on click, and the keys need focus in the scene.
    e.currentTarget.focus({ preventScroll: true });
    if (heldCard?.id === card.id) putDown();
    else if (heldCard && card.theme === null) place(heldCard.id, { kind: 'card', id: card.id });
    else hold(card.id);
  };
  const pickTheme = (id: ThemeId) => {
    if (heldCard) return place(heldCard.id, { kind: 'theme', id });
    flushSync(() => {
      setOpen(id);
      setReading(true);
      setHint('');
    });
    openPane.current?.scrollIntoView({ block: 'nearest' });
  };
  const pickNew = () => {
    if (heldCard) place(heldCard.id, { kind: 'new' });
    else explain(CARD_FIRST);
  };
  const focusIslet = (id: ThemeId) => root.current?.querySelector<HTMLElement>(`[data-theme="${id}"] [data-theme-open]`)?.focus({ preventScroll: true });
  const showBeach = () => {
    flushSync(() => setReading(false));
    if (openTheme && !focusAt(root.current!, 'loose', 0)) focusIslet(openTheme.id);
  };
  const merge = (into: ThemeId) => {
    const target = themes.find((t) => t.id === into);
    if (!openTheme || !target) return;
    setOpen(into);
    void dispatch({ type: 'theme/merge', from: openTheme.id, into }).then((refused) => {
      if (!refused) say(`${openTheme.name} merged into ${target.name}.`);
    });
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.nativeEvent.isComposing || e.ctrlKey || e.metaKey || e.altKey) return;
    if (isTextField(e.target) || e.target instanceof HTMLSelectElement) return;
    const key = e.key.toLowerCase();
    if (drag.card) {
      if (key !== 'escape') return;
      drag.cancel();
    } else if (heldCard) {
      const theme = themeForKey(view, e.key);
      if (theme) place(heldCard.id, { kind: 'theme', id: theme });
      else if (key === 'n') place(heldCard.id, { kind: 'new' });
      else if (key === 'b') place(heldCard.id, { kind: 'loose' });
      else if (key === 'escape') putDown();
      else return;
    } else return;
    e.preventDefault();
    // The board closes on an Escape that reaches the window.
    e.stopPropagation();
  };

  const cardItems = (cards: readonly PublicCard[]) =>
    cards.map((c) => (
      <CardItem
        key={c.id}
        card={c}
        held={c.id === carried?.id}
        over={drag.over === `card:${c.id}`}
        pairLabel={offerFor({ kind: 'card', id: c.id })}
        onPick={(e) => pickCard(c, e)}
        onPair={() => heldCard && place(heldCard.id, { kind: 'card', id: c.id })}
        onPointerDown={drag.start(c.id)}
      />
    ));

  return (
    <Scene backdrop={SEA}>
      <div
        ref={root}
        className={`cluster${carried ? ' holding' : ''}${reading ? ' reading' : ''}`}
        tabIndex={-1}
        data-cluster
        onKeyDown={onKeyDown}
      >
        <section className="cluster-lagoon" aria-label="Themes">
          <LagoonArt />
          <ul className="cluster-islets">
            {themes.map((t, i) => (
              <Islet
                key={t.id}
                theme={t}
                position={i + 1}
                isOpen={t.id === openTheme?.id}
                holding={carried !== null}
                putLabel={offerFor({ kind: 'theme', id: t.id })}
                over={drag.over === `theme:${t.id}`}
                settled={settled}
                onPick={() => pickTheme(t.id)}
                onNameEnter={() => {
                  if (made.current !== t.id || !focusAt(root.current!, 'loose', 0)) focusIslet(t.id);
                }}
                onNameLeave={() => (made.current = null)}
              />
            ))}
            <NewIslet holding={carried !== null} offered={offerFor({ kind: 'new' }) !== undefined} over={drag.over === 'new'} onPick={pickNew} />
          </ul>
        </section>

        <div className="cluster-strip" data-cluster-strip="">
          {heldCard ? (
            <>
              <p>
                <b>Where does this card go?</b>
                <br />
                {touch
                  ? 'Pick a place, or another card to pair them.'
                  : themes.length === 0
                  ? 'Press N to start a theme, or pick another card to pair them.'
                  : themes.length > 9
                    ? 'Press 1 to 9 for the first nine themes. Click or Tab to the rest.'
                    : 'Pick a theme, or press its number.'}
              </p>
              {touch && (
                <div className="cluster-targets" role="group" aria-label="Where to put the card" data-cluster-targets="">
                  {themes.map((t) => {
                    const target = { kind: 'theme', id: t.id } as const;
                    const label = offerFor(target);
                    return (
                      label && (
                        <button key={t.id} type="button" className="btn" aria-label={label} data-cluster-target={t.id} onClick={() => place(heldCard.id, target)}>
                          {t.name}
                        </button>
                      )
                    );
                  })}
                  {offerFor({ kind: 'new' }) && (
                    <button type="button" className="btn" data-cluster-target="new" onClick={() => place(heldCard.id, { kind: 'new' })}>
                      New theme
                    </button>
                  )}
                </div>
              )}
              {beachOffer && (
                <button type="button" className="btn" data-cluster-beach="" onClick={() => place(heldCard.id, { kind: 'loose' })}>
                  {touch ? beachOffer : `${beachOffer} (B)`}
                </button>
              )}
              <button type="button" className="btn" data-cluster-down="" onClick={putDown}>
                {touch ? 'Put down' : 'Put down (Esc)'}
              </button>
            </>
          ) : (
            <p>
              {hint || (
                <>
                  <b>Pick up a card, then pick a theme.</b> {touch ? 'Pick another card to pair them.' : 'Or drag it there. Drop a card on another to pair them.'} Only themes get pebbles.
                </>
              )}
            </p>
          )}
        </div>

        <div className="cluster-panes">
          <section className={drag.over === 'loose' ? 'cluster-pane cluster-beach over' : 'cluster-pane cluster-beach'} aria-label="Cards not in a theme" data-loose="">
            <header>
              <h3>
                On the beach <span>{countCards(loose.length)} not in a theme</span>
              </h3>
            </header>
            <ul className="cluster-cards">
              {cardItems(loose)}
              {loose.length === 0 && <li className="cluster-empty">Every card is in a theme. Drop one here to take it out.</li>}
            </ul>
          </section>
          <section
            ref={openPane}
            className={drag.over === 'open' ? 'cluster-pane cluster-open over' : 'cluster-pane cluster-open'}
            aria-label="Cards in the open theme"
            data-theme-cards={openTheme?.id ?? ''}
          >
            <header>
              <button type="button" className="btn cluster-back" data-cluster-back="" onClick={showBeach}>
                Show the beach
              </button>
              <h3>
                {openTheme ? (
                  <>
                    {openTheme.name} <span>{countCards(openTheme.cards.length)}</span>
                  </>
                ) : (
                  'No theme open'
                )}
              </h3>
              {openTheme && themes.length > 1 && (
                <select aria-label={`Merge ${openTheme.name} into another theme`} value="" data-theme-merge="" onChange={(e) => merge(e.target.value as ThemeId)}>
                  <option value="" disabled>
                    Merge into
                  </option>
                  {themes
                    .filter((t) => t !== openTheme)
                    .map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                </select>
              )}
            </header>
            {/* Keyed, so another theme's cards start at the top. */}
            <ul key={openTheme?.id} className="cluster-cards">
              {openTheme ? cardItems(openTheme.cards) : <li className="cluster-empty">Pick a theme in the lagoon to read its cards here.</li>}
            </ul>
          </section>
        </div>

        <Settle root={root} view={view} open={openTheme?.id ?? null} held={heldCard?.id ?? null} sent={sent} />
        {draggedCard && <GhostCard ref={drag.ghost} card={draggedCard} className="dragged" style={{ width: drag.width }} />}
        <p className="sr-only" role="status">
          <span key={said.n}>{said.text}</span>
        </p>
      </div>
    </Scene>
  );
}
