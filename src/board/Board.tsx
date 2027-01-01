import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useClientStore } from '../app/clientStore';
import { FollowButton } from '../app/FollowButton';
import { boardOpen, setupOpen } from '../app/inputMode';
import { isTextField } from '../app/useInputMode';
import { useVisualViewport } from '../app/useVisualViewport';
import { SettingsPanel } from '../app/SettingsPanel';
import { useRetro } from '../app/store';
import type { RoomClient } from '../net/room';
import { followable } from '../world/camera/follow';
import { openAt, SPOTS } from '../world/stations/station';
import { CommandBar } from '../facilitator/CommandBar';
import { CrystalPanel } from './CrystalPanel';
import { controls, cycle } from './focus';
import { useHighlight } from './highlight';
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
export function Board({ room, canvas, facilitatorLink }: { room: RoomClient; canvas: HTMLCanvasElement | null; facilitatorLink: string | null }) {
  const open = useClientStore((s) => boardOpen(s.input));
  const hasIsland = useClientStore((s) => s.choice !== 'board');
  const phone = useClientStore((s) => s.phone);
  const phase = useRetro((s) => s.view.phase);
  const panel = useClientStore((s) => s.boardPanel);
  const canFollow = useRetro((s) => followable(s.view) !== null);
  const stop = useClientStore((s) => s.followStop);
  // What the station opens where the followed facilitator stands (T86); a closed one opens nothing.
  const stopOpens = useRetro((s) => {
    const spot = SPOTS.find((x) => x.id === stop);
    return spot ? openAt(spot, s.view).kind : 'closed';
  });
  const root = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  useHighlight(room, root);
  const [settingsShown, setSettingsShown] = useState(false);
  // Setup has the screen to itself, as in the lab: its waiting line stands in for the HUD.
  const setupShown = useClientStore((s) => s.setupOpen);
  useVisualViewport();
  // The HUD remounts on every open, so a focused HUD control is found again by position.
  // The command bar is part of the trap, so a focused bar control is remembered too.
  const lastFocus = useRef<{ el: HTMLElement | null; index: number }>({ el: null, index: -1 });

  const close = useCallback(() => {
    const el = root.current;
    const active = document.activeElement as HTMLElement | null;
    if (!hasIsland) {
      // Nothing to close to: this only leaves the field.
      if (isTextField(active)) active.blur();
      return;
    }
    if (el && active && (el.contains(active) || bar.current?.contains(active))) {
      lastFocus.current = { el: active, index: controls(el, bar.current).indexOf(active) };
    }
    useClientStore.getState().dispatchInput({ type: 'boardClosed' });
    canvas?.focus();
  }, [canvas, hasIsland]);

  // On a phone the whole board scrolls, elsewhere its body does.
  const toTop = () => {
    for (const el of [root.current, body.current]) el?.scrollTo({ top: 0 });
  };

  const openIsland = () => {
    const { chooseQuality, dispatchInput } = useClientStore.getState();
    chooseQuality('auto');
    dispatchInput({ type: 'boardClosed' });
  };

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
  useLayoutEffect(toTop, [phase]);

  useLayoutEffect(() => {
    // Someone mid-sentence keeps their place; the board catches up at the facilitator's next stop.
    if (!open || stopOpens === 'closed' || isTextField(document.activeElement)) return;
    useClientStore.getState().setBoardPanel(stopOpens === 'crystal' ? 'crystal' : 'phase');
    toTop();
  }, [open, stop, stopOpens]);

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
      } else if (e.key === 'Escape' && board && !e.isComposing) {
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
        {open && <Hud boardOpen onBoard={hasIsland ? close : null} />}
        <section className="board-panel">
          <header>
            <h2>{panel === 'crystal' ? 'The crystal' : PHASE_INFO[phase].label}</h2>
            <div className="board-head-actions">
              {canFollow && <FollowButton where="board" label="Follow the facilitator" className="btn follow" />}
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
              <button
                type="button"
                className="btn gear"
                aria-label="Help"
                aria-haspopup="dialog"
                data-help-toggle=""
                onClick={() => useClientStore.getState().dispatchInput({ type: 'helpOpened' })}
              >
                <span aria-hidden="true">?</span>
              </button>
              {hasIsland && (
                <button type="button" className="btn back" onClick={close}>
                  Back to the island <kbd>Esc</kbd>
                </button>
              )}
              {phone && !hasIsland && (
                <button type="button" className="btn open-island" data-open-island="" onClick={openIsland}>
                  Open the island
                </button>
              )}
            </div>
          </header>
          {settingsShown && (
            <div className="board-settings-pop">
              <SettingsPanel />
            </div>
          )}
          <TopicBanner />
          <div ref={body} className="board-body" data-board-body>
            {/* Hidden, not unmounted: following can turn to the crystal by itself, and a half-written card must survive it. */}
            <div className="board-phase" hidden={panel === 'crystal'}>
              <PhasePanel />
            </div>
            {panel === 'crystal' && (
              <div className="board-phase">
                <CrystalPanel />
              </div>
            )}
          </div>
        </section>
      </div>
      <CommandBar hidden={setupShown} rootRef={bar} facilitatorLink={facilitatorLink} />
    </>
  );
}
