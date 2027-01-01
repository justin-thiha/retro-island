// The page's side of the service worker (src/pwa/sw.ts). main.tsx starts it; a page that never does,
// such as the embed's host or a dev server, has no worker and never sees an update.
import { useSyncExternalStore } from 'react';

/** Where the player is when a new version could take over. `outdated`: this page can no longer run what they are in. */
export type Place = 'outside' | 'room' | 'outdated';

/** A live retro is never swapped for a new version. */
export const mayActivate = (place: Place): boolean => place !== 'room';

const GIVE_UP_MS = 10_000;
const ASK_SITE_MS = 4000;

let registration: ServiceWorkerRegistration | null = null;
/** Stays true once set: if another tab activates the new worker, this page still runs the old version. */
let updateReady = false;
const listeners = new Set<() => void>();
let inRoom = false;

/** App.tsx says when a retro begins and ends in this tab. */
export function setInRoom(now: boolean): void {
  inRoom = now;
}

function announce(): void {
  updateReady = true;
  for (const l of listeners) l();
}

const isHtml = (res: Response) => /^text\/html\b/i.test(res.headers.get('content-type') ?? '');

/**
 * Asks the network: the worker answers neither for its own script nor for a HEAD. `withdrawn`: the site now serves a version
 * that has no worker. Its page must be there too, or a site that is briefly missing altogether would cost people the install.
 */
async function siteNow(): Promise<'serving' | 'withdrawn' | 'unreachable'> {
  const res = await fetch('./sw.js', { cache: 'no-store', signal: AbortSignal.timeout(ASK_SITE_MS) }).catch(() => null);
  if (!res || res.redirected) return 'unreachable';
  // Some file stores answer 403 for a file they do not have.
  if ([403, 404, 410].includes(res.status)) {
    const page = await fetch('./', { method: 'HEAD', cache: 'no-store', signal: AbortSignal.timeout(ASK_SITE_MS) }).catch(() => null);
    return page?.ok && !page.redirected && isHtml(page) ? 'withdrawn' : 'unreachable';
  }
  if (!res.ok) return 'unreachable';
  if (!isHtml(res)) return 'serving';
  // Some hosts answer a missing file with the page. A sign-in page is not ours.
  return (await res.text().catch(() => '')).includes('<title>Retro Island</title>') ? 'withdrawn' : 'unreachable';
}

export function startServiceWorker(): void {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  // Without a worker the app still runs, from the network.
  navigator.serviceWorker.register('./sw.js', { scope: './', updateViaCache: 'none' }).then(watch, () => {});
}

function watch(reg: ServiceWorkerRegistration): void {
  registration = reg;
  const check = () => {
    // With no active worker, the one waiting is this page's own version on its first visit.
    if (!reg.waiting || !reg.active) return;
    announce();
  };
  const follow = () => reg.installing?.addEventListener('statechange', check);
  reg.addEventListener('updatefound', follow);
  follow();
  check();
  if (reg.active && navigator.onLine) void leaveIfWithdrawn(reg);
}

/** A browser keeps a worker whose script is gone, and with it the old version, for good. */
async function leaveIfWithdrawn(reg: ServiceWorkerRegistration): Promise<void> {
  if ((await siteNow()) !== 'withdrawn') return;
  await reg.unregister();
  announce();
}

export function useUpdateReady(): boolean {
  return useSyncExternalStore(
    (onChange) => {
      listeners.add(onChange);
      return () => listeners.delete(onChange);
    },
    () => updateReady,
  );
}

const STATES: readonly ServiceWorkerState[] = ['parsed', 'installing', 'installed', 'activating', 'activated'];

/** Whether `worker` gets as far as `goal`. A worker that fails becomes `redundant`. */
function reaches(worker: ServiceWorker, goal: ServiceWorkerState): Promise<boolean> {
  return new Promise((resolve) => {
    const check = () => {
      if (worker.state === 'redundant') resolve(false);
      else if (STATES.indexOf(worker.state) >= STATES.indexOf(goal)) resolve(true);
    };
    worker.addEventListener('statechange', check);
    check();
  });
}

/** Puts the newest version in charge of this folder. False when there was none to put there. */
async function activateLatest(reg: ServiceWorkerRegistration, place: Place): Promise<boolean> {
  // Rejects when the site cannot be reached.
  if (place === 'outdated') await reg.update().catch(() => {});
  const next = reg.installing ?? reg.waiting;
  // Outside a room the notice asked, so with nothing waiting another tab has already activated it.
  if (!next) return place === 'outside';
  if (!(await reaches(next, 'installed'))) return false;
  next.postMessage({ type: 'activate' });
  // Its own state, not controllerchange, which a page without a controller never gets.
  return reaches(next, 'activated');
}

/** Reloads this tab, and only this tab, onto the newest version. */
export async function reloadOntoLatest(place: Place): Promise<void> {
  if (registration && mayActivate(place)) {
    const giveUp = new Promise<boolean>((resolve) => setTimeout(resolve, GIVE_UP_MS, false));
    const latest = await Promise.race([activateLatest(registration, place), giveUp]);
    // The stored page would only fail the same way again, so the next load comes from the network. With no site to load
    // from, the stored page is all there is.
    if (!latest && (await siteNow()) !== 'unreachable') await registration.unregister().catch(() => false);
    // The join screen stays usable while this waits.
    if (place === 'outside' && inRoom) return;
  }
  location.reload();
}
