import { beforeAll, expect, test, vi } from 'vitest';
import type { GrabHint } from './clientStore';

beforeAll(() => void vi.stubGlobal('window', {}));

test('the grab hint reaches the HUD only when what it says changes, though the frame loop sets a new one every frame', async () => {
  const { useClientStore } = await import('./clientStore');
  const seen: (GrabHint | null)[] = [];
  const stop = useClientStore.subscribe((s) => void seen.push(s.grabHint));
  const hints: (GrabHint | null)[] = [
    { at: 'aim', kind: 'ball' },
    { at: 'aim', kind: 'card' },
    { at: 'aim', kind: 'player', name: 'Ben' },
    { at: 'aim', kind: 'player', name: 'card' },
    { at: 'held', crystal: false },
    { at: 'held', crystal: true },
    null,
  ];
  for (const h of hints) for (let frame = 0; frame < 3; frame++) useClientStore.getState().setGrabHint(h && { ...h });
  stop();
  expect(seen).toEqual(hints);
});
