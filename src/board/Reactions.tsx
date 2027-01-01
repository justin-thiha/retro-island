import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { useClientStore } from '../app/clientStore';
import { ReactionRing } from '../app/ReactionRing';
import { useRetro } from '../app/store';
import { REACTION_FACE, REACTION_STEP_MS, REACTIONS, reactionTarget, sameTarget, type Reaction, type ReactionTarget } from '../toys/reactions';

/** The room's reactions to the current topic or crystal card (T68), as totals, and the button that adds one without a name. */
export function Reactions() {
  const on = useRetro((s) => s.extras?.emotes ?? false);
  const target = reactionTarget(useRetro((s) => s.view));
  if (!on || target === null) return null;
  // Its own copy per target, so a wheel left open cannot come back, take the focus and react to something else.
  return <TargetReactions key={target.kind === 'topic' ? target.theme : target.card} target={target} />;
}

function TargetReactions({ target }: { target: ReactionTarget }) {
  const reactions = useRetro((s) => s.reactions);
  const react = useRetro((s) => s.react);
  const onBoard = useClientStore((s) => s.input.mode === 'board');
  const [open, setOpen] = useState(false);
  const [sent, setSent] = useState<{ readonly reaction: Reaction } | null>(null);
  const button = useRef<HTMLButtonElement>(null);

  // Help or setup came up over the board.
  useEffect(() => {
    if (!onBoard) setOpen(false);
  }, [onBoard]);

  // The total takes up to two steps to move, so until it does only this page says it went.
  useEffect(() => {
    if (!sent) return;
    const timer = setTimeout(() => setSent(null), 2 * REACTION_STEP_MS);
    return () => clearTimeout(timer);
  }, [sent]);
  useEffect(() => setSent(null), [reactions]);

  const counts = reactions && sameTarget(reactions.target, target) ? reactions.counts : {};
  const counted = REACTIONS.filter((r) => counts[r]);
  const close = () => {
    setOpen(false);
    button.current?.focus();
  };
  return (
    <div className="reactions">
      {counted.length > 0 && (
        <ul className="reaction-counts" aria-label="Reactions so far" data-reaction-counts>
          {counted.map((r) => (
            <li key={r}>
              <span className="reaction-count" role="img" aria-label={`${REACTION_FACE[r].label}: ${counts[r]}`} data-reaction-count={r} data-value={counts[r]}>
                {REACTION_FACE[r].glyph} {counts[r]}
              </span>
            </li>
          ))}
        </ul>
      )}
      <span role="status" className="reaction-sent" data-reaction-sent={sent?.reaction}>
        {sent && `Sent ${REACTION_FACE[sent.reaction].glyph}`}
      </span>
      <button ref={button} type="button" className="btn topic-hand" aria-expanded={open} data-react onClick={() => setOpen((v) => !v)}>
        React
      </button>
      {open && (
        <Wheel
          button={button}
          onClose={close}
          onLeave={() => setOpen(false)}
          onPick={(reaction) => {
            void react(reaction, 'board').then((rejection) => rejection ?? setSent({ reaction }));
            close();
          }}
        />
      )}
    </div>
  );
}

const EDGE = 8;
const between = (v: number, low: number, high: number) => Math.max(low, Math.min(v, high));

function Wheel({
  button,
  onClose,
  onLeave,
  onPick,
}: {
  button: RefObject<HTMLButtonElement | null>;
  onClose: () => void;
  onLeave: () => void;
  onPick: (reaction: Reaction) => void;
}) {
  const pop = useRef<HTMLDivElement>(null);
  const [pointed, setPointed] = useState<Reaction | null>(null);
  const handlers = useRef({ onClose, onLeave });
  handlers.current = { onClose, onLeave };

  useLayoutEffect(() => {
    const el = pop.current!;
    el.showPopover();
    const place = () => {
      const b = button.current?.getBoundingClientRect();
      if (!b) return;
      const { width, height } = el.getBoundingClientRect();
      const below = b.bottom + EDGE;
      const top = below + height + EDGE <= innerHeight ? below : b.top - EDGE - height;
      el.style.left = `${between(b.left + b.width / 2 - width / 2, EDGE, innerWidth - width - EDGE)}px`;
      el.style.top = `${between(top, EDGE, innerHeight - height - EDGE)}px`;
    };
    place();
    el.querySelector('button')?.focus();
    const off = new AbortController();
    const listening = { capture: true, signal: off.signal };
    window.addEventListener('resize', place, listening);
    window.addEventListener('scroll', place, listening);
    window.addEventListener(
      'keydown',
      (e) => {
        if (e.key !== 'Escape') return;
        // The board closes on Escape too, and following stops.
        e.preventDefault();
        e.stopPropagation();
        handlers.current.onClose();
      },
      listening,
    );
    window.addEventListener(
      'pointerdown',
      (e) => {
        if (e.target instanceof Node && (el.contains(e.target) || button.current?.contains(e.target))) return;
        handlers.current.onLeave();
      },
      listening,
    );
    return () => {
      off.abort();
      el.hidePopover();
    };
  }, [button]);

  return (
    <div ref={pop} popover="manual" className="reaction-pop" role="group" aria-label="Reactions">
      <ReactionRing where="board" picked={pointed} onPoint={setPointed} onPick={onPick} />
    </div>
  );
}
