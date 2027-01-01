import { useClientStore } from '../app/clientStore';
import { useRetro } from '../app/store';
import { TapButton } from '../app/TapButton';
import { placeOf } from '../app/touch';
import { Goal } from './Goal';
import { Nudges } from './Nudges';
import { PhaseBanner } from './PhaseBanner';
import { PhaseStrip } from './PhaseStrip';
import { rejectionText } from './rejections';
import { Timer } from './Timer';

function Rejected() {
  const rejection = useRetro((s) => s.rejection);
  return (
    <p className="rejected" aria-live="polite" data-rejection>
      {rejection && rejectionText(rejection)}
    </p>
  );
}

const BOARD = placeOf('portrait', 'board');

/** The Board chip as the island's touch layout draws it (T116). */
function BoardButton({ onBoard }: { onBoard: () => void }) {
  return (
    <TapButton className="chip board-chip" aria-label="Board" style={{ width: BOARD.size, height: BOARD.size }} data-touch="board" onTap={onBoard}>
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <rect x="3" y="4" width="18" height="16" rx="2" />
        <path d="M9 4v16M15 4v16" />
      </svg>
    </TapButton>
  );
}

/** Phase, timer and goal. Floats over the world; sits atop the board while it is open. `onBoard` is null in Board only, where the board never closes. */
export function Hud({ boardOpen, onBoard }: { boardOpen: boolean; onBoard: (() => void) | null }) {
  const touch = useClientStore((s) => s.touch) && !boardOpen;
  return (
    <div className={touch ? 'hud hud-touch' : 'hud'} data-hud>
      <div className="hud-row">
        {touch && onBoard && <BoardButton onBoard={onBoard} />}
        {!touch && onBoard && (
          <button type="button" className="chip board-chip" aria-pressed={boardOpen} onClick={onBoard}>
            <kbd>Tab</kbd>
            Board
          </button>
        )}
        <PhaseStrip />
        <Timer />
      </div>
      <Goal />
      {/* Overlaid below the bar, so a toast or nudge never pushes the board down. */}
      <div className="hud-toasts">
        <PhaseBanner />
        <Rejected />
        <Nudges />
      </div>
    </div>
  );
}
