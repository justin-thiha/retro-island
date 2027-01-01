import type { CSSProperties } from 'react';
import { trailing, useClientStore } from './clientStore';
import { movementEnabled } from './inputMode';

const centre: CSSProperties = {
  position: 'fixed',
  top: '50%',
  left: '50%',
  transform: 'translate(-50%, -50%)',
  pointerEvents: 'none',
};

const crosshair: CSSProperties = {
  ...centre,
  width: 6,
  height: 6,
  borderRadius: '50%',
  background: '#FFFDF6',
  boxShadow: '0 0 0 1.5px rgba(29, 36, 51, 0.7)',
};

const prompt: CSSProperties = {
  ...centre,
  padding: '8px 14px',
  borderRadius: 10,
  background: 'rgba(29, 36, 51, 0.72)',
  color: '#FFFDF6',
  font: '600 16px/1.4 system-ui, sans-serif',
};

export function ExploreOverlay() {
  const firstPerson = useClientStore((s) => s.cameraMode === 'first' && !s.cameraAway);
  const unlocked = useClientStore((s) => s.input.mode === 'explore' && !movementEnabled(s.input) && !trailing(s));
  return (
    <>
      {firstPerson && <div data-crosshair style={crosshair} />}
      {unlocked && (
        <div data-explore-prompt style={prompt}>
          Click to explore
        </div>
      )}
    </>
  );
}
