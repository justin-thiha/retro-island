import { useClientStore } from '../app/clientStore';
import { fxTier, particleScale, reducedMotion } from '../app/motion';

type Cannon = typeof import('./confettiCannon');

let loading: Promise<Cannon | null> | null = null;
let loaded: Cannon | null = null;
/** Goes up at each stop, so a burst still waiting for its download does not fire after one. */
let stops = 0;

/** canvas-confetti counts frames, not time, so a slow page would keep it up past the 3 seconds a celebration has. */
const LONGEST_MS = 2900;
let ending: ReturnType<typeof setTimeout> | undefined;

// A deploy removes the file under an open tab, and confetti is not worth an error. The next burst asks again.
const load = () =>
  (loading ??= import('./confettiCannon').then(
    (m) => (loaded = m),
    () => (loading = null),
  ));

/** Confetti over the board, thinned for the running tier. Fetched the first time it may play. */
export async function boardConfetti(): Promise<void> {
  const share = particleScale(fxTier(useClientStore.getState()), reducedMotion());
  if (share === 0) return;
  const before = stops;
  const m = await load();
  if (!m || stops !== before) return;
  clearTimeout(ending);
  ending = setTimeout(() => m.cannon.reset(), LONGEST_MS);
  await Promise.all(m.bursts(window.innerWidth, share).map((options) => m.cannon(options)));
}

/** Clears the confetti in the air. Its canvas is on the body, so nothing that unmounts takes it down. */
export function stopBoardConfetti(): void {
  stops++;
  clearTimeout(ending);
  loaded?.cannon.reset();
}
