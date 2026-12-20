import { useEffect, type CSSProperties } from 'react';
import { PHASE_INFO } from '../board/phases';
import { votePrompt, voteTarget } from '../world/aimedTheme';
import { stationById } from '../world/stations/registry';
import { useClientStore } from './clientStore';
import { movementEnabled } from './inputMode';
import { useRetro } from './store';

const box: CSSProperties = {
  position: 'fixed',
  left: '50%',
  bottom: '18%',
  transform: 'translateX(-50%)',
  padding: '8px 14px',
  borderRadius: 10,
  background: 'rgba(29, 36, 51, 0.72)',
  color: '#FFFDF6',
  font: '600 16px/1.4 system-ui, sans-serif',
  pointerEvents: 'none',
};

/**
 * What the station underfoot offers, and the interact key that acts on it. An open
 * station opens the board, which already shows the current phase's panel, so the world
 * and the board share one flow per action. Aiming at the summit printout does the same:
 * once the retro is finished the board's panel is the notes.
 */
export function StationPrompt() {
  const view = useRetro((s) => s.view);
  const dispatch = useRetro((s) => s.dispatch);
  const id = useClientStore((s) => s.station);
  const exploring = useClientStore((s) => s.input.mode === 'explore');
  const reading = useClientStore((s) => s.aim?.kind === 'notes');
  const target = useClientStore((s) => voteTarget(s.aim, view));
  const station = id ? stationById(id) : null;
  const open = station ? station.open(view) : null;
  const opensBoard = open?.kind === 'board' || open?.kind === 'crystal' || reading;
  const panel = !reading && open?.kind === 'crystal' ? 'crystal' : 'phase';

  useEffect(() => {
    if (!opensBoard && target === null) return;
    const down = (e: KeyboardEvent) => {
      if (e.repeat || !movementEnabled(useClientStore.getState().input)) return;
      if (target !== null) {
        if (e.code === 'KeyE') dispatch({ type: 'vote/cast', theme: target });
        if (e.code === 'KeyQ') dispatch({ type: 'vote/take', theme: target });
      } else if (e.code === 'KeyE') {
        useClientStore.getState().openBoard(panel);
      }
    };
    window.addEventListener('keydown', down);
    return () => window.removeEventListener('keydown', down);
  }, [opensBoard, panel, target, dispatch]);

  if (!exploring) return null;
  if (target !== null) {
    return (
      <div data-vote-prompt={target} style={box}>
        {votePrompt(view, target)}
      </div>
    );
  }
  if (reading) {
    return (
      <div data-station-prompt data-station="notes" data-station-open="true" style={box}>
        Press E: read the notes
      </div>
    );
  }
  if (!station || !open) return null;
  // The summit hosts actions and then done, so an open station names the phase the board is on.
  const here = PHASE_INFO[view.phase].label;
  return (
    <div data-station-prompt data-station={station.id} data-station-open={String(opensBoard)} style={box}>
      {open.kind === 'closed'
        ? `Opens in ${PHASE_INFO[open.opensIn].label}`
        : `Press E: ${open.kind === 'crystal' ? station.label : here}`}
    </div>
  );
}
