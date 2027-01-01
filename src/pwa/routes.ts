// Which requests the service worker may answer and what it may keep. Only files of the build are
// stored, so the room server, card content and the report cannot be.

/** Paths relative to the worker's folder. `./` is the page. */
export interface FileLists {
  /** Stored when the worker installs. */
  readonly shell: readonly string[];
  /** The 3D world, stored the first time it is used. */
  readonly world: readonly string[];
  /** The files the page itself names, which tell this build's page from another's. */
  readonly page: readonly string[];
}

export interface Route {
  /** `older`: another build's file, which a tab still on that build may ask for. It is read from what is stored and never added. */
  readonly from: 'shell' | 'world' | 'older';
  /** The address the file is stored under, whatever query the request carried. */
  readonly key: string;
}

/** Null means the worker must leave the request alone. `scope` is the worker's own folder, ending in a slash. */
export function route(request: { readonly method: string; readonly url: string }, scope: string, lists: FileLists): Route | null {
  if (request.method !== 'GET') return null;
  const { origin, pathname } = new URL(request.url);
  const address = origin + pathname;
  if (!address.startsWith(scope)) return null;
  const path = address.slice(scope.length);
  const file = path === '' || path === 'index.html' ? './' : path;
  const from = lists.shell.includes(file) ? 'shell' : lists.world.includes(file) ? 'world' : file.startsWith('assets/') ? 'older' : null;
  return from && { from, key: new URL(file, scope).href };
}

/** Some hosts answer a missing file with the page, and a sign-in wall redirects to its own. Neither may stand in for a file. */
export function storable(res: Pick<Response, 'status' | 'type' | 'redirected' | 'headers'>, file: string): boolean {
  const isPage = /^text\/html\b/i.test(res.headers.get('content-type') ?? '');
  return res.status === 200 && res.type === 'basic' && !res.redirected && (file.endsWith('/') || !isPage);
}

/** Half-way through a deploy a host can answer with the other build's page, whose files this worker does not hold. */
export const isOwnPage = (html: string, lists: FileLists): boolean => lists.page.every((file) => html.includes(file));

/** Caches belong to the whole site, which may hold two installs in two folders, so each name carries its folder. */
export const cachePrefix = (scope: string) => `retro-island ${scope} `;
export const cacheName = (scope: string, from: 'shell' | 'world', build: string) => `${cachePrefix(scope)}${from} ${build}`;
