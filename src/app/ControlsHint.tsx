import { useEffect, useState, type CSSProperties } from 'react';
import { useClientStore } from './clientStore';
import { CARRY_CONTROLS, CONTROLS, controlFor, countsAsUse, loadUsed, saveUsed, type Control } from './controls';

const store = () => window.localStorage;

const box: CSSProperties = {
  position: 'fixed',
  left: 16,
  // Above the facilitator's command bar, which publishes its height; 16 px for everyone else.
  bottom: 'var(--command-bar-h, 16px)',
  margin: 0,
  padding: '10px 14px',
  listStyle: 'none',
  borderRadius: 10,
  background: 'rgba(29, 36, 51, 0.72)',
  color: '#FFFDF6',
  font: '500 14px/1.6 system-ui, sans-serif',
  pointerEvents: 'none',
};

const kbd: CSSProperties = {
  display: 'inline-block',
  minWidth: 18,
  marginRight: 8,
  padding: '0 6px',
  borderRadius: 4,
  background: 'rgba(255, 253, 246, 0.18)',
  fontFamily: 'ui-monospace, monospace',
  textAlign: 'center',
};

export function ControlsHint() {
  const [used, setUsed] = useState(() => loadUsed(store));

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      const control = controlFor(e.code);
      if (!control || !countsAsUse(control, useClientStore.getState().input)) return;
      setUsed((prev) => {
        if (prev.has(control)) return prev;
        const next = new Set<Control>(prev).add(control);
        saveUsed(store, next);
        return next;
      });
    };
    window.addEventListener('keydown', down);
    return () => window.removeEventListener('keydown', down);
  }, []);

  const carry = useClientStore((s) => s.carry);
  // Setup covers the island, so its walking hints would sit half under the panel.
  const setupOpen = useClientStore((s) => s.setupOpen);
  const pending = [...(carry ? CARRY_CONTROLS[carry] : []), ...CONTROLS.filter((c) => !used.has(c.id))];
  if (setupOpen || pending.length === 0) return null;
  return (
    <ul style={box} aria-label="Controls">
      {pending.map((c) => (
        <li key={c.id} data-control={c.id}>
          <kbd style={kbd}>{c.keys}</kbd>
          {c.action}
        </li>
      ))}
    </ul>
  );
}
