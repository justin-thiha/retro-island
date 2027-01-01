import type { CSSProperties } from 'react';
import { seaFor } from '../retro/sea';
import { trailing, useClientStore } from './clientStore';
import { useRetro } from './store';

const box: CSSProperties = {
  position: 'fixed',
  left: '50%',
  bottom: 'max(12%, calc(var(--command-toast-h, 0px) + 12px))',
  transform: 'translateX(-50%)',
  padding: '8px 14px',
  borderRadius: 10,
  background: 'rgba(29, 36, 51, 0.72)',
  color: '#FFFDF6',
  font: '600 16px/1.4 system-ui, sans-serif',
  pointerEvents: 'none',
};

/** The line beside the whirlpool: shut until the sea opens at the summit, then the way out. On a touch device the pill says it. */
export function WhirlpoolPrompt() {
  const phase = useRetro((s) => s.view.phase);
  const near = useClientStore((s) => s.nearWhirlpool);
  const exploring = useClientStore((s) => s.input.mode === 'explore' && !s.touch && !trailing(s));
  if (!near || !exploring) return null;
  const open = seaFor(phase) === 'open';
  return (
    <div data-whirlpool-prompt data-whirlpool-open={String(open)} style={box}>
      {open ? 'The whirlpool: swim into it to leave the retro' : 'The whirlpool opens once the retro reaches the summit'}
    </div>
  );
}
