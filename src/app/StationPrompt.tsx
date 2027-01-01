import { useEffect, useRef, type CSSProperties } from 'react';
import { PHASE_INFO } from '../board/phases';
import { SCORES } from '../retro/types';
import { votePrompt } from '../world/aimedTheme';
import { labelOf } from '../world/stations/station';
import { useClientStore } from './clientStore';
import { movementEnabled } from './inputMode';
import { useOffer } from './useOffer';
import { wrapUpLine } from './wrapUpLine';

const box: CSSProperties = {
  position: 'fixed',
  left: '50%',
  bottom: 'max(18%, calc(var(--command-toast-h, 0px) + 12px))',
  transform: 'translateX(-50%)',
  padding: '8px 14px',
  borderRadius: 10,
  background: 'rgba(29, 36, 51, 0.72)',
  color: '#FFFDF6',
  font: '600 16px/1.4 system-ui, sans-serif',
  pointerEvents: 'none',
};

/**
 * What the station underfoot offers, and the keys that act on it (useOffer). On a touch device the pill says it
 * instead (TouchControls), and the keys still work for a keyboard.
 */
export function StationPrompt() {
  const { view, following, target, reading, station, open, opensBoard, spot, here, interact, takePebble, sayConfidence } = useOffer();
  const exploring = useClientStore((s) => s.input.mode === 'explore' && !s.touch);

  // Read when a key comes, so the listener is not swapped on every render. It is swapped as something comes within
  // reach, which keeps it behind the controls hint's and the hand's: opening the board first would stop both.
  const able = interact !== null || takePebble !== null || sayConfidence !== null;
  const acts = useRef({ interact, takePebble, sayConfidence });
  acts.current = { interact, takePebble, sayConfidence };
  useEffect(() => {
    if (!able) return;
    const down = (e: KeyboardEvent) => {
      if (e.repeat || !movementEnabled(useClientStore.getState().input)) return;
      if (e.code === 'KeyE') acts.current.interact?.();
      if (e.code === 'KeyQ') acts.current.takePebble?.();
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const score = SCORES.find((n) => e.code === `Digit${n}` || e.code === `Numpad${n}`);
      if (score !== undefined) acts.current.sayConfidence?.(score);
    };
    window.addEventListener('keydown', down);
    return () => window.removeEventListener('keydown', down);
  }, [able]);

  if (!exploring) return null;
  if (following) {
    return (
      <div data-follow-prompt role="status" style={box}>
        Following the facilitator. Walk or press Esc to stop.
      </div>
    );
  }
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
  const line = spot && wrapUpLine(view, spot);
  return (
    <div data-station-prompt data-station={station.id} data-station-open={String(opensBoard)} data-wrap-up={line ? spot?.at : undefined} style={box}>
      {/* One line, not two: a taller box would cover the flag's preview card. */}
      {line ??
        (open.kind === 'closed'
          ? `Opens in ${PHASE_INFO[open.opensIn].label}`
          : `Press E: ${open.kind === 'crystal' ? labelOf(station) : here}`)}
    </div>
  );
}
