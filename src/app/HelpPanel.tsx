import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { cycle } from '../board/focus';
import { ANONYMITY, authorsLine } from './anonymity';
import { useClientStore } from './clientStore';
import { helpLines, helpWords, type ControlGroup } from './controls';
import { boardOpen, setupOpen } from './inputMode';
import { useRetro } from './store';
import { isTextField } from './useInputMode';
import './help.css';

const GROUPS: readonly { readonly id: ControlGroup; readonly title: string }[] = [
  { id: 'move', title: 'Moving' },
  { id: 'view', title: 'Looking' },
  { id: 'retro', title: 'The retro' },
  { id: 'cluster', title: 'Clustering on the board' },
  { id: 'toys', title: 'Toys' },
];

/** What the island's objects stand for, since nothing on the island says so. */
const MEANINGS: readonly { readonly name: string; readonly text: string }[] = [
  { name: 'Pebbles', text: 'your votes. Drop them on the themes you want to discuss.' },
  { name: 'Signposts', text: "last retro's actions." },
  { name: 'Flags on the summit', text: 'the actions the team agrees. A furled flag is still a draft.' },
  { name: 'The crystal', text: 'shows one card to everyone, large. Press Project on a card to put it there.' },
];

const close = () => useClientStore.getState().dispatchInput({ type: 'helpClosed' });

/**
 * Every control and the anonymity rules (T76), over the island or the open board. The input mode
 * `help` holds the player still and gives the mouse back, as the board does.
 */
export function HelpPanel({ canvas }: { canvas: HTMLCanvasElement | null }) {
  const open = useClientStore((s) => s.input.mode === 'help');

  const root = useRef<HTMLDivElement>(null);

  // Captured on the window, so a key the help takes never reaches the board or the island under it.
  useEffect(() => {
    // Set by the Escape that closed the help: held down, its repeats would go on to close the board or stop following.
    let escapeHeld = false;
    // Immediate, because an open flag form listens for Escape on the window's capture too (useEscape).
    const take = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopImmediatePropagation();
    };
    const down = (e: KeyboardEvent) => {
      if (escapeHeld && e.key === 'Escape' && e.repeat) return take(e);
      escapeHeld = false;
      if (e.ctrlKey || e.metaKey || e.isComposing) return;
      const { input, dispatchInput } = useClientStore.getState();
      if (input.mode === 'help') {
        if (e.key === 'Tab') {
          take(e);
          cycle([root.current], e.shiftKey);
        } else if (e.key === 'Escape' || e.key === '?') {
          take(e);
          if (e.repeat) return;
          escapeHeld = e.key === 'Escape';
          close();
        }
      } else if (e.key === '?' && !e.repeat && !isTextField(document.activeElement) && (input.mode === 'explore' || input.mode === 'board')) {
        take(e);
        dispatchInput({ type: 'helpOpened' });
      }
    };
    window.addEventListener('keydown', down, { capture: true });
    return () => {
      window.removeEventListener('keydown', down, { capture: true });
      close();
    };
  }, []);

  return open ? <OpenHelp root={root} canvas={canvas} /> : null;
}

function OpenHelp({ root, canvas }: { root: RefObject<HTMLDivElement | null>; canvas: HTMLCanvasElement | null }) {
  const extras = useRetro((s) => s.extras);
  const authors = useRetro((s) => authorsLine(s.view));
  const lines = helpLines(extras);
  const touch = useClientStore((s) => s.touch);
  const body = useRef<HTMLDivElement>(null);
  const [hintsBack, setHintsBack] = useState(false);

  useLayoutEffect(() => {
    const before = document.activeElement;
    // The scrolling part, so the arrow keys scroll it at once.
    body.current?.focus();
    useClientStore.getState().markUsed('help');
    return () => {
      // Setup can replace the help, and has the focus already.
      const { input } = useClientStore.getState();
      if (setupOpen(input)) return;
      // What had the focus can be gone by now: the facilitator moved the phase on, say.
      const kept = before instanceof HTMLElement && before !== document.body && before.getClientRects().length > 0 ? before : null;
      (kept ?? (boardOpen(input) ? document.querySelector<HTMLElement>('[data-help-toggle]') : canvas))?.focus();
    };
  }, [canvas]);

  return (
    <div ref={root} className="help-screen" data-help>
      <div className="help-scrim" onClick={close} />
      <section className="help" role="dialog" aria-modal="true" aria-labelledby="help-title">
        <header>
          <h2 id="help-title">Help</h2>
          <button type="button" className="help-btn" data-help-close onClick={close}>
            Close{!touch && <kbd>Esc</kbd>}
          </button>
        </header>
        <div ref={body} className="help-body" role="group" aria-labelledby="help-title" tabIndex={0}>
          <section aria-labelledby="help-controls">
            <h3 id="help-controls">Controls</h3>
            {GROUPS.map((g) => {
              const rows = lines.filter((l) => l.group === g.id);
              if (rows.length === 0) return null;
              return (
                <div key={g.id} className="help-group">
                  <h4>{g.title}</h4>
                  <dl className={touch ? 'help-touch' : undefined}>
                    {rows.map((l) => {
                      const { how, action } = helpWords(l, touch);
                      return (
                        <div key={l.id} data-help-control={l.id}>
                          <dt>{touch ? how : <kbd>{how}</kbd>}</dt>
                          <dd>{action}</dd>
                        </div>
                      );
                    })}
                  </dl>
                </div>
              );
            })}
            {!touch && (
              <p className="help-hints">
                <button
                  type="button"
                  className="help-btn"
                  data-show-hints
                  onClick={() => {
                    useClientStore.getState().showHints();
                    setHintsBack(true);
                  }}
                >
                  Show hints again
                </button>
                <span role="status">{hintsBack && 'The hints are back, at the bottom left of the island.'}</span>
              </p>
            )}
          </section>
          <div>
            <section aria-labelledby="help-anonymity" data-help-anonymity>
              <h3 id="help-anonymity">Who sees what</h3>
              {ANONYMITY.map((a) => (
                <div key={a.id} data-help-rule={a.id}>
                  <h4>{a.title}</h4>
                  <p>{a.text}</p>
                  {a.id === 'authors' && (
                    <p data-help-authors>
                      <strong>{authors}</strong>
                    </p>
                  )}
                </div>
              ))}
            </section>
            <section aria-labelledby="help-meanings">
              <h3 id="help-meanings">What things mean</h3>
              <ul>
                {MEANINGS.map((m) => (
                  <li key={m.name}>
                    <strong>{m.name}:</strong> {m.text}
                  </li>
                ))}
              </ul>
            </section>
          </div>
        </div>
      </section>
    </div>
  );
}
