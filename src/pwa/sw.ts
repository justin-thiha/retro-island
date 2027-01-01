// The service worker. A new one waits until a page asks for it, so it never replaces the app under a
// live retro: no skipWaiting on install, and no clients.claim anywhere.
import { cacheName, cachePrefix, isOwnPage, route, storable, type FileLists, type Route } from './routes';

// Written in by vite.pwa.ts.
declare const __LISTS__: FileLists;
declare const __BUILD__: string;

// The parts used here: TypeScript's own worker types cannot be loaded beside the page's.
interface LifecycleEvent extends Event {
  waitUntil(work: Promise<unknown>): void;
}
interface RequestEvent extends LifecycleEvent {
  readonly request: Request;
  respondWith(response: Promise<Response>): void;
}
interface WorkerScope {
  readonly registration: { readonly scope: string };
  readonly clients: { matchAll(options: { type: 'window'; includeUncontrolled: boolean }): Promise<readonly { readonly url: string }[]> };
  skipWaiting(): Promise<void>;
  addEventListener(type: 'install' | 'activate', listener: (event: LifecycleEvent) => void): void;
  addEventListener(type: 'fetch', listener: (event: RequestEvent) => void): void;
  addEventListener(type: 'message', listener: (event: MessageEvent) => void): void;
}
const worker = self as unknown as WorkerScope;

const { scope } = worker.registration;
const names = { shell: cacheName(scope, 'shell', __BUILD__), world: cacheName(scope, 'world', __BUILD__) };

const keepable = async (res: Response, url: string) => storable(res, url) && (url !== scope || isOwnPage(await res.clone().text(), __LISTS__));

/** All or nothing: a file missing or out of step in the middle of a deploy fails the install, and the browser tries again later. */
async function storeShell(): Promise<void> {
  const files = await Promise.all(
    __LISTS__.shell.map(async (file) => {
      const url = new URL(file, scope).href;
      const res = await fetch(url, { cache: 'reload' });
      if (!(await keepable(res, url))) throw new Error(`${url} is not this build's (${res.status})`);
      return { url, res };
    }),
  );
  const cache = await caches.open(names.shell);
  await Promise.all(files.map(({ url, res }) => cache.put(url, res)));
}

const ownCaches = async () => (await caches.keys()).filter((name) => name.startsWith(cachePrefix(scope)));

async function answer(event: RequestEvent, { from, key }: Route): Promise<Response> {
  if (from === 'older') {
    for (const cacheName of await ownCaches()) {
      const kept = await caches.match(key, { cacheName, ignoreVary: true });
      if (kept) return kept;
    }
    return fetch(event.request);
  }
  const cache = await caches.open(names[from]);
  const stored = await cache.match(key, { ignoreVary: true });
  if (stored) return stored;
  // Asks the site even if the browser holds a copy: the models keep their names from build to build.
  const res = await fetch(event.request, { cache: 'no-cache' });
  // Shell files too: the browser may have cleared them. A full disk only means the file is fetched again next time.
  if (await keepable(res, key)) event.waitUntil(cache.put(key, res.clone()).catch(() => {}));
  return res;
}

async function dropOldCaches(): Promise<void> {
  const windows = await worker.clients.matchAll({ type: 'window', includeUncontrolled: true });
  // A second tab may still run the older build and need its files. The next activation clears up.
  if (windows.filter((w) => w.url.startsWith(scope)).length > 1) return;
  const old = (await ownCaches()).filter((name) => !Object.values(names).includes(name));
  await Promise.all(old.map((name) => caches.delete(name)));
}

worker.addEventListener('install', (event) => event.waitUntil(storeShell()));
worker.addEventListener('activate', (event) => event.waitUntil(dropOldCaches()));
worker.addEventListener('fetch', (event) => {
  const to = route(event.request, scope, __LISTS__);
  if (to) event.respondWith(answer(event, to));
});
worker.addEventListener('message', (event) => {
  if ((event.data as { type?: unknown } | null)?.type === 'activate') void worker.skipWaiting();
});
