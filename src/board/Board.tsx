import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useClientStore } from '../app/clientStore';
import { boardOpen, setupOpen } from '../app/inputMode';
import { SettingsPanel } from '../app/SettingsPanel';
import { useRetro } from '../app/store';
import { CommandBar } from '../facilitator/CommandBar';
import { CrystalPanel } from './CrystalPanel';
import { controls, cycle } from './focus';
import { Hud } from './Hud';
import { PhasePanel } from './PhasePanel';
import { PHASE_INFO } from './phases';
import { TopicBanner } from './Topic';
import './board.css';

/**
 * The flat board. Stays mounted while closed so typed field values survive.
 * The HUD moves inside it while open. The facilitator's command bar mounts once, beside
 * it, and the focus trap reaches it there (QA finding 1).
 */
export function Board({ canvas }: { canvas: HTMLCanvasElement | null }) {
  const open = useClientStore((s) => boardOpen(s.input));
  const phase = useRetro((s) => s.view.phase);
  const panel = useClientStore((s) => s.boardPanel);
  const root = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  const [settingsShown, setSettingsShown] = useState(false);
  // Setup has the screen to itself, as in the lab: its waiting line stands in for the HUD.
  const setupShown = useClientStore((s) => s.setupOpen);
  // The HUD remounts on every open, so a focused HUD control is found again by position.
  // The command bar is part of the trap, so a focused bar control is remembered too.
  const lastFocus = useRef<{ el: HTMLElement | null; index: number }>({ el: null, index: -1 });

  const close = useCallback(() => {
    const el = root.current;
    const active = document.activeElement as HTMLElement | null;
    if (el && active && (el.contains(active) || bar.current?.contains(active))) {
      lastFocus.current = { el: active, index: controls(el, bar.current).indexOf(active) };
    }
    useClientStore.getState().dispatchInput({ type: 'boardClosed' });
    canvas?.focus();
  }, [canvas]);

  const openBoard = useCallback(() => useClientStore.getState().openBoard('phase'), []);

  useLayoutEffect(() => {
    const el = root.current;
    if (!open || !el) return;
    const list = controls(el, bar.current);
    const { el: last, index } = lastFocus.current;
    const target = last && list.includes(last) ? last : (list[index] ?? list[0]);
    target?.focus();
  }, [open]);

  // A new phase is a new panel: start it at the top, not wherever the last one was scrolled to.
  useLayoutEffect(() => {
    body.current?.scrollTo({ top: 0 });
  }, [phase]);

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      const el = root.current;
      if (!el || e.ctrlKey || e.metaKey || e.altKey) return;
      const input = useClientStore.getState().input;
      // Setup is modal and handles its own Tab.
      if (setupOpen(input)) return;
      const board = boardOpen(input);
      if (e.key === 'Tab') {
        if (input.mode === 'typing' && !board) return;
        e.preventDefault();
        if (board) cycle([el, bar.current], e.shiftKey);
        else openBoard();
      } else if (e.key === 'Escape' && input.mode === 'board') {
        e.preventDefault();
        close();
      }
    };
    window.addEventListener('keydown', down);
    return () => window.removeEventListener('keydown', down);
  }, [close, openBoard]);

  return (
    <>
      {!open && !setupShown && <Hud boardOpen={false} onBoard={openBoard} />}
      <div ref={root} className="board" role="dialog" aria-modal="true" aria-label="Board" data-board hidden={!open}>
        {open && <Hud boardOpen onBoard={close} />}
        <section className="board-panel">
          <header>
            <h2>{panel === 'crystal' ? 'The crystal' : PHASE_INFO[phase].label}</h2>
            <div className="board-head-actions">
              <button
                type="button"
                className="btn panel-toggle"
                data-board-panel-toggle={panel}
                onClick={() => useClientStore.getState().setBoardPanel(panel === 'crystal' ? 'phase' : 'crystal')}
              >
                {panel === 'crystal' ? PHASE_INFO[phase].label : 'The crystal'}
              </button>
              <button
                type="button"
                className="btn gear"
                aria-label="Settings"
                aria-expanded={settingsShown}
                data-settings-toggle=""
                onClick={() => setSettingsShown((v) => !v)}
              >
                <span aria-hidden="true">⚙</span>
              </button>
              <button type="button" className="btn back" onClick={close}>
                Back to the island <kbd>Esc</kbd>
              </button>
            </div>
          </header>
          {settingsShown && (
            <div className="board-settings-pop">
              <SettingsPanel />
            </div>
          )}
          <TopicBanner />
          <div ref={body} className="board-body" data-board-body>
            <div className="board-phase">{panel === 'crystal' ? <CrystalPanel /> : <PhasePanel />}</div>
          </div>
        </section>
      </div>
      <CommandBar hidden={setupShown} rootRef={bar} />
    </>
  );
}
