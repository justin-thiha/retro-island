import type { CSSProperties } from 'react';
import { useClientStore } from './clientStore';
import { pickUpLine } from './controls';
import { usePill } from './usePill';
import './grab-hint.css';

const box: CSSProperties = {
  position: 'fixed',
  left: '50%',
  // Above the crosshair: the hover preview hangs below it, and the station prompt and the command bar are at the bottom.
  bottom: 'calc(50% + 28px)',
  transform: 'translateX(-50%)',
  boxSizing: 'border-box',
  width: 'max-content',
  maxWidth: 'calc(100vw - 32px)',
  padding: '8px 14px',
  borderRadius: 10,
  background: 'rgba(29, 36, 51, 0.72)',
  color: '#FFFDF6',
  font: '600 16px/1.4 system-ui, sans-serif',
  overflowWrap: 'anywhere',
  pointerEvents: 'none',
};

/** T120: what G or the grab button would pick up, shown only while it would. */
export function GrabHint() {
  const hint = useClientStore((s) => s.grabHint);
  const touch = useClientStore((s) => s.touch);
  const { pill } = usePill();
  if (hint?.at !== 'aim') return null;
  return (
    <div className={touch && pill ? 'grab-hint-yields' : undefined} data-grab-hint={hint.kind} style={box}>
      {pickUpLine(hint, touch)}
    </div>
  );
}
